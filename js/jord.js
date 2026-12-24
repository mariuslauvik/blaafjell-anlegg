// Jorda foran skjæret. Der en bulldoser jobber, er løs masse ekte korn (korn.js). Overalt ellers er den vanlig bakke.
// Overgangen går begge veier: skjæret gjør bakke om til korn, og korn som har lagt seg, blir bakke igjen med samme volum, samme høyde og de samme klumpene.
// Uten WebGPU brukes den gamle løsningen i felt.js.
import * as THREE from 'three';
import { N, CELL as BIG, HALF } from './world.js';
import * as gammel from './felt.js';
import { FINE, SOIL, SOIL_GLSL, fineMaterial, winDepth } from './landscape.js';
import { Korn, device, WIN, GN, SN } from './korn.js';

const SUB = 6, CELL = BIG / SUB, FA = CELL * CELL, NV = 20, NF = NV * SUB, COUNT = NF * NF, TILE = 8, NG = N * SUB, KV = 8.4, CLODS = 64;   // KV: volumet et korn med radius 1 står for, medregnet luft. Målt i hauger, slik at kornene når akkurat opp til flata
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
const dev = await device();

/* ---------- Klumpene ---------- */
// Et korn i overflata tegnes som en ujevn jordklump med smuler rundt. Langt unna holder det med selve klumpen.
function clodGeo(det, crumbs) {
  const lump = (r, sx, sy, sz, d, seed) => { const g = new THREE.IcosahedronGeometry(1, d), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = .6 + .75 * vn(x * 1.9 + seed * 3 + 9, y * 1.9 + z * 1.6 + 9); p.setXYZ(i, x * f * r * sx, y * f * r * sy, z * f * r * sz); } return g; };
  const parts = [lump(1.12, 1.2, .72, 1, det, 1)]; for (let i = 0; i < crumbs; i++) { const a = i * 2.4, d = 1 + .75 * hash(i, 1), g = lump(.16 + .2 * hash(i, 2), 1, .8, 1.1, 0, i); g.translate(Math.cos(a) * d, (hash(i, 4) - .5) * 1.3, Math.sin(a) * d); parts.push(g); }
  const P = [], Q = [], v = new THREE.Vector3(), w = new THREE.Vector3();
  for (const g of parts) { const p = g.attributes.position; g.computeBoundingSphere(); g.computeVertexNormals(); const c = g.boundingSphere.center, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); v.fromBufferAttribute(p, i).sub(c).normalize().multiplyScalar(.45).add(w.fromBufferAttribute(n, i).multiplyScalar(.7)).normalize(); Q.push(v.x, v.y, v.z); } }
  return { position: new THREE.Float32BufferAttribute(P, 3), normal: new THREE.Float32BufferAttribute(Q, 3) };
}
const NEAR = clodGeo(1, 9), FAR = clodGeo(0, 0); let CMAT = null, CDEP = null;
function clodMesh(attrs, shape) {
  if (!CMAT) {
    const vert = s => { Object.assign(s.uniforms, SOIL); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iP;attribute vec4 iR;attribute vec2 iC;varying vec2 vC;varying vec3 vWp;vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=qr(iR,normal);').replace('#include <begin_vertex>', 'vC=iC;vec3 transformed=qr(iR,position*iP.w*(.55+.6*iC.x*iC.x))+iP.xyz;vWp=transformed;'); };
    CMAT = new THREE.MeshStandardMaterial({ roughness: .97 }); CMAT.onBeforeCompile = s => { vert(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vC;varying vec3 vWp;' + SOIL_GLSL).replace('#include <color_fragment>', 'diffuseColor.rgb=soilC(vWp,.15*vC.x,step(.5,vC.y)*step(vC.y,1.5),step(1.5,vC.y))*(.72+.42*grit(vWp))*(.9+.2*fract(vC.x*7.3));'); };
    CDEP = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); CDEP.onBeforeCompile = vert;
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', shape.position); g.setAttribute('normal', shape.normal); for (const k in attrs) g.setAttribute(k, attrs[k]); g.instanceCount = 0;
  const m = new THREE.Mesh(g, CMAT); m.customDepthMaterial = CDEP; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m;
}
const inst = n => { const a = s => new THREE.InstancedBufferAttribute(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage); return { iP: a(4), iR: a(4), iC: a(2) }; };

/* ---------- Bakken der det er jobbet før ---------- */
// lo sier hva en fin rute er: 0 urørt, 1–100 skåret bunn, 101–255 løs jord.
const look = lo => lo === 0 ? 0 : lo <= 100 ? 1 : 1 + (lo - 100) / 155;
class NyDetail extends gammel.Detail {
  constructor(t, scene) { super(t, scene); t.held = k => this.active[k] > 0;   // terrenget lar det fine terrenget ligge i ro
    this.clods = new Map(); this.turf = new Uint8Array(N * N); this.urgent = false; this.focus = null; }
  mark(k, v) { if (v && !this.active[k]) (this.news ??= new Set()).add(k); super.mark(k, v); }
  clear() { const mine = [...this.fields].filter(f => f.reset); for (const f of mine) this.fields.delete(f); super.clear(); this.clods?.clear(); this.turf?.fill(0); for (const f of mine) { f.reset(); this.fields.add(f); } }
  addClod(k, o) { let a = this.clods.get(k); if (!a) this.clods.set(k, a = []); if (a.length < CLODS) a.push(o); else { const i = Math.random() * CLODS | 0; if (a[i].r < o.r) a[i] = o; } }
  save() {
    const undo = []; for (const f of this.fields) if (f.snap) undo.push(f.snap());
    const o = super.save(); for (const u of undo) u();
    const c = []; for (const [k, a] of this.clods) for (const q of a) c.push(k, q.x, q.y, q.z, q.r, ...q.q, q.s, q.o); o.clods = Float32Array.from(c); o.turf = this.turf.slice(); return o;
  }
  load(o) {
    super.load(o && { ...o, fields: [] }); if (o?.turf?.length === this.turf.length) this.turf.set(o.turf);
    for (const s of o?.fields ?? []) {
      const f = new KornField(this.t, this.scene, this); f.kx = s.kx; f.kz = s.kz; f.ready = true;
      s.ab.forEach((p, m) => { const a = p % NV, b = p / NV | 0; f.used[p] = 1; for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const w = (b * SUB + j) * NF + a * SUB + i, d = m * 36 + j * SUB + i; f.h[w] = s.h[d]; f.c[w] = s.c[d]; f.lo[w] = s.lo[d]; f.ore[w] = s.ore[d]; f.gr[w] = s.gr[d]; } });
      f.commitAll(); f.dispose();
    }
    const c = o?.clods; if (c) for (let i = 0; i < c.length; i += 11) this.addClod(c[i], { x: c[i + 1], y: c[i + 2], z: c[i + 3], r: c[i + 4], q: [c[i + 5], c[i + 6], c[i + 7], c[i + 8]], s: c[i + 9], o: c[i + 10] });
    for (let q = 0; q < this.mask.length; q++) if (this.mask[q]) { const gx = q % NG, k = ((q - gx) / NG / SUB | 0) * N + (gx / SUB | 0); if (this.active[k] !== 1) this.mask[q] = 0; } this.maskDirty = true;
    this.urgent = true; this.update();      // hele det fine terrenget bygges med en gang, så det ikke er hull etter innlasting
  }
  // Gjør en urørt grovrute til fint terreng uten å endre den.
  fresh(k) {
    let r = this.res.get(k); if (r || this.active[k] === 2) return r; const x = k % N, z = (k - x) / N; this.res.set(k, r = new Float32Array(36)); this.lo.set(k, new Uint8Array(36)); this.active[k] = 1; (this.news ??= new Set()).add(k);
    for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) this.setMask(x * SUB + i, z * SUB + j, 255); this.touchTile(k); return r;
  }
  // Endres høyden i ett grovt punkt, skal ikke formen rundt flytte seg. Avviket i de fine rutene justeres like mye motsatt vei.
  hold(k, d, field, all) {
    const kx = k % N, kz = (k - kx) / N; let miss = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const x = kx + a, z = kz + b; if (x < 0 || z < 0 || x >= N || z >= N) continue; const n = z * N + x, fa = x - field.kx, fb = z - field.kz, inF = field.ready && fa >= 0 && fb >= 0 && fa < NV && fb < NV && this.active[n] !== 1; let r = this.res.get(n);
      // Også urørt bakke ved siden av holdes i ro. Den blir en del av det fine terrenget, men ser ut som før.
      if (!r && !inF) { if (Math.abs(d) < .002 && !all) { miss += d * (a ? .125 : .75) * (b ? .125 : .75); continue; } r = this.fresh(n); }
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
        const w = (1 - Math.abs(a + (i + .5) / SUB - .5)) * (1 - Math.abs(b + (j + .5) / SUB - .5)); if (w <= 0) continue;
        if (r) r[j * SUB + i] -= d * w; else { field.c[(fb * SUB + j) * NF + fa * SUB + i] -= d * w; if (Math.abs(d * w) > 1e-5) field.used[fb * NV + fa] = 1; }
      }
      if (r) this.touchTile(z * N + x);
    }
    // Naboer som ikke ble holdt, fulgte med noen tidels millimeter. Det trekkes fra her, så volumet alltid går opp.
    const own = this.res.get(k); if (own && miss) for (let p = 0; p < 36; p++) own[p] -= miss;
  }
  update() {
    if (this.news) { this.t.marks?.wipe(this.news); this.news = null; }      // gamle spor forsvinner der jorda blir rørt
    if (OWNER && !(OWNER.shown && OWNER.uB0 === OWNER.kx && OWNER.uB1 === OWNER.kz)) return;
    const ph = FINE.land.defines?.PHOTO; for (const m of FINE.all) if (ph && !m.defines.PHOTO) { m.defines = { ...m.defines, PHOTO: 1 }; m.needsUpdate = true; }
    let n = this.urgent ? 1e3 : 1; this.urgent = false; for (const key of this.dirty) { this.dirty.delete(key); this.build(key); if (--n <= 0) break; }
    if (this.maskDirty) { this.maskDirty = false; this.tex.needsUpdate = true; }
    const F = this.focus; if (F && this.frame++ % 10 === 0) for (const o of this.tiles.values()) { const u = o.userData, d = Math.hypot(u.cx - F.x, u.cz - F.z); u.near.visible = d < 22; u.far.visible = d >= 22 && d < 60; }
  }
  build(key) {
    const tx = key % 1000, tz = (key - tx) / 1000, t = this.t, W = TILE * SUB, row = W + 1; let o = this.tiles.get(key), any = false; if (tx < 0 || tz < 0) return;
    for (let b = 0; b < TILE && !any; b++) for (let a = 0; a < TILE; a++) { const x = tx * TILE + a, z = tz * TILE + b; if (x < N && z < N && this.active[z * N + x] === 1) { any = true; break; } }
    if (!any) { if (o) { this.scene.remove(o); o.geometry.dispose(); this.tiles.delete(key); } return; }
    if (!o) {
      const g = new THREE.BufferGeometry(), add = (n, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(row * row * s), s)); add('position', 3); add('normal', 3); add('splat', 4); add('deep', 2); add('fin', 4); g.setIndex(new THREE.BufferAttribute(new Uint32Array(W * W * 6), 1));
      { const n = 4 * W * 4 * 2; for (const k in g.attributes) { const q = g.attributes[k]; g.setAttribute(k, new THREE.BufferAttribute(new Float32Array((row * row + n) * q.itemSize), q.itemSize)); } g.setIndex(new THREE.BufferAttribute(new Uint32Array(W * W * 6 + 4 * W * TILE * 6), 1)); }
      o = new THREE.Mesh(g, this.tileMat ??= fineMaterial(null)); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.scene.add(o); this.tiles.set(key, o);
      Object.assign(o.userData, { cx: (tx + .5) * TILE * BIG - HALF, cz: (tz + .5) * TILE * BIG - HALF, cap: 0 }); o.userData.near = new THREE.Group(); o.userData.far = new THREE.Group(); o.add(o.userData.near, o.userData.far);
      const F = this.focus; if (F) { const d = Math.hypot(o.userData.cx - F.x, o.userData.cz - F.z); o.userData.near.visible = d < 22; o.userData.far.visible = d >= 22; }
    }
    const x0 = tx * TILE * BIG - HALF - BIG / 2, z0 = tz * TILE * BIG - HALF - BIG / 2, gx0 = tx * W, gz0 = tz * W, A = o.geometry.attributes, P = A.position.array, S = A.splat.array, Fi = A.fin.array, idx = o.geometry.index.array; let ti = 0;
    const lo = (gx, gz) => { const kx = Math.floor(gx / SUB), kz = Math.floor(gz / SUB), r = this.lo.get(kz * N + kx); return r ? look(r[(gz - kz * SUB) * SUB + gx - kx * SUB]) : 0; };
    for (let j = 0; j <= W; j++) for (let i = 0; i <= W; i++) {
      const k = j * row + i, x = x0 + i * CELL, z = z0 + j * CELL; let h = 0, l = 0, hn = 0;
      for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) { const gx = gx0 + i + di, gz = gz0 + j + dj, r = this.res.get(Math.floor(gz / SUB) * N + Math.floor(gx / SUB)); if (r) { h += this.fine(gx, gz); l += lo(gx, gz); hn++; } }
      P[k * 3] = x; P[k * 3 + 1] = t.sample(x, z) + (hn ? h / hn : 0) + .015; P[k * 3 + 2] = z;
      const u = clamp((x + HALF) / BIG, 0, N - 1.001), v = clamp((z + HALF) / BIG, 0, N - 1.001), a = u | 0, b = v | 0, fu = u - a, fv = v - b, q = b * N + a, m = T => (T[q] * (1 - fu) + T[q + 1] * fu) * (1 - fv) + (T[q + N] * (1 - fu) + T[q + N + 1] * fu) * fv, ls = clamp(m(t.loose) * 8, 0, 1), or = m(t.ore), gr = m(t.gravel);
      S[k * 4] = Math.max(m(t.grass), m(this.turf)); S[k * 4 + 1] = gr * ls; S[k * 4 + 2] = ls > .3 ? or : 0; S[k * 4 + 3] = m(t.pack); Fi[k * 4] = l / 4; Fi[k * 4 + 1] = ls > .3 ? or : 0; Fi[k * 4 + 2] = ls > .3 ? gr : 0;
    }
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const kx = tx * TILE + (i / SUB | 0), kz = tz * TILE + (j / SUB | 0); if (kx >= N || kz >= N || this.active[kz * N + kx] !== 1 || !this.mask[(gz0 + j) * NG + gx0 + i]) continue;
      const a = j * row + i; idx[ti++] = a; idx[ti++] = a + row; idx[ti++] = a + 1; idx[ti++] = a + 1; idx[ti++] = a + row; idx[ti++] = a + row + 1;
    }
    const Q = A.normal.array; for (let j = 0; j <= W; j++) for (let i = 0; i <= W; i++) { const k = j * row + i, dx = (i > 0 ? 1 : 0) + (i < W ? 1 : 0), dz = (j > 0 ? 1 : 0) + (j < W ? 1 : 0), nx = (P[(k - (i > 0)) * 3 + 1] - P[(k + (i < W)) * 3 + 1]) / dx, nz = (P[(k - (j > 0) * row) * 3 + 1] - P[(k + (j < W) * row) * 3 + 1]) / dz, l = Math.hypot(nx, CELL, nz); Q[k * 3] = nx / l; Q[k * 3 + 1] = CELL / l; Q[k * 3 + 2] = nz / l; }
    // Skjørt langs kanter der naboen tegnes av noe annet enn denne flisa.
    let e = row * row; const last = A.position.count, solid = (i, j) => i >= 0 && j >= 0 && i < W && j < W && this.active[(tz * TILE + (j / SUB | 0)) * N + tx * TILE + (i / SUB | 0)] === 1 && this.mask[(gz0 + j) * NG + gx0 + i], side = (p, q) => { if (e + 2 > last || ti + 6 > idx.length) return; for (const s of [p, q]) { for (const n in A) { const a = A[n], z = a.itemSize; for (let c = 0; c < z; c++) a.array[e * z + c] = a.array[s * z + c]; } P[e * 3 + 1] -= .35; e++; } idx[ti++] = p; idx[ti++] = e - 2; idx[ti++] = q; idx[ti++] = q; idx[ti++] = e - 2; idx[ti++] = e - 1; };
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { if (!solid(i, j)) continue; const a = j * row + i; if ((i % SUB === 0) && !solid(i - 1, j)) side(a, a + row); if (i % SUB === SUB - 1 && !solid(i + 1, j)) side(a + row + 1, a + 1); if (j % SUB === 0 && !solid(i, j - 1)) side(a + 1, a); if (j % SUB === SUB - 1 && !solid(i, j + 1)) side(a + row, a + row + 1); }
    for (const n in A) A[n].needsUpdate = true; o.geometry.index.needsUpdate = true; o.geometry.setDrawRange(0, ti);
    // Klumpene som ble liggende, står akkurat der kornene stoppet.
    const list = []; for (let b = 0; b < TILE; b++) for (let a = 0; a < TILE; a++) { const k = (tz * TILE + b) * N + tx * TILE + a; if (this.active[k] === 1) { const c = this.clods.get(k); if (c) list.push(...c); } }
    const U = o.userData; if (list.length > U.cap) { U.near.clear(); U.far.clear(); U.cap = Math.ceil(list.length * 1.3) + 32; U.at = inst(U.cap); U.near.add(clodMesh(U.at, NEAR)); const f = clodMesh(U.at, FAR); f.castShadow = false; U.far.add(f); }
    if (U.at) { list.forEach((c, i) => put(U.at, i, c)); for (const n in U.at) U.at[n].needsUpdate = true; for (const g of [U.near, U.far]) g.children[0].geometry.instanceCount = list.length; }
  }
}
const put = (A, i, c) => { A.iP.array.set([c.x, c.y, c.z, c.r], i * 4); A.iR.array.set(c.q, i * 4); A.iC.array[i * 2] = c.s; A.iC.array[i * 2 + 1] = c.o; };

