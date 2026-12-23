// Flerspiller: én spiller er vert og regner ut hele verdenen. Gjestene sender tastene sine til verten og får tilbake det som skjer.
// Nettleserne snakker direkte sammen med WebRTC gjennom PeerJS. PeerJS sin åpne tjeneste brukes bare til å finne hverandre.
// En kode som begynner med «lokal» kobler to faner i samme nettleser uten nett, og brukes til testing.
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/+esm';
const FIELDS = ['soil', 'loose', 'ore', 'gravel', 'grass', 'pack'];
const buf = a => a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength);
// Det som kommer over nettet kan være en ArrayBuffer eller en visning av en. Begge gjøres om til riktig talltype.
const view = (T, b) => b instanceof T ? b : ArrayBuffer.isView(b) ? new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) : new T(b);
const local = code => code.startsWith('lokal');

export class Net {
  // g er det spillet stiller til rådighet: terrain, nature, grains, machines(), meta(), say(), applyInit(), applyState(), guestAct()
  constructor(g) { Object.assign(this, { g, mode: null, guests: [], changed: new Set(), acc: 0, acc2: 0, sendAcc: 0, grainCount: 0 }); }
  get guest() { return this.mode === 'guest'; }
  get host() { return this.mode === 'host'; }

  /* ---------- Vert ---------- */
  async hostGame(code) {
    const t = this.g.terrain, touch = t.touch.bind(t);
    t.touch = i => { if (this.guests.length) this.changed.add(i); touch(i); };   // rutene som endrer seg, samles opp og sendes
    const join = send => { const gu = { send, uid: null, inp: null, id: this.nextId = (this.nextId ?? 0) + 1 }; this.guests.push(gu); send({ ...this.init(), id: gu.id }); this.g.say('En spiller ble med.'); return gu; };
    const leave = gu => { this.guests = this.guests.filter(x => x !== gu); this.g.say('En spiller forlot spillet.'); };
    if (local(code)) {
      const ch = new BroadcastChannel('blaafjell-' + code); let gu = null;
      ch.onmessage = e => { const m = e.data; if (m.from !== 'guest') return; if (m.t === 'hello') { if (gu) leave(gu); gu = join(o => ch.postMessage({ ...o, from: 'host' })); } else if (gu) this.fromGuest(gu, m); };
    } else {
      const mod = await import(PEERJS), Peer = mod.Peer ?? mod.default, peer = new Peer('blaafjell-' + code);
      await new Promise((res, rej) => { peer.on('open', res); peer.on('error', rej); });
      peer.on('connection', c => { let gu = null; c.on('open', () => { gu = join(o => c.send(o)); }); c.on('data', m => gu && this.fromGuest(gu, m)); c.on('close', () => gu && leave(gu)); });
    }
    this.mode = 'host'; this.code = code;
  }
  init() {
    const t = this.g.terrain;
    return { t: 'init', terrain: Object.fromEntries(FIELDS.map(k => [k, buf(t[k])])), nature: this.g.nature.save(), m: this.g.machines().map(m => m.netState()), pl: this.players(), ...this.g.meta() };
  }
  // Hvor alle spillerne er. Verten er nummer 0, gjestene får numre etter hvert som de kommer.
  players() { return [{ id: 0, name: 'Vert', ...this.g.me() }, ...this.guests.filter(gu => gu.me).map(gu => ({ id: gu.id, name: 'Spiller ' + (gu.id + 1), ...gu.me }))]; }
  all(o) { for (const gu of this.guests) gu.send(o); }
  // Kalles av verten hvert bilde. Maskinene sendes 20 ganger i sekundet, terreng og last 10 ganger.
  tick(dt) {
    if (!this.host || !this.guests.length) return;
    if ((this.acc += dt) >= .05) { this.acc = 0; this.all({ t: 's', m: this.g.machines().map(m => m.netState()), pl: this.players(), ...this.g.meta() }); }
    if ((this.acc2 += dt) < .1) return;
    this.acc2 = 0;
    if (this.changed.size) {
      const t = this.g.terrain, n = this.changed.size, idx = new Uint32Array(n), val = new Float32Array(n * FIELDS.length); let k = 0;
      for (const i of this.changed) { idx[k] = i; FIELDS.forEach((f, j) => { val[k * FIELDS.length + j] = t[f][i]; }); k++; }
      this.changed.clear(); this.all({ t: 'c', i: buf(idx), v: buf(val) });
    }
    const a = this.g.grains.netPack();
    if (a.length || this.grainCount) this.all({ t: 'g', a: buf(a) });
    this.grainCount = a.length;
  }
  fromGuest(gu, m) {
    if (m.t === 'i') { gu.uid = m.u; gu.inp = m.inp; gu.me = m.me; gu.at = performance.now(); }
    else if (m.t === 'a') this.g.guestAct(m.code, m.u, m.at);
  }
  // Tastene til gjesten som sitter i denne maskinen, hvis noen gjør det.
  // Taster som er mer enn et sekund gamle brukes ikke, så maskinen stopper hvis gjesten faller ut.
  inputFor(m) { for (const gu of this.guests) if (gu.inp && gu.uid != null && gu.uid === m.uid && performance.now() - gu.at < 1000) return gu.inp; return null; }

