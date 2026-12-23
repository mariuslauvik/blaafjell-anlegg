// All lyd lages direkte i WebAudio, uten lydfiler: motor, hydraulikk, graving, belter, dekk, ryggealarm og dunk.
const BASE = { excavator: 26, truck: 31, dozer: 23, roller: 28 };   // motorens grunntone i Hz på tomgang
export class Sound {
  constructor() { this.muted = false; this.vol = .5; this.rpm = 0; this.beepT = 0; }
  setVolume(v) { this.vol = v; if (this.out) this.out.gain.value = this.muted ? 0 : v; }
  start() {
    if (this.ctx) return;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const c = this.ctx = new C();
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : this.vol;
    const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination);
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const gain = (v = 0) => { const g = c.createGain(); g.gain.value = v; return g; };
    const filter = (type, f, q = .7) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const osc = (type, f) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    // Støy gjennom et filter, med egen styrke.
    const noise = (type, f, q) => { const n = c.createBufferSource(); n.buffer = buf; n.loop = true; n.start(Math.random()); const fl = filter(type, f, q), g = gain(); n.connect(fl).connect(g).connect(this.out); return [g, fl]; };
    // Motor: tre toner gjennom myk klipping og lavpass. En langsom svingning på halv takt gir ujevn dieselgange.
    const shape = c.createWaveShaper(), curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 2.6);
    shape.curve = curve;
    this.lump = gain(1); this.lp = filter('lowpass', 240, 1.2); this.eng = gain();
    this.lump.connect(shape).connect(this.lp).connect(this.eng).connect(this.out);
    this.osc = [['sawtooth', 1, .6], ['sawtooth', 2.02, .22], ['square', .5, .4]].map(([type, k, v]) => { const o = osc(type, 30 * k), g = gain(v); o.connect(g).connect(this.lump); return [o, k]; });
    this.lfo = osc('sine', 15); this.lfoDepth = gain(.45); this.lfo.connect(this.lfoDepth).connect(this.lump.gain);
    [this.rumble] = noise('lowpass', 110);
    // Hydraulikk: sus og en tynn hvin som stiger når sylindrene går fort.
    [this.hiss] = noise('bandpass', 950, 3);
    this.whineOsc = osc('triangle', 400); this.whine = gain(); this.whineOsc.connect(this.whine).connect(this.out);
    [this.dirt, this.dirtF] = noise('bandpass', 520, .6);
    // Belter klaprer i takt med farten, hjul gir en jevn rulling.
    [this.clat] = noise('highpass', 1700); this.clatOsc = osc('square', 8); this.clatDepth = gain(); this.clatOsc.connect(this.clatDepth).connect(this.clat.gain);
    [this.roll] = noise('lowpass', 420);
    this.beepOsc = osc('square', 1150); this.beep = gain(); this.beepOsc.connect(this.beep).connect(this.out);
  }
  // s: key, effort (0–1), speed (m/s), top (toppfart), tracked, work, hyd (0–1), slip (0–1), reverse
  update(dt, s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, set = (p, v, k = .08) => p.setTargetAtTime(v, t, k);
    const v = Math.min(1, Math.abs(s.speed) / s.top), load = Math.min(1, s.effort * (1 - v * .5) + (s.work ? .35 : 0) + s.hyd * .3);
    const want = .12 + .5 * s.effort + .3 * v + (s.work ? .15 : 0) + s.hyd * .15;
    this.rpm += (want - this.rpm) * (1 - Math.exp(-dt * (want > this.rpm ? 3.5 : 1.5)));
    const f = (BASE[s.key] ?? 28) * (1 + 1.7 * this.rpm);
    for (const [o, k] of this.osc) set(o.frequency, f * k, .05);
    set(this.lfo.frequency, f / 2, .05); set(this.lfoDepth.gain, .5 - .3 * this.rpm);
    const on = s.silent ? 0 : 1;   // til fots går ingen motor
    set(this.lp.frequency, 170 + 520 * load + 260 * this.rpm); set(this.eng.gain, (.085 + .08 * load + .05 * this.rpm) * on);
    set(this.rumble.gain, (.05 + .12 * load) * on);
    set(this.hiss.gain, s.hyd * .07, .05); set(this.whine.gain, s.hyd * .022, .05); set(this.whineOsc.frequency, 360 + 260 * s.hyd, .1);
    set(this.dirt.gain, s.work ? .2 : 0, .06); set(this.dirtF.frequency, 420 + 300 * v);
    const clat = s.tracked ? Math.min(1, Math.abs(s.speed) / 2.5) * .028 : 0;
    set(this.clat.gain, clat); set(this.clatDepth.gain, clat); set(this.clatOsc.frequency, Math.max(2, Math.abs(s.speed) / .3), .1);
    set(this.roll.gain, s.tracked ? 0 : v * .1 + s.slip * .12);
    this.beepT = s.reverse ? this.beepT + dt : 0;
    set(this.beep.gain, s.reverse && this.beepT % 1 < .5 ? .03 : 0, .01);
  }
  // Et dumpt slag, for landinger, støt og trær som faller. k er styrken fra 0 til 1.
  thump(k) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(36, t + .2);
    g.gain.setValueAtTime(.7 * k, t); g.gain.exponentialRampToValueAtTime(.0001, t + .32);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + .35);
    const n = c.createBufferSource(), f = c.createBiquadFilter(), ng = c.createGain();
    n.buffer = this.noiseBuf; f.type = 'lowpass'; f.frequency.value = 500 + 900 * k;
    ng.gain.setValueAtTime(.35 * k, t); ng.gain.exponentialRampToValueAtTime(.0001, t + .16);
    n.connect(f).connect(ng).connect(this.out); n.start(t, Math.random()); n.stop(t + .2);
  }
  // Kort pip fra lunta.
  tick() {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.value = 1900; g.gain.setValueAtTime(.05, t); g.gain.exponentialRampToValueAtTime(.0001, t + .07);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + .08);
  }
  // Sprengning: dypt drønn som ruller ut, med et skarpt smell først. k er styrken fra 0 til 1.
  boom(k) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(24, t + 1.1);
    g.gain.setValueAtTime(1.1 * k, t); g.gain.exponentialRampToValueAtTime(.0001, t + 1.6);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 1.7);
    for (const [f, len, vol] of [[2600, .22, .9], [320, 1.9, .7]]) {
      const n = c.createBufferSource(), fl = c.createBiquadFilter(), ng = c.createGain();
      n.buffer = this.noiseBuf; fl.type = 'lowpass'; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(90, t + len);
      ng.gain.setValueAtTime(vol * k, t); ng.gain.exponentialRampToValueAtTime(.0001, t + len);
      n.connect(fl).connect(ng).connect(this.out); n.start(t, Math.random()); n.stop(t + len + .05);
    }
  }
  chime() {
    if (!this.ctx || this.muted) return;
    [523, 659, 784].forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime + i * .11;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.22, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .5);
      o.connect(g).connect(this.out); o.start(t); o.stop(t + .55);
    });
  }
  toggle() { this.muted = !this.muted; if (this.out) this.out.gain.value = this.muted ? 0 : this.vol; return this.muted; }
}