/* ---------- Der maskinen jobber ---------- */
const K0 = t => performance.now() - t, POOL = new Map(); let OWNER = null;
class KornField {
  constructor(t, scene, det) {
    const f = n => new Float32Array(n);
    Object.assign(this, { t, scene, det, h: f(COUNT), c: f(COUNT), ore: f(COUNT), gr: f(COUNT), g: f(COUNT), lo: new Uint8Array(COUNT), used: new Uint8Array(NV * NV), on: new Uint8Array(COUNT), hit: new Uint8Array(COUNT), kx: -1e9, kz: -1e9, oy: 0, ready: false, tick: 0, front: 0, deep: 0, cutNow: 0, total: 0, idle: 0, alive: 0, dirty: false, debt: { v: 0, ore: 0, gr: 0 }, mats: 0, ms: 0 });
    det.fields.add(this);
  }
  get ox() { return this.kx * BIG - HALF - BIG / 2; } get oz() { return this.kz * BIG - HALF - BIG / 2; }
  get volume() { let s = 0; for (let i = 0; i < COUNT; i++) s += this.h[i] + this.c[i]; return s * FA + this.loft; }
  // Massen som er korn akkurat nå.
  get loft() { let s = this.debt.v; if (OWNER === this) for (let i = 0; i < this.k.n; i++) if (this.on1[i]) s += KV * this.rr[i] ** 3; return s; }
  cell(x, z) { const i = Math.floor((x - this.ox) / CELL), j = Math.floor((z - this.oz) / CELL); return i < 0 || j < 0 || i >= NF || j >= NF ? -1 : j * NF + i; }
  dispose() { if (OWNER === this) { this.commitAll(); OWNER = null; } this.scene.remove(this.mesh, this.stones); this.mesh?.geometry.dispose(); this.det.fields.delete(this); }
  own(size) {
    if (OWNER === this) return; OWNER?.commitAll(); OWNER = this;
    let k = POOL.get(size); if (!k) POOL.set(size, k = new Korn(dev, size)); this.k = k; k.n = 0; k.ops.length = 0; k.sh = null; k.wipe = true; const M = k.max;
    if (!this.on1) {
      Object.assign(this, { on1: new Uint8Array(M), rr: new Float32Array(M), of: new Float32Array(M), gf: new Float32Array(M), px: new Float32Array(M), py: new Float32Array(M), pz: new Float32Array(M), rest: new Float32Array(M), qq: new Float32Array(M * 4), born: new Uint32Array(M), vis: new Uint8Array(M), sd: new Float32Array(M) });
      for (let i = 0; i < M; i++) this.sd[i] = Math.random();
      const tx = (n, d, f, T) => { const x = new THREE.DataTexture(d, n, n, f, T); x.magFilter = x.minFilter = THREE.LinearFilter; return x; };
      this.B = new Float32Array(COUNT * 4); this.ov = new Float32Array(SN * SN); this.co = new Float32Array(NV * NV * 4);
      this.uni = { tB: { value: tx(NF, this.B, THREE.RGBAFormat, THREE.FloatType) }, tS: { value: tx(SN, this.ov, THREE.RedFormat, THREE.FloatType) }, tC: { value: tx(NV, this.co, THREE.RGBAFormat, THREE.FloatType) }, uB: { value: new THREE.Vector2() }, uLive: { value: new THREE.Vector2() } };
      const g = new THREE.PlaneGeometry(WIN + 2 * WIN / SN, WIN + 2 * WIN / SN, SN + 2, SN + 2).rotateX(-Math.PI / 2).translate(WIN / 2, 0, WIN / 2); g.deleteAttribute('uv'); this.mesh = new THREE.Mesh(g, fineMaterial(this.uni)); this.mesh.customDepthMaterial = winDepth(this.uni); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false;
      this.at = inst(M); this.stones = clodMesh(this.at, NEAR); this.scene.add(this.mesh, this.stones);
    }
    this.on1.fill(0); this.free = Array.from({ length: M }, (_, i) => M - 1 - i); this.freed = []; this.alive = 0; this.pools = Array.from({ length: 5 }, () => new Float32Array(COUNT * 4)); this.gen = (this.gen ?? 0) + 1; this.shown = false; this.last = null;
  }
  /* Bakke ut av og inn i vinduet */
  toTerrain(x, z, v, ore, gr) { const k = this.t.index(x, z), r = this.det.fresh(k), kx = k % N, kz = (k - kx) / N; if (r) { const p = clamp(Math.floor((z + HALF + BIG / 2) / CELL) - kz * SUB, 0, 5) * SUB + clamp(Math.floor((x + HALF + BIG / 2) / CELL) - kx * SUB, 0, 5); r[p] += v / FA; this.det.lo.get(k)[p] = 255; this.det.touchTile(k); } else { this.t.add(k, v / (BIG * BIG), ore, gr); this.t.wake(k); } }
  bake(a, b) {
    const { h, c, lo, t, det } = this, kx = this.kx + a, kz = this.kz + b; this.used[b * NV + a] = 0; if (kx < 0 || kz < 0 || kx >= N || kz >= N) return;
    const k = kz * N + kx, r = new Float32Array(36), l8 = new Uint8Array(36); let sum = 0, hs = 0, os = 0, gs = 0, big = 0, any = 0;
    for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const q = (b * SUB + j) * NF + a * SUB + i, p = j * SUB + i, v = h[q] + c[q]; sum += v; hs += h[q]; os += h[q] * this.ore[q]; gs += h[q] * this.gr[q]; r[p] = v; l8[p] = lo[q]; any |= lo[q]; big = Math.max(big, Math.abs(v)); h[q] = c[q] = 0; lo[q] = 0; this.on[q] = 0; }
    const cover = l8.reduce((n, v) => n + (v > 0), 0), turf = t.grass[k], mean = sum / 36, keep = any || big > .002;
    if (keep) { det.res.set(k, r); det.lo.set(k, l8); } else { det.res.delete(k); det.lo.delete(k); for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) det.setMask(kx * SUB + i, kz * SUB + j, 0); }
    if (mean > 1e-7) t.add(k, mean, hs > 0 ? os / hs : t.ore[k], hs > 0 ? gs / hs : t.gravel[k]); else if (mean < -1e-7) { const l = Math.min(t.loose[k], -mean); t.loose[k] -= l; t.soil[k] += mean + l; t.grass[k] = 0; t.touch(k); }
    if (turf > .5) det.turf[k] = 1; if (cover < 30) t.grass[k] = turf;
    if (Math.abs(mean) > 1e-7) t.wake(k); if (keep) det.hold(k, mean, this, cover >= 30);      // en rute som er så godt som urørt, går helt tilbake til det grove terrenget, med volumet sitt
    det.active[k] = -1 & 255; det.mark(k, keep ? 1 : 0); det.touchTile(k); det.urgent = true;
  }
  take(a, b) {
    const k = (this.kz + b) * N + this.kx + a, det = this.det, r = det.res.get(k); if (!r) return; const l8 = det.lo.get(k), t = this.t, loose = t.loose[k] > .03;
    for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const q = (b * SUB + j) * NF + a * SUB + i, p = j * SUB + i; this.c[q] += r[p]; if (l8 && l8[p] > this.lo[q]) this.lo[q] = l8[p]; if (!(this.h[q] > 0)) { this.ore[q] = loose ? t.ore[k] : 0; this.gr[q] = loose ? t.gravel[k] : 0; } }
    det.res.delete(k); det.lo.delete(k); this.used[b * NV + a] = 1; det.active[k] = 2; (this.later ??= []).push(k);     // flisa bygges om først når vinduet faktisk viser ruta
  }
  recentre(b) {
    const kx = Math.round((b.x + HALF) / BIG) - NV / 2, kz = Math.round((b.z + HALF) / BIG) - NV / 2, oy = b.y - 2;
    if (!this.ready) { this.oy = oy; this.kx = kx; this.kz = kz; this.ready = true; } else {
      const dy = Math.abs(oy - this.oy) > .8 ? oy - this.oy : 0, move = Math.abs(kx - this.kx) >= 3 || Math.abs(kz - this.kz) >= 3; if (!move && !dy) return;
      if (move) {
        const x0 = kx * BIG - HALF - BIG / 2 + .5, z0 = kz * BIG - HALF - BIG / 2 + .5, x1 = x0 + WIN - 1, z1 = z0 + WIN - 1;
        for (let i = 0; i < this.k.n; i++) if (this.on1[i] && (this.px[i] < x0 || this.pz[i] < z0 || this.px[i] > x1 || this.pz[i] > z1)) { if (this.k.room < 2) return; this.settle(i); }
        // Alt som har masse, skal være med videre, også ruter som fikk sitt første korn akkurat nå.
        for (let q = 0; q < COUNT; q++) if (this.h[q] !== 0 || this.c[q] !== 0 || this.lo[q]) this.used[(q / NF / SUB | 0) * NV + (q % NF / SUB | 0)] = 1;
      }
      const sx = move ? kx - this.kx : 0, sz = move ? kz - this.kz : 0; this.oy += dy; const q = this.k.sh ?? [0, 0, 0]; this.k.sh = [q[0] - sx * BIG, q[1] - dy, q[2] - sz * BIG]; if (!move) return;
      // Å legge ned en rute kan røre naboen, som kanskje også er på vei ut. Derfor gås det over til ingen er igjen.
      for (let again = true; again;) { again = false; for (let c = 0; c < NV; c++) for (let a = 0; a < NV; a++) if (this.used[c * NV + a] && (a - sx < 0 || c - sz < 0 || a - sx >= NV || c - sz >= NV)) { this.bake(a, c); again = true; } }
      const old = {}; for (const k of ['h', 'c', 'lo', 'ore', 'gr']) { old[k] = this[k]; this[k] = new old[k].constructor(COUNT); } old.used = this.used; this.used = new Uint8Array(NV * NV); this.on.fill(0);
      for (let c = 0; c < NV; c++) for (let a = 0; a < NV; a++) { if (!old.used[c * NV + a]) continue; const na = a - sx, nb = c - sz; this.used[nb * NV + na] = 1; for (let j = 0; j < SUB; j++) { const s = (c * SUB + j) * NF + a * SUB, w = (nb * SUB + j) * NF + na * SUB; for (const k of ['h', 'c', 'lo', 'ore', 'gr']) this[k].set(old[k].subarray(s, s + SUB), w); } }
      this.kx = kx; this.kz = kz;
    }
    for (let c = 0; c < NV; c++) for (let a = 0; a < NV; a++) { const x = this.kx + a, z = this.kz + c; if (x >= 0 && z >= 0 && x < N && z < N && this.det.res.has(z * N + x)) this.take(a, c); }
    this.ground(); this.claim();
  }
  ground() { const t = this.t, g = this.g, ox = this.ox, oz = this.oz; for (let j = 0, k = 0; j < NF; j++) for (let i = 0; i < NF; i++, k++) g[k] = t.sample(ox + (i + .5) * CELL, oz + (j + .5) * CELL); for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) { const x = clamp(this.kx + a, 0, N - 1), z = clamp(this.kz + b, 0, N - 1), k = z * N + x, o = (b * NV + a) * 4, l = clamp(t.loose[k] * 8, 0, 1); this.co[o] = Math.max(t.grass[k], this.det.turf[k]); this.co[o + 1] = t.gravel[k] * l; this.co[o + 2] = l > .3 ? t.ore[k] : t.grass[k] > .5 ? 0 : t.oreHere(k); this.co[o + 3] = t.pack[k]; } if (this.uni) this.uni.tC.value.needsUpdate = true; }
  // Rutene som er rørt, og en ring rundt dem, tegnes fint. Resten er spillets vanlige bakke.
  claim() {
    const { h, c, lo, on, det, hit } = this, same = this.shown && this.uB0 === this.kx && this.uB1 === this.kz;
    for (let j = 0, q = 0; j < NF; j++) for (let i = 0; i < NF; i++, q++) hit[q] = lo[q] || h[q] > .004 || c[q] < -.004 || c[q] > .004 || (same && this.ov[(j * 2 + 1) * SN + i * 2 + 1] > .003) ? 1 : 0;
    this.used.fill(0); const bar = this.bar ??= new Uint8Array(NV * NV); bar.fill(0);
    for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) { const x = this.kx + a, z = this.kz + b; if (x < 0 || z < 0 || x >= N || z >= N || !det.turf[z * N + x] || this.t.grass[z * N + x]) continue; for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) if (a + f >= 0 && b + e >= 0 && a + f < NV && b + e < NV) bar[(b + e) * NV + a + f] = 1; }
    for (let j = 0, q = 0; j < NF; j++) for (let i = 0; i < NF; i++, q++) {
      if (!hit[q] && bar[(j / SUB | 0) * NV + (i / SUB | 0)]) hit[q] = 1; let v = hit[q]; for (let dj = -1; !v && dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, z = j + dj; if (x >= 0 && z >= 0 && x < NF && z < NF && hit[z * NF + x]) { v = 1; break; } }
      on[q] = v; det.setMask(this.kx * SUB + i, this.kz * SUB + j, hit[q] ? 255 : v ? 100 : 0); if (v || h[q] > 1e-7 || c[q] !== 0) this.used[(j / SUB | 0) * NV + (i / SUB | 0)] = 1;
    }
    for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) { const x = this.kx + a, z = this.kz + b; if (x < 0 || z < 0 || x >= N || z >= N) continue; const k = z * N + x; if (this.t.grass[k] > 0) { let n = 0; for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) if (lo[(b * SUB + j) * NF + a * SUB + i] || (same && this.ov[((b * SUB + j) * 2 + 1) * SN + (a * SUB + i) * 2 + 1] > .02)) n++; if (n >= 30) { if (this.t.grass[k] > .5) det.turf[k] = 1; this.t.grass[k] = 0; this.t.touch(k); } }
      if (det.res.has(k)) this.take(a, b); if (this.used[b * NV + a]) { if (det.active[k] !== 2) det.mark(k, 2); } else if (det.active[k] === 2) det.mark(k, 0); }
  }
  /* Bakke til korn og tilbake */
  spawn(x, y, z, r, ore, gr, q) {
    const i = this.free.pop(); if (i === undefined) return false; const s = [Math.random() - .5, Math.random() - .5, Math.random() - .5, Math.random() - .5], l = Math.hypot(...s); q ??= s.map(v => v / l);
    this.on1[i] = 1; this.rr[i] = r; this.of[i] = ore; this.gf[i] = gr; this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.rest[i] = 0; this.qq.set(q, i * 4); this.born[i] = this.k.frame + 1; this.vis[i] = 0; this.alive++; if (i >= this.k.n) this.k.n = i + 1;
    this.k.op(i, x - this.ox, y - this.oy, z - this.oz, r, q); return true;
  }
  // Tar dh meter løs masse fra ruta og gjør den om til korn mellom y0 og y1. Det som blir til overs, spares til neste korn, så volumet alltid stemmer.
  loosen(i, dh, y0, y1, ore, gr, b) {
    const D = this.debt, v = dh * FA; D.v += v; D.ore += v * ore; D.gr += v * gr; const x = this.ox + (i % NF + .5) * CELL, z = this.oz + ((i / NF | 0) + .5) * CELL, m = this.k.size;
    // Nye korn starter foran stålet, aldri inni det.
    const clear = (X, Z, r) => { const f = Math.max(0, r + .03 - (X - b.x) * b.nx - (Z - b.z) * b.nz); return [X + b.nx * f, Z + b.nz * f]; };
    const c = this.det.clods.get(this.t.index(x, z)); let own = null; if (c) for (let a = c.length - 1; a >= 0; a--) if (Math.abs(c[a].x - x) <= CELL / 2 && Math.abs(c[a].z - z) <= CELL / 2) { (own ??= []).push(c[a]); c.splice(a, 1); this.stillOld = true; }
    for (let n = 0; n < 60 && this.k.room > 8; n++) {
      const o = own?.pop(), a = Math.random(), r = o ? o.r : (.031 + .024 * a * a) * m, w = KV * r * r * r; if (D.v < w) break; const fo = D.ore / D.v, fg = D.gr / D.v;
      const [X, Z] = o ? clear(o.x, o.z, r) : clear(x + (Math.random() - .5) * CELL, z + (Math.random() - .5) * CELL, r);
      if (!(o ? this.spawn(X, Math.max(o.y, y0 + r), Z, r, fo, fg, o.q) : this.spawn(X, y0 + r + Math.random() * Math.max(.005, y1 - y0 - r), Z, r, fo, fg))) break;
      D.v -= w; D.ore -= w * fo; D.gr -= w * fg;
    }
  }
  // Legger v m³ ned i bakken på punktet, fordelt like mykt som flata tegnes, så ingenting hopper når korn blir bakke.
  lay(x, z, v, ore, gr, to = this) {
    const u = (x - this.ox) / CELL, w = (z - this.oz) / CELL, i = Math.floor(u), j = Math.floor(w); if (i < 1 || j < 1 || i >= NF - 1 || j >= NF - 1) { if (to === this) this.toTerrain(x, z, v, ore, gr); return; }
    const a = u - i, b = w - j, A = [.5 * (1 - a) ** 2, .75 - (a - .5) ** 2, .5 * a * a], B = [.5 * (1 - b) ** 2, .75 - (b - .5) ** 2, .5 * b * b];
    for (let e = 0; e < 9; e++) { const q = (j + (e / 3 | 0) - 1) * NF + i + e % 3 - 1, s = A[e % 3] * B[e / 3 | 0], d = v * s / FA, sum = to.h[q] + d; if (sum <= 0) continue; to.ore[q] = (to.ore[q] * to.h[q] + ore * d) / sum; to.gr[q] = (to.gr[q] * to.h[q] + gr * d) / sum; to.h[q] = sum; if (sum > .012) to.lo[q] = 255; }      // en enslig klump maler ikke hele ruta brun
  }
  settle(i, clod = true) {
    const x = this.px[i], y = this.py[i], z = this.pz[i], r = this.rr[i]; this.lay(x, z, KV * r * r * r, this.of[i], this.gf[i]); if (clod && this.vis[i]) { this.det.addClod(this.t.index(x, z), { x, y, z, r, q: Array.from(this.qq.subarray(i * 4, i * 4 + 4)), s: this.sd[i], o: this.kind(i) }); this.stillOld = true; }
    this.on1[i] = 0; this.alive--; this.freed.push(i); this.k.op(i, 0, -9, 0, 0, null);
  }
  kind(i) { const s = (this.sd[i] * 97.3) % 1; return s < this.of[i] ? 1 : s < this.of[i] + this.gf[i] ? 2 : 0; }
  // Resultatet fra skjermkortet, noen få bilder gammelt. Bakken, flata og klumpene hører til samme bilde, så ingenting vises dobbelt eller mangler.
  arrive(m) {
    const T = m.tag; if (T.gen !== this.gen || OWNER !== this) return; const t0 = performance.now(), { on1, px, py, pz, rr, qq, rest, born, vis, sd } = this, P = m.pos, R = m.rot, V = m.vel;
    this.B.set(T.B); this.pools.push(T.B); this.ov.set(m.surf); this.uni.tB.value.needsUpdate = this.uni.tS.value.needsUpdate = true; this.uni.uB.value.set(T.ox, T.oz); this.mesh.visible = true; this.shown = true; this.uB0 = T.kx; this.uB1 = T.kz;
    if (this.later) { for (const k of this.later) this.det.touchTile(k); this.later = null; this.det.urgent = true; } if (this.det.urgent) this.det.update();
    const A = this.at, iP = A.iP.array, iR = A.iR.array, iC = A.iC.array, B = this.B, ov = this.ov; let n = 0, os = 0, gs = 0, vs = 0;
    for (let i = 0; i < m.n; i++) {
      if (!on1[i] || born[i] > m.frame) continue; const o = i * 4, lx = P[o], ly = P[o + 1], lz = P[o + 2]; if (!(lx > 0 && lx < WIN + 1)) continue;
      const x = px[i] = lx + T.ox, y = py[i] = ly + T.oy, z = pz[i] = lz + T.oz; rest[i] = V[o + 3]; qq[o] = R[o]; qq[o + 1] = R[o + 1]; qq[o + 2] = R[o + 2]; qq[o + 3] = R[o + 3];
      const u = clamp(lx / CELL - .5, 0, NF - 1.001), w = clamp(lz / CELL - .5, 0, NF - 1.001), a = u | 0, b = w | 0, fu = u - a, fw = w - b, k = (b * NF + a) * 4, top = (B[k] * (1 - fu) + B[k + 4] * fu) * (1 - fw) + (B[k + NF * 4] * (1 - fu) + B[k + NF * 4 + 4] * fu) * fw + ov[clamp(lz * SN / WIN | 0, 0, SN - 1) * SN + clamp(lx * SN / WIN | 0, 0, SN - 1)];
      if (!(vis[i] = y + rr[i] * 1.02 >= top - (vis[i] ? .02 : 0) ? 1 : 0)) continue;
      iP[n * 4] = x; iP[n * 4 + 1] = y; iP[n * 4 + 2] = z; iP[n * 4 + 3] = rr[i]; iR[n * 4] = R[o]; iR[n * 4 + 1] = R[o + 1]; iR[n * 4 + 2] = R[o + 2]; iR[n * 4 + 3] = R[o + 3]; iC[n * 2] = sd[i]; iC[n * 2 + 1] = this.kind(i); os += this.of[i]; gs += this.gf[i]; vs++; n++;
    }
    this.uni.uLive.value.set(vs ? os / vs : 0, vs ? gs / vs : 0); this.seen = n;
    // Klumpene som ligger i bakken inne i vinduet.
    for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) { const k = (T.kz + b) * N + T.kx + a; if (this.det.active[k] !== 2) continue; const c = this.det.clods.get(k); if (c) for (const q of c) if (n < this.k.max) put(A, n++, q); }
    this.stones.geometry.instanceCount = n; for (const k in A) { const x = A[k]; x.clearUpdateRanges(); x.addUpdateRange(0, n * x.itemSize); x.needsUpdate = true; }
    this.fresh = true; this.seenF = (this.seenF ?? 0) + 1; this.lag = K0(m.tag.t); this.ms += (performance.now() - t0 - this.ms) * .05;
  }
  /* Ett bilde. b er skjæret, slik machines.js beskriver det. */
  step(dt, b) {
    this.cutNow = this.deep = 0; if (OWNER !== this) { if (!b.cut) { this.front = 0; return; } this.own(b.hw > 2.6 ? 1.4 : 1); }
    const K = this.k, lift = this.last ? b.y - this.last.wy : 0, still = this.last && Math.hypot(b.x - this.last.wx, b.z - this.last.wz) + Math.abs(lift) < .002; this.idle = still ? this.idle + dt : 0;
    if ((!this.alive || !this.stir) && !b.cut && this.idle > .5 && !this.fresh && !K.ops.length) return;      // alt ligger stille: ingenting å regne på
    if (K.late >= 4) { this.owedT = Math.min(.05, (this.owedT ?? 0) + dt); return; } dt = Math.min(.05, dt + (this.owedT ?? 0)); this.owedT = 0;
    this.recentre(b); if (this.tick++ % 4 === 0) this.ground(); this.det.focus = { x: b.x, z: b.z };
    const { h, c, g, lo, t } = this;      // hentes etter at vinduet er flyttet, for da er kartene byttet ut
    const ox = this.ox, oz = this.oz, D = (x, z) => (x - b.x) * b.nx + (z - b.z) * b.nz, L = (x, z) => (x - b.x) * b.rx + (z - b.z) * b.rz, full = Math.max(0, 1 - this.front / (b.cap * 2.5));
    // Korn blir liggende som korn, helt stille, så lenge de er i vinduet. De blir bakke først når maskinen har dratt fra dem, eller hvis det blir for mange.
    if (this.fresh) {
      this.fresh = false; let front = 0, tot = 0; const tight = this.alive > K.max * .8; let stir = 0;
      for (let i = 0; i < K.n; i++) {
        if (!this.on1[i]) continue; const x = this.px[i], z = this.pz[i], d = D(x, z), l = Math.abs(L(x, z)), v = KV * this.rr[i] ** 3; tot += v; if (d > -b.R - .1 && d < 2.2 && l <= b.hw + .4) front += v;
        if (this.rest[i] < 1000) stir++; else if (tight && K.room > 40 && Math.hypot(x - b.x, z - b.z) > 4.2 + b.hw) this.settle(i);
      }
      this.front = front; this.total = tot; this.stir = stir;
    }
    // Bakke som skjæret når: løs jord foran blir til korn før stålet kommer, og fast grunn skjæres så fort kraften rekker.
    if (b.cut) {
      const reach = Math.hypot(b.hw + 1.1, 2.4) / CELL, ci = (b.x - ox) / CELL, cj = (b.z - oz) / CELL, i0 = Math.max(1, Math.floor(ci - reach)), i1 = Math.min(NF - 2, Math.ceil(ci + reach)), j0 = Math.max(1, Math.floor(cj - reach)), j1 = Math.min(NF - 2, Math.ceil(cj + reach));
      for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
        const i = j * NF + ii, x = ox + (ii + .5) * CELL, z = oz + (j + .5) * CELL, d = D(x, z), l = L(x, z), al = Math.abs(l); if (d < -.35 || d > 1.2 || al > b.hw + .4 || K.room < 70) continue;
        const edge = b.y + l * b.left, k = t.index(x, z), base = g[i] + c[i], top = base + h[i], over = top - edge + .02;
        if (h[i] > .012 && over > 0 && this.free.length > 200) { const m = Math.min(h[i], over); h[i] -= m; if (h[i] < 1e-5) h[i] = 0; lo[i] = h[i] > .01 ? 255 : 60; this.loosen(i, m, top - m, top, this.ore[i], this.gr[i], b); }
        const ff = g[i] + c[i] - edge; if (ff < .002 || t.locked(k) || this.free.length < 200) continue; const soft = t.loose[k] > .03, slack = soft ? Math.max(0, t.loose[k] + Math.min(0, c[i])) : 0; let m = 0;
        if (slack > .02 && d < .9 && al < b.hw + .3) m = Math.min(ff, slack); else if (d < .08 && al <= b.hw) { m = Math.min(ff, dt * (soft ? 3 : t.soil[k] <= t.rock[k] ? .15 : .9) * (soft ? 1 : full)); this.deep = Math.max(this.deep, ff - m); }
        if (m > 1e-5) { c[i] -= m; lo[i] = 60; this.cutNow += m * FA; this.loosen(i, m, g[i] + c[i], g[i] + c[i] + m, soft ? t.ore[k] : t.oreHere(k), soft ? t.gravel[k] : 0, b); }
      }
    }
    // Stålet, målt i vinduet. Forrige stilling flyttes med når vinduet har flyttet seg.
    const now = { wx: b.x, wy: b.y, wz: b.z, x: b.x - ox, y: b.y - this.oy, z: b.z - oz, fx: b.nx, fz: b.nz, hw: b.hw, top: b.top, R: b.R, roll: b.left, moving: !still }, was = this.last && Math.hypot(this.last.wx - b.x, this.last.wz - b.z) < 1 ? { ...this.last, x: this.last.wx - ox, y: this.last.wy - this.oy, z: this.last.wz - oz } : now; this.last = now;
    const Bf = this.pools.pop() ?? new Float32Array(COUNT * 4), G = this.G ??= new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) { const y = g[i] + c[i] + h[i]; G[i] = y - this.oy; Bf[i * 4] = y; Bf[i * 4 + 1] = look(lo[i]); Bf[i * 4 + 2] = this.ore[i]; Bf[i * 4 + 3] = this.gr[i]; }
    let sent = false; const free = K.stage.some(s => !s.busy); K.step(Math.max(.004, Math.min(dt, .05)), was, now, G, { ox, oy: this.oy, oz, kx: this.kx, kz: this.kz, B: Bf, gen: this.gen, t: performance.now() }, m => this.arrive(m)); if (!free) this.pools.push(Bf);
    if (this.freed.length) { this.free.push(...this.freed); this.freed.length = 0; } while (K.n && !this.on1[K.n - 1]) K.n--;
    if (this.tick % 5 === 0) this.claim();
  }
  draw() {}
  // Kartet er byttet ut: glem alt uten å legge noe tilbake.
  reset() { if (OWNER === this) { OWNER = null; this.on1.fill(0); this.alive = 0; this.k.ops.length = 0; this.k.n = 0; } this.debt = { v: 0, ore: 0, gr: 0 }; this.gen = (this.gen ?? 0) + 1; this.ready = false; for (const k of ['h', 'c', 'lo', 'used', 'on']) this[k].fill(0); this.front = this.total = 0; this.last = null; this.kx = this.kz = -1e9; if (this.mesh) { this.mesh.visible = false; this.stones.geometry.instanceCount = 0; } }
  // Lagring midt i arbeidet: kornene regnes med i bakken mens lagringen skrives, og så er alt som før.
  snap() {
    if (OWNER !== this || !this.ready) return () => {}; const s = { h: this.h, ore: this.ore, gr: this.gr, lo: this.lo, used: this.used }; for (const k in s) this[k] = s[k].slice();
    for (let i = 0; i < this.k.n; i++) if (this.on1[i]) this.lay(clamp(this.px[i], this.ox + .1, this.ox + WIN - .1), clamp(this.pz[i], this.oz + .1, this.oz + WIN - .1), KV * this.rr[i] ** 3, this.of[i], this.gf[i], this); this.owed(this);
    for (let q = 0; q < COUNT; q++) if (this.h[q] > 0) this.used[(q / NF / SUB | 0) * NV + (q % NF / SUB | 0)] = 1; return () => Object.assign(this, s);
  }
  owed() { const D = this.debt; if (D.v > 1e-9 && this.last) this.lay(clamp(this.last.wx, this.ox + 1, this.ox + WIN - 1), clamp(this.last.wz, this.oz + 1, this.oz + WIN - 1), D.v, D.ore / D.v, D.gr / D.v); }
  commitAll() {
    if (!this.ready) return; if (OWNER === this) { for (let i = 0; i < this.k.n; i++) if (this.on1[i]) this.settle(i); this.owed(); this.debt = { v: 0, ore: 0, gr: 0 }; this.k.ops.length = 0; this.k.n = 0; OWNER = null; }
    for (let q = 0; q < COUNT; q++) if (this.h[q] !== 0 || this.lo[q] || this.c[q] !== 0) { this.used[(q / NF / SUB | 0) * NV + (q % NF / SUB | 0)] = 1; const i = q % NF, j = q / NF | 0; this.det.setMask(this.kx * SUB + i, this.kz * SUB + j, 255); }
    for (let again = true; again;) { again = false; for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) if (this.used[b * NV + a]) { this.bake(a, b); again = true; } }
    this.ready = false; this.front = this.total = 0; if (this.mesh) { this.mesh.visible = false; this.stones.geometry.instanceCount = 0; } this.gen = (this.gen ?? 0) + 1; this.h.fill(0); this.c.fill(0); this.lo.fill(0); this.det.urgent = true;
  }
}
export const Detail = dev ? NyDetail : gammel.Detail, BladeField = dev ? KornField : gammel.BladeField, stats = () => OWNER && { korn: OWNER.alive, synlige: OWNER.seen, ms: OWNER.ms, feil: OWNER.k.err, felt: OWNER };