  /* ---------- Gjest ---------- */
  async join(code) {
    if (local(code)) {
      const ch = new BroadcastChannel('blaafjell-' + code);
      this.send = o => ch.postMessage({ ...o, from: 'guest' }); ch.onmessage = e => e.data.from === 'host' && this.fromHost(e.data);
    } else {
      const mod = await import(PEERJS), Peer = mod.Peer ?? mod.default, peer = new Peer();
      await new Promise((res, rej) => { peer.on('open', res); peer.on('error', rej); });
      const c = peer.connect('blaafjell-' + code, { reliable: true });
      await new Promise((res, rej) => { c.on('open', res); peer.on('error', rej); setTimeout(() => rej(new Error('Fant ingen vert med den koden.')), 15000); });
      this.send = o => c.send(o); c.on('data', m => this.fromHost(m)); c.on('close', () => this.g.say('Mistet forbindelsen til verten.'));
    }
    this.mode = 'guest'; this.code = code; this.send({ t: 'hello' });
  }
  fromHost(m) {
    const t = this.g.terrain;
    if (m.t === 'init') { this.ready = true; this.id = m.id; this.g.applyInit({ ...m, terrain: Object.fromEntries(FIELDS.map(k => [k, view(Float32Array, m.terrain[k])])) }); }
    else if (!this.ready) return;
    else if (m.t === 's') this.g.applyState(m);
    else if (m.t === 'c') {
      const idx = view(Uint32Array, m.i), val = view(Float32Array, m.v);
      for (let k = 0; k < idx.length; k++) { const i = idx[k]; FIELDS.forEach((f, j) => { t[f][i] = val[k * FIELDS.length + j]; }); t.touch(i); }
    }
    else if (m.t === 'g') this.g.grains.netShow(view(Int16Array, m.a));
  }
  // Gjestens taster, 30 ganger i sekundet. uid er maskinen gjesten sitter i, eller null til fots.
  sendInput(dt, uid, inp) {
    if (!this.ready || (this.sendAcc += dt) < .033) return;
    this.sendAcc = 0;
    this.send({ t: 'i', u: uid, me: this.g.me(), inp: { active: true, thr: inp.thr, steer: inp.steer, lift: inp.lift, angle: inp.angle ?? 0, dig: !!inp.dig, dump: !!inp.dump, aim: inp.aim ? { x: inp.aim.x, y: inp.aim.y, z: inp.aim.z } : null } });
  }
  act(code, uid, at) { if (this.ready) this.send({ t: 'a', code, u: uid, at }); }
}
