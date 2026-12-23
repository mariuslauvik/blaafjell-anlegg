// Flerspiller: én spiller er vert og regner ut hele verdenen. Gjestene sender tastene sine til verten og får tilbake det som skjer.
// Nettleserne snakker direkte sammen med WebRTC gjennom PeerJS. PeerJS sin åpne tjeneste brukes bare til å finne hverandre.
// En kode som begynner med «lokal» kobler to faner i samme nettleser uten nett, og brukes til testing.
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/+esm';
const VERSION = 2;   // økes når meldingene endrer seg. En gjest med en annen versjon henter spillet på nytt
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
    const join = send => { const gu = { send, uid: null, inp: null, id: this.nextId = (this.nextId ?? 0) + 1 }; this.guests.push(gu); send({ ...this.init(), id: gu.id }); this.g.say('En spiller ble med.'); this.g.status(this.count()); return gu; };
    const leave = gu => { this.guests = this.guests.filter(x => x !== gu); this.g.say('En spiller forlot spillet.'); this.g.status(this.count()); };
    if (local(code)) {
      const ch = new BroadcastChannel('blaafjell-' + code); let gu = null;
      ch.onmessage = e => { const m = e.data; if (m.from !== 'guest') return; if (m.t === 'hello') { if (gu) leave(gu); gu = join(o => ch.postMessage({ ...o, from: 'host' })); } else if (gu) this.fromGuest(gu, m); };
    } else {
      const mod = await import(PEERJS), Peer = mod.Peer ?? mod.default, peer = new Peer('blaafjell-' + code);
      await new Promise((res, rej) => { peer.on('open', res); peer.on('error', rej); });
      peer.on('disconnected', () => peer.reconnect());   // ellers finner ikke nye gjester verten etter et brudd mot oppkoblingstjenesten
      peer.on('connection', c => { let gu = null; c.on('open', () => { gu = join(o => c.send(o)); }); c.on('data', m => gu && this.fromGuest(gu, m)); c.on('close', () => gu && leave(gu)); });
    }
    this.mode = 'host'; this.code = code;
  }
  init() {
    const t = this.g.terrain;
    return { t: 'init', ver: VERSION, terrain: Object.fromEntries(FIELDS.map(k => [k, buf(t[k])])), nature: this.g.nature.save(), m: this.g.machines().map(m => m.netState()), pl: this.players(), ...this.g.meta() };
  }
  // Hvor alle spillerne er. Verten er nummer 0, gjestene får numre etter hvert som de kommer.
  players() { return [{ id: 0, name: 'Vert', ...this.g.me() }, ...this.guests.filter(gu => gu.me).map(gu => ({ id: gu.id, name: 'Spiller ' + (gu.id + 1), ...gu.me }))]; }
  count() { const n = this.guests.length; return n ? `Vert: ${n} ${n > 1 ? 'spillere' : 'spiller'} koblet til` : 'Vert: ingen er koblet til ennå'; }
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
    if (m.t === 'i') { gu.uid = m.u; gu.inp = m.inp; gu.me = m.me; if (!m.me && !gu.old) { gu.old = true; this.g.status('Spilleren har en gammel versjon av spillet. Be om Ctrl+F5.'); } gu.at = performance.now(); }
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
      // Lytterne settes før forbindelsen åpner. Verten sender verdenen med en gang, og den meldingen må ikke gå tapt.
      try {
        await new Promise((res, rej) => { peer.on('open', res); peer.on('error', rej); setTimeout(() => rej(new Error('Får ikke kontakt med oppkoblingstjenesten.')), 12000); });
        const c = peer.connect('blaafjell-' + code, { reliable: true });
        c.on('data', m => this.fromHost(m)); this.send = o => c.send(o);
        await new Promise((res, rej) => { this.onReady = res; peer.on('error', e => rej(e.type === 'peer-unavailable' ? new Error('Ingen vert har koden ' + code.toUpperCase() + ' nå. Be om en ny lenke.') : e)); setTimeout(() => rej(new Error('Fant verten, men nettet slipper ikke forbindelsen gjennom.')), 25000); });
        c.on('close', () => { this.ready = false; this.g.status('Mistet forbindelsen til verten.', true); });
      } catch (e) { peer.destroy(); this.mode = null; this.ready = false; throw e; }
    }
    this.mode = 'guest'; this.code = code; this.send({ t: 'hello' });
  }
  fromHost(m) {
    const t = this.g.terrain;
    if (m.t === 'init') {
      if (m.ver !== VERSION && !sessionStorage.getItem('blaafjell-hentet')) return this.refresh(); if (m.ver === VERSION) sessionStorage.removeItem('blaafjell-hentet');
      this.mode = 'guest'; this.ready = true; this.onReady?.(); this.id = m.id; this.g.applyInit({ ...m, terrain: Object.fromEntries(FIELDS.map(k => [k, view(Float32Array, m.terrain[k])])) }); }
    else if (!this.ready) return;
    else if (m.t === 's') this.g.applyState(m);
    else if (m.t === 'c') {
      const idx = view(Uint32Array, m.i), val = view(Float32Array, m.v);
      for (let k = 0; k < idx.length; k++) { const i = idx[k]; FIELDS.forEach((f, j) => { t[f][i] = val[k * FIELDS.length + j]; }); t.touch(i); }
    }
    else if (m.t === 'g') this.g.grains.netShow(view(Int16Array, m.a));
  }
  // Gammel versjon i nettleserens mellomlager: hent filene på nytt og last siden om igjen, men bare én gang.
  async refresh() {
    sessionStorage.setItem('blaafjell-hentet', '1'); this.g.status('Henter ny versjon …');
    const own = performance.getEntriesByType('resource').map(r => r.name).filter(u => u.startsWith(location.origin) && /\.(js|css)(\?|$)/.test(u));
    await Promise.all([location.pathname, ...own].map(u => fetch(u, { cache: 'reload' }).catch(() => 0))); location.reload();
  }
  // Gjestens taster, 30 ganger i sekundet. uid er maskinen gjesten sitter i, eller null til fots.
  sendInput(dt, uid, inp) {
    if (!this.ready || (this.sendAcc += dt) < .033) return;
    this.sendAcc = 0;
    this.send({ t: 'i', u: uid, me: this.g.me(), inp: { active: true, thr: inp.thr, steer: inp.steer, lift: inp.lift, angle: inp.angle ?? 0, dig: !!inp.dig, dump: !!inp.dump, aim: inp.aim ? { x: inp.aim.x, y: inp.aim.y, z: inp.aim.z } : null } });
  }
  act(code, uid, at) { if (this.ready) this.send({ t: 'a', code, u: uid, at }); }
}
