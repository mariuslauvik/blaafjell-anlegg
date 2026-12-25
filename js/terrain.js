import { N, CELL, HALF, DEPOT, startHeight, oreAt, noise, clamp } from './world.js';

const AREA = CELL * CELL, COUNT = N * N, MARGIN = 5;
const NEAR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
  .map(([a, b]) => ({ off: b * N + a, dist: CELL * Math.hypot(a, b) }));

export const newMix = () => ({ v: 0, ore: 0, gravel: 0 });   // m³ totalt, og hvor mye av det er malm/grus
export function pour(from, to, v) {
  v = Math.min(v, from.v);
  if (v <= 0) return 0;
  const k = v / from.v;
  for (const key of ['ore', 'gravel']) { to[key] += from[key] * k; from[key] *= 1 - k; }
  to.v += v; from.v -= v;
  if (from.v < 1e-4) from.v = from.ore = from.gravel = 0;
  return v;
}

export class Terrain {
  constructor() {
    const f = () => new Float32Array(COUNT);
    this.soil = f(); this.loose = f(); this.ore = f(); this.gravel = f();
    this.rut = f(); this.grass = f(); this.pack = f(); this.first = f(); this.rock = f();
    for (let i = 0; i < COUNT; i++) {
      const x = this.xOf(i), z = this.zOf(i), h = startHeight(x, z);
      this.soil[i] = this.first[i] = h;
      this.rock[i] = h - 3 - 5 * noise(x * .05, z * .05);
      this.grass[i] = h > .7 && Math.hypot(x + 64, z - 74) > 19 + 4 * noise(x * .3, z * .3) ? 1 : 0;
      if (!this.grass[i]) this.pack[i] = .7;
      if (oreAt(x, h, z) > .22) this.grass[i] = 0;
    }
    this.queued = new Uint8Array(COUNT);
    this.queue = [];
    this.clean();
  }
  xOf(i) { return (i % N) * CELL - HALF; }
  zOf(i) { return Math.floor(i / N) * CELL - HALF; }
  clean() { this.dirty = { x0: N, x1: -1, z0: N, z1: -1 }; }
  touch(i) {
    const x = i % N, z = (i - x) / N, d = this.dirty;
    if (x < d.x0) d.x0 = x; if (x > d.x1) d.x1 = x;
    if (z < d.z0) d.z0 = z; if (z > d.z1) d.z1 = z;
  }
  wake(i) { if (!this.queued[i]) { this.queued[i] = 1; this.queue.push(i); } }
  locked(i) {                       // kartkanten og betongen ved mottaket kan ikke graves
    const x = i % N, z = (i - x) / N;
    if (x < MARGIN || z < MARGIN || x >= N - MARGIN || z >= N - MARGIN) return true;
    return Math.hypot(this.xOf(i) - DEPOT.x, this.zOf(i) - DEPOT.z) < DEPOT.r + 1;
  }
  heightAt(i) { return this.soil[i] + this.loose[i]; }
  oreHere(i) { return oreAt(this.xOf(i), this.soil[i], this.zOf(i)); }
  index(x, z) {
    return clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1);
  }
  // Overflata slik den er å stå på: det grove terrenget pluss den fine detaljen som ligger oppå. fine settes av main.js.
  top(x, z) { return this.sample(x, z) + (this.fine ? this.fine(x, z) : 0); }
  // Et belte bygger bro over klumper og små hull. Det kjenner snittet av bakken under en plate, ikke hver ujevnhet.
  bridge(x, z, fx, fz, a, b) { let s = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) s += this.top(x + fx * a * i + fz * b * j, z + fz * a * i - fx * b * j); return s / 9; }
  sample(x, z) {
    const gx = clamp((x + HALF) / CELL, 0, N - 1.001), gz = clamp((z + HALF) / CELL, 0, N - 1.001);
    const ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz, i = iz * N + ix;
    const a = this.heightAt(i), b = this.heightAt(i + 1), c = this.heightAt(i + N), d = this.heightAt(i + N + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  each(x, z, r, fn) {
    const x0 = Math.max(0, Math.ceil((x - r + HALF) / CELL)), x1 = Math.min(N - 1, Math.floor((x + r + HALF) / CELL));
    const z0 = Math.max(0, Math.ceil((z - r + HALF) / CELL)), z1 = Math.min(N - 1, Math.floor((z + r + HALF) / CELL));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const px = ix * CELL - HALF, pz = iz * CELL - HALF, d = Math.hypot(px - x, pz - z);
      if (d <= r) fn(iz * N + ix, d, px, pz);
    }
  }
  // Tar dh meter av toppen i én rute og legger massen i mix. Fjell er mye seigere enn jord.
  take(i, dh, mix) {
    if (dh <= 0 || this.locked(i)) return 0;
    const l = Math.min(dh, this.loose[i]);
    let got = l;
    mix.ore += l * AREA * this.ore[i]; mix.gravel += l * AREA * this.gravel[i];
    this.loose[i] -= l;
    let rest = dh - l;
    if (rest > 1e-5) {
      if (this.soil[i] <= this.rock[i]) rest *= .2;
      mix.ore += rest * AREA * oreAt(this.xOf(i), this.soil[i], this.zOf(i));
      this.soil[i] -= rest; got += rest;
    }
    mix.v += got * AREA;
    this.grass[i] = 0; this.pack[i] = 0;
    this.touch(i); this.wake(i);
    for (const n of NEAR) this.wake(i + n.off);
    return got * AREA;
  }
  // Løsner fast grunn i én rute uten å flytte den: dh meter går fra fast til løs, til det løse laget er max meter tykt. Fjell går tregere.
  loosen(i, dh, max) {
    if (this.locked(i)) return 0;
    const d = Math.min(dh * (this.soil[i] <= this.rock[i] ? .35 : 1), max - this.loose[i]); if (d <= 1e-5) return 0;
    const ore = this.oreHere(i);
    this.soil[i] -= d; this.add(i, d, ore, 0);
    return d * AREA;
  }
  add(i, dh, oreFrac, gravelFrac) {
    const old = this.loose[i], sum = old + dh;
    this.ore[i] = (this.ore[i] * old + oreFrac * dh) / sum;
    this.gravel[i] = (this.gravel[i] * old + gravelFrac * dh) / sum;
    this.loose[i] = sum;
    if (sum > .03) this.grass[i] = 0;
    this.pack[i] *= Math.max(0, 1 - dh * 4);
    this.touch(i); this.wake(i);
  }
  // Tømmer v m³ fra mix i en myk haug rundt punktet. Returnerer det som faktisk ble lagt ut.
  drop(x, z, r, mix, v) {
    v = Math.min(v, mix.v);
    if (v <= 0) return 0;
    let total = 0; const cells = [];
    this.each(x, z, Math.max(r, CELL), (i, d) => {
      if (this.locked(i)) return;
      const w = 1.15 - d / Math.max(r, CELL); total += w; cells.push(i, w);
    });
    if (!total) return 0;
    const ore = mix.ore / mix.v, gravel = mix.gravel / mix.v;
    for (let k = 0; k < cells.length; k += 2) this.add(cells[k], v * cells[k + 1] / total / AREA, ore, gravel);
    pour(mix, newMix(), v);
    return v;
  }
  // Tunge hjul trykker spor i fast jord. Dybden følger hjultrykket: under 35 kN skjer ingenting, ved 150 kN blir sporet rundt 30 cm.
  // Grus bærer bedre enn jord. Massen som trykkes ut, legger seg som en voll på hver side, og resten er pakket sammen.
  wear(i, load, amount) {
    if (this.locked(i) || this.loose[i] > .06 || this.soil[i] <= this.rock[i]) return;
    const want = clamp((load - 45e3) / 150e3, 0, 1) * .32 * (1 - .65 * this.gravel[i]), dh = Math.min((want - this.rut[i]) * amount, .02);
    if (dh < .0015) return;
    const mix = newMix(), deep = this.rut[i] + dh; this.take(i, dh, mix);
    const ore = mix.v ? mix.ore / mix.v : 0, gr = mix.v ? mix.gravel / mix.v : 0, out = mix.v / AREA / 4;   // alt som trykkes ned i sporet, kommer opp igjen langs kantene
    for (const off of [1, -1, N, -N]) { const k = i + off; if (k >= 0 && k < COUNT && !this.locked(k)) this.add(k, out, ore, gr); }
    this.rut[i] = deep; this.pack[i] = 1;
  }
  // Pakker løs masse til fast bunn. Løs masse synker litt sammen, så hjul og belter setter spor.
  press(i, amount) {
    if (this.locked(i)) return;
    const p = Math.min(1, this.pack[i] + amount), d = p - this.pack[i];
    if (d <= 0) return;
    this.pack[i] = p;
    if (this.held?.(i)) { this.touch(i); return; }        // fint terreng holder formen sin. Masse forsvinner aldri under beltene.
    if (this.loose[i] > .02) {
      // Løs masse skvises ut til sidene under vekten og blir liggende som en voll langs sporet. Ingenting forsvinner: volumet er det samme før og etter.
      const l = this.loose[i], out = l * .3 * d; this.loose[i] = l - out;
      for (const off of [1, -1, N, -N]) { const k = i + off; if (k >= 0 && k < COUNT && !this.locked(k)) this.add(k, out / 4, this.ore[i], this.gravel[i]); else this.loose[i] += out / 4; }
    }
    else this.grass[i] = Math.max(0, this.grass[i] - d * .6);
    this.touch(i);
  }
  normal(x, z, out) {
    const e = .6;
    return out.set(this.sample(x - e, z) - this.sample(x + e, z), 2 * e, this.sample(x, z - e) - this.sample(x, z + e)).normalize();
  }
  // Ras: masse brattere enn rasvinkelen siger til laveste nabo.
  relax(budget = 9000) {
    const work = this.queue; this.queue = [];
    for (let k = 0; k < work.length; k++) {
      const i = work[k];
      if (k >= budget) { this.queue.push(i); continue; }
      this.queued[i] = 0;
      if (this.locked(i)) continue;
      const h = this.heightAt(i), firm = this.loose[i] < .01;
      const tan = firm ? (this.soil[i] < this.rock[i] ? 5 : 1.9) : (.68 + .5 * this.pack[i]) * (this.held?.(i) ? 2.3 : 1);
      let best = 0, to = -1;
      for (const n of NEAR) {
        const j = i + n.off, over = (h - this.heightAt(j)) - tan * n.dist;
        if (over > best && !this.locked(j)) { best = over; to = j; }
      }
      if (best < .012) continue;
      let ore, gravel = 0, move;
      if (firm) {
        move = best * .3; ore = oreAt(this.xOf(i), this.soil[i], this.zOf(i)); this.soil[i] -= move;
      } else {
        move = Math.min(best * .42, this.loose[i]); ore = this.ore[i]; gravel = this.gravel[i]; this.loose[i] -= move;
      }
      this.grass[i] = 0; this.touch(i);
      this.add(to, move, ore, gravel);
      this.wake(i);
      for (const n of NEAR) { this.wake(i + n.off); this.wake(to + n.off); }
    }
  }
  // Grep under hjul og belter, 0–1.
  grip(x, z) {
    const i = this.index(x, z), l = this.loose[i], p = this.pack[i];
    const bare = this.grass[i] > .5 ? .6 : .55 + .33 * p;
    const top = l > .05 ? .46 + .4 * p : bare;
    return clamp(top + (l > .05 ? this.gravel[i] * .35 : 0), .3, 1);
  }
  volume() { let s = 0; for (let i = 0; i < COUNT; i++) s += this.soil[i] + this.loose[i]; return s * AREA; }
  save() {
    const o = {};
    for (const k of ['soil', 'loose', 'ore', 'gravel', 'grass', 'pack']) o[k] = this[k].slice();
    return o;
  }
  load(o) {
    for (const k of Object.keys(o)) if (this[k]?.length === o[k].length) this[k].set(o[k]);
    this.dirty = { x0: 0, x1: N - 1, z0: 0, z1: N - 1 };
  }
}
