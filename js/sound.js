// Motor og graving laget direkte i WebAudio, uten lydfiler.
export class Sound {
  constructor() { this.muted = false; }
  start() {
    if (this.ctx) return;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const c = this.ctx = new C();
    this.out = c.createGain(); this.out.gain.value = .5; this.out.connect(c.destination);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; this.lp = lp;
    this.eng = c.createGain(); this.eng.gain.value = 0; lp.connect(this.eng).connect(this.out);
    this.osc = [1, 1.51, .5].map(k => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40 * k; o.connect(lp); o.start(); return [o, k]; });
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = c.createBufferSource(); n.buffer = buf; n.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = .6;
    this.dirt = c.createGain(); this.dirt.gain.value = 0; n.connect(bp).connect(this.dirt).connect(this.out); n.start();
  }
  update(effort, speed, digging) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, f = 34 + effort * 22 + Math.abs(speed) * 3.2;
    for (const [o, k] of this.osc) o.frequency.setTargetAtTime(f * k, t, .12);
    this.lp.frequency.setTargetAtTime(200 + effort * 260, t, .1);
    this.eng.gain.setTargetAtTime(.1 + effort * .1, t, .1);
    this.dirt.gain.setTargetAtTime(digging ? .22 : 0, t, .06);
  }
  chime() {
    if (!this.ctx || this.muted) return;
    [523, 659, 784].forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime + i * .11;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.22, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .5);
      o.connect(g).connect(this.out); o.start(t); o.stop(t + .55);
    });
  }
  toggle() { this.muted = !this.muted; if (this.out) this.out.gain.value = this.muted ? 0 : .5; return this.muted; }
}
