// Massen foran et skjær. Terrenget har ruter på 75 cm, og det er for grovt til en haug som skal ligge inntil stålet.
// Derfor ligger massen som skyves i et fint felt med ruter på 12,5 cm som følger skjæret. Feltet ligger oppå terrenget og eier bare den løse massen i bevegelse.
// Skjæret er en vegg: massen kan ikke rase bakover gjennom det, bare ut forbi endene eller over toppen. Det som blir liggende igjen, skrives tilbake til terrenget.
// Ingenting forsvinner: volumet i feltet pluss terrenget er det samme hele tiden.
import * as THREE from 'three';
import { soilTexture } from './masse.js';

const CELL = .125, NF = 112, COUNT = NF * NF, FA = CELL * CELL, TAN = Math.tan(36 * Math.PI / 180) * CELL, SHARDS = 7000;
const M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();
const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

export class BladeField {
  constructor(terrain, scene, area) {
    Object.assign(this, { t: terrain, area, h: new Float32Array(COUNT), ore: new Float32Array(COUNT), gr: new Float32Array(COUNT), g: new Float32Array(COUNT), ox: 1e9, oz: 1e9, tick: 0, dirty: false, awake: false, total: 0, front: 0 });
    const geo = new THREE.PlaneGeometry(1, 1, NF, NF).rotateX(-Math.PI / 2), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let j = 0; j <= NF; j++) for (let i = 0; i <= NF; i++) { const k = j * (NF + 1) + i; p.setXYZ(k, i * CELL, 0, j * CELL); uv.setXY(k, i * CELL * .8, j * CELL * .8); }
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3), 3));
    this.idx = new Uint32Array(COUNT * 6); geo.setIndex(new THREE.BufferAttribute(this.idx, 1)); geo.setDrawRange(0, 0);
    const tex = soilTexture();
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, bumpMap: tex, bumpScale: 2.4, roughness: 1 }));
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
    // Flak og småstein på overflata: flate, kantete skår i ulik størrelse. De er bare tegnet.
    const shard = new THREE.IcosahedronGeometry(1, 0), sp = shard.attributes.position;
    for (let i = 0; i < sp.count; i++) { const k = .7 + .6 * Math.abs(Math.sin(sp.getX(i) * 12.9 + sp.getY(i) * 78.2 + sp.getZ(i) * 37.7)); sp.setXYZ(i, sp.getX(i) * k, sp.getY(i) * k * .38, sp.getZ(i) * k); }
    shard.computeVertexNormals();
    this.shards = new THREE.InstancedMesh(shard, new THREE.MeshStandardMaterial({ roughness: 1 }), SHARDS); this.shards.castShadow = this.shards.receiveShadow = true; this.shards.frustumCulled = false; this.shards.count = 0; this.mesh.add(this.shards);
    this.has = new Uint8Array((NF + 1) * (NF + 1));
  }
  get volume() { return this.total; }
  cell(x, z) { const i = Math.floor((x - this.ox) / CELL), j = Math.floor((z - this.oz) / CELL); return i < 0 || j < 0 || i >= NF || j >= NF ? -1 : j * NF + i; }
  // Legger dh meter masse i en rute i feltet. Blandingen av malm og grus følger med.
  put(i, dh, ore, gr) { const old = this.h[i], sum = old + dh; if (sum <= 0) return; this.ore[i] = (this.ore[i] * old + ore * dh) / sum; this.gr[i] = (this.gr[i] * old + gr * dh) / sum; this.h[i] = sum; }
  // Skriver massen i en rute tilbake til terrenget der den ligger.
  commit(i) { const h = this.h[i]; if (h <= 0) return; const x = this.ox + (i % NF + .5) * CELL, z = this.oz + ((i / NF | 0) + .5) * CELL; this.toTerrain(x, z, h * FA, this.ore[i], this.gr[i]); this.h[i] = 0; }
  toTerrain(x, z, vol, ore, gr) { const k = this.t.index(x, z); this.t.add(k, vol / this.area, ore, gr); this.t.wake(k); }
  commitAll() { for (let i = 0; i < COUNT; i++) if (this.h[i] > 0) this.commit(i); this.total = this.front = 0; this.dirty = true; this.draw(); }
  // Feltet flyttes i hele ruter når skjæret nærmer seg kanten. Det som faller utenfor, går tilbake til terrenget.
  recentre(x, z) {
    const ox = Math.round((x - NF * CELL / 2) / CELL) * CELL, oz = Math.round((z - NF * CELL / 2) / CELL) * CELL;
    if (Math.abs(ox - this.ox) < 2 && Math.abs(oz - this.oz) < 2) return;
    if (this.ox > 1e8) { this.ox = ox; this.oz = oz; this.ground(); return; }
    const sx = Math.round((ox - this.ox) / CELL), sz = Math.round((oz - this.oz) / CELL), h = new Float32Array(COUNT), o = new Float32Array(COUNT), g = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      if (this.h[i] <= 0) continue; const a = i % NF - sx, b = (i / NF | 0) - sz;
      if (a < 0 || b < 0 || a >= NF || b >= NF) this.commit(i); else { const k = b * NF + a; h[k] = this.h[i]; o[k] = this.ore[i]; g[k] = this.gr[i]; }
    }
    this.h = h; this.ore = o; this.gr = g; this.ox = ox; this.oz = oz; this.ground(); this.dirty = true;
  }
  ground() { const t = this.t, g = this.g; for (let j = 0, k = 0; j < NF; j++) for (let i = 0; i < NF; i++, k++) g[k] = t.sample(this.ox + (i + .5) * CELL, this.oz + (j + .5) * CELL); }
  // Legger massen skjæret nettopp har kuttet, jevnt langs stålet, rett foran det.
  spread(mix, b) {
    const n = Math.max(4, Math.round(b.hw * 2 / CELL)), ore = mix.ore / mix.v, gr = mix.gravel / mix.v, dh = mix.v / n / FA;
    for (let k = 0; k < n; k++) { const l = (k + .5) / n * 2 * b.hw - b.hw, i = this.cell(b.x + b.rx * l + b.nx * .12, b.z + b.rz * l + b.nz * .12); if (i < 0) this.toTerrain(b.x + b.rx * l, b.z + b.rz * l, mix.v / n, ore, gr); else this.put(i, dh, ore, gr); }
    mix.v = mix.ore = mix.gravel = 0; this.awake = this.dirty = true;
  }
  // Ett steg. b er skjæret: midten av eggen (x, y, z), normalen framover (nx, nz), retningen mot venstre (rx, rz), halv bredde hw, høyde top, og left som er hvor mye eggen stiger per meter mot venstre.
  step(dt, b) {
    this.recentre(b.x, b.z);
    const moved = !this.last || Math.abs(b.x - this.last[0]) + Math.abs(b.z - this.last[1]) + Math.abs(b.y - this.last[2]) > 1e-4; this.last = [b.x, b.y, b.z];
    if (!this.awake && !moved) return;
    if (this.total <= 0 && !this.awake) return;
    if (this.tick++ % 4 === 0) this.ground();
    const { h, g, ore, gr } = this, far = this.tick % 15 === 0; let any = false, total = 0, front = 0;
    const D = (x, z) => (x - b.x) * b.nx + (z - b.z) * b.nz, L = (x, z) => (x - b.x) * b.rx + (z - b.z) * b.rz;
    // Skjæret feier: alt som ligger der stålet er, og er høyere enn eggen, flyttes til rett foran stålet.
    for (let i = 0; i < COUNT; i++) {
      if (h[i] < 1e-5) continue; const x = this.ox + (i % NF + .5) * CELL, z = this.oz + ((i / NF | 0) + .5) * CELL, d = D(x, z), l = L(x, z);
      if (Math.abs(l) <= b.hw && d < .05 && d > -.8) {
        const edge = Math.max(b.y + l * b.left, g[i]), over = Math.min(h[i], g[i] + h[i] - edge);
        if (over > 1e-5) { const j = this.cell(x + b.nx * (.14 - d), z + b.nz * (.14 - d)); h[i] -= over; if (j < 0) this.toTerrain(x, z, over * FA, ore[i], gr[i]); else this.put(j, over, ore[i], gr[i]); any = true; }
      }
      if (far && h[i] > 0 && (d > 5.5 || d < -1.6 || Math.abs(l) > b.hw + 2.4)) { this.commit(i); any = true; }   // langt fra skjæret: massen er lagt igjen og blir terreng
    }
    // Ras: masse brattere enn rasvinkelen siger til laveste nabo. Gjennom skjæret går det bare hvis haugen er høyere enn overkanten.
    for (let pass = 0; pass < 2; pass++) for (let q = 0; q < COUNT; q++) {
      const i = pass ? COUNT - 1 - q : q, hi = h[i]; if (hi < 1e-5) continue;
      const ix = i % NF, iz = i / NF | 0, top = g[i] + hi, x = this.ox + (ix + .5) * CELL, z = this.oz + (iz + .5) * CELL, d = D(x, z), l = L(x, z);
      const wall = d >= 0 && d < CELL * 1.6 && Math.abs(l) <= b.hw && top < b.y + l * b.left + b.top;
      let best = TAN, to = -1, dx = 0, dz = 0;
      for (let k = 0; k < 4; k++) {
        const ax = k === 0 ? 1 : k === 1 ? -1 : 0, az = k === 2 ? 1 : k === 3 ? -1 : 0, jx = ix + ax, jz = iz + az;
        if (wall && D(x + ax * CELL, z + az * CELL) < 0) continue;
        const drop = jx < 0 || jz < 0 || jx >= NF || jz >= NF ? top - this.t.sample(x + ax * CELL, z + az * CELL) : top - g[jz * NF + jx] - h[jz * NF + jx];
        if (drop > best) { best = drop; to = k; dx = ax; dz = az; }
      }
      if (to < 0) continue;
      const dh = Math.min(hi, (best - TAN) * .45 + 1e-5), jx = ix + dx, jz = iz + dz; h[i] = hi - dh; any = true;
      if (jx < 0 || jz < 0 || jx >= NF || jz >= NF) this.toTerrain(x + dx * CELL, z + dz * CELL, dh * FA, ore[i], gr[i]); else this.put(jz * NF + jx, dh, ore[i], gr[i]);
    }
    for (let i = 0; i < COUNT; i++) { if (h[i] <= 0) continue; total += h[i]; const x = this.ox + (i % NF + .5) * CELL, z = this.oz + ((i / NF | 0) + .5) * CELL, d = D(x, z); if (d >= -.1 && d < 2.2 && Math.abs(L(x, z)) <= b.hw + .4) front += h[i]; }
    this.total = total * FA; this.front = front * FA; this.awake = any; if (any || moved) this.dirty = true;
  }
  draw() {
    if (!this.dirty) return; this.dirty = false;
    const { h, g, has } = this, row = NF + 1, geo = this.mesh.geometry, p = geo.attributes.position, col = geo.attributes.color; let t = 0, n = 0;
    this.mesh.position.set(this.ox > 1e8 ? 0 : this.ox, 0, this.ox > 1e8 ? 0 : this.oz);
    for (let j = 0; j <= NF; j++) for (let i = 0; i <= NF; i++) {
      let s = 0, w = 0, low = 1e9, o = 0, gv = 0;
      for (let b = j - 1; b <= j; b++) for (let a = i - 1; a <= i; a++) { if (a < 0 || b < 0 || a >= NF || b >= NF) continue; const c = b * NF + a; low = Math.min(low, g[c]); if (h[c] < .004) continue; s += g[c] + h[c]; o += this.ore[c]; gv += this.gr[c]; w++; }
      const k = j * row + i; has[k] = w ? 1 : 0;
      if (!w) { p.setY(k, low - .04); continue; }                       // utenfor haugen: kanten stikkes ned i bakken
      o /= w; gv /= w; const d = Math.max(0, 1 - o - gv), v = .85 + .3 * hash(i + this.ox * 8, j + this.oz * 8);
      p.setY(k, s / w + .02); col.setXYZ(k, (.48 * d + .05 * o + .62 * gv) * v, (.2 * d + .2 * o + .62 * gv) * v, (.1 * d + .8 * o + .6 * gv) * v);
    }
    const idx = this.idx;   // også rutene rundt haugen tegnes, så kanten skrår ned i bakken
    for (let j = 0; j < NF; j++) for (let i = 0; i < NF; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1; if (!has[a] && !has[b] && !has[c] && !has[d]) continue; idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d; }
    geo.index.needsUpdate = true; geo.setDrawRange(0, t); this.mesh.visible = t > 0; p.needsUpdate = col.needsUpdate = true; if (t) geo.computeVertexNormals();
    // Flakene ligger fast i verden, så de står stille når feltet flyttes. Tettheten følger tykkelsen: tett på haugen, spredt i kanten.
    for (let i = 0; i < COUNT && n < SHARDS; i++) {
      const hi = h[i]; if (hi < .015) continue; const ix = i % NF, iz = i / NF | 0, wx = Math.round(this.ox / CELL) + ix, wz = Math.round(this.oz / CELL) + iz, r = hash(wx, wz);
      if (r > Math.min(.62, .12 + hi * 1.6)) continue;
      const big = hash(wx + 9, wz + 3), s = big > .93 ? .1 + big * .1 : .025 + hash(wx + 5, wz) * .05, o = this.ore[i], shade = .7 + .6 * hash(wx, wz + 7);
      E.set(hash(wx, wz + 1) * .7 - .35, r * 40, hash(wx + 2, wz) * .7 - .35);
      this.shards.setMatrixAt(n, M.compose(V.set((ix + hash(wx + 1, wz)) * CELL, g[i] + hi + s * .15, (iz + hash(wx, wz + 2)) * CELL), Q.setFromEuler(E), S.setScalar(s)));
      this.shards.setColorAt(n++, hash(wx + 4, wz + 4) < o ? C.setRGB(.06 * shade, .22 * shade, .8 * shade) : C.setRGB(.5 * shade, .22 * shade, .11 * shade));
    }
    this.shards.count = n; this.shards.instanceMatrix.needsUpdate = true; if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;
  }
}
