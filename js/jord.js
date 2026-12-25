// Jorda foran skjæret, som et kart i stedet for som korn. Hver rute på 12,5 cm vet hvor mye fast grunn og hvor mye løs jord den har.
// Tre regler, i denne rekkefølgen, hvert steg:
//   1. Skjæret er en vegg. All jord der stålet står, flyttes foran det (eller bak, når maskinen rygger). Regelen har ingen unntak og ingen grense.
//   2. Løs jord raser til den ligger naturlig. Den kan aldri rase gjennom skjæret, bare over kanten eller rundt enden.
//   3. Klumpene er bare utseende. De flyter med massen og ligger alltid på flata.
// Alt skjer med en gang, på prosessoren. Det er ingenting å vente på.
import * as THREE from 'three';
import { N, CELL as BIG, HALF } from './world.js';
import * as gammel from './felt.js';
import { FINE, SINK, SOIL, SOIL_GLSL, fineMaterial, winDepth } from './landscape.js';
const WIN = 18, SN = 288;

const SUB = 6, CELL = BIG / SUB, FA = CELL * CELL, NV = 24, NF = NV * SUB, COUNT = NF * NF, TILE = 8, NG = N * SUB, KV = 7, CLODS = 70;   // KV: volumet et korn med radius 1 står for, medregnet luft. Målt i hauger, slik at kornene når akkurat opp til flata
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };

/* ---------- Klumpene ---------- */
// Et korn i overflata tegnes som en kantet jordklump. Klumpene er så store at de ligger tett i tett. Hver får egne mål, så ingen er like.
function clodGeo() {
  // Det ytterste skallet rundt elleve punkter: flate sider og skarpe kanter, som en brukket klump.
  const N0 = 11, P = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), out = [], nor = []; for (let i = 0; i < N0; i++) { const y = 1 - 2 * (i + .5) / N0, r = Math.sqrt(1 - y * y), t = i * 2.4; P.push(new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r).multiplyScalar(.82 + .36 * hash(i, 3))); }
  for (let i = 0; i < N0; i++) for (let j = 0; j < N0; j++) for (let k = 0; k < N0; k++) { if (i === j || j === k || i === k || i > j || i > k) continue; n.crossVectors(a.subVectors(P[j], P[i]), b.subVectors(P[k], P[i])).normalize(); const d = n.dot(P[i]); if (d <= 0 || P.some((p, q) => q !== i && q !== j && q !== k && n.dot(p) > d + 1e-5)) continue; for (const p of [P[i], P[j], P[k]]) { out.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); } }
  return { position: new THREE.Float32BufferAttribute(out, 3), normal: new THREE.Float32BufferAttribute(nor, 3) };
}
const NEAR = clodGeo(), FAR = NEAR; let CMAT = null, CDEP = null;
function clodMesh(attrs, shape) {
  if (!CMAT) {
    const vert = s => { Object.assign(s.uniforms, SOIL); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iP;attribute vec4 iR;attribute vec2 iC;varying vec2 vC;varying vec3 vWp;varying float vO;vec3 szf(){return vec3(1.35+.75*fract(iC.x*13.7),.75+.45*fract(iC.x*31.3),1.1+.6*fract(iC.x*57.1));}vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(qr(iR,normal/szf()));').replace('#include <begin_vertex>', 'vC=iC;vec3 off=qr(iR,position*szf()*iP.w);vO=off.y/iP.w;vec3 transformed=off+iP.xyz;vWp=transformed;'); };
    CMAT = new THREE.MeshStandardMaterial({ roughness: .97 }); CMAT.onBeforeCompile = s => { vert(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vC;varying vec3 vWp;varying float vO;' + SOIL_GLSL).replace('#include <color_fragment>', 'diffuseColor.rgb=soilC(vWp,.15*vC.x,step(.5,vC.y)*step(vC.y,1.5),step(1.5,vC.y))*(.72+.42*grit(vWp))*(.9+.2*fract(vC.x*7.3))*mix(.45,1.1,smoothstep(-.7,.45,vO));'); };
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
    this.clods = new Map(); this.turf = new Uint8Array(N * N); this.urgent = false; this.focus = null; this.now = new Set(); this.must = false; }
  mark(k, v) { if (v && !this.active[k]) (this.news ??= new Set()).add(k); super.mark(k, v); }
  clear() { const mine = [...this.fields].filter(f => f.reset); for (const f of mine) this.fields.delete(f); super.clear(); this.clods?.clear(); this.turf?.fill(0); for (const f of mine) { f.reset(); this.fields.add(f); } }
  addClod(k, o) { let a = this.clods.get(k); if (!a) this.clods.set(k, a = []); if (a.length < CLODS) a.push(o); else { const i = Math.random() * CLODS | 0; if (a[i].r < o.r) a[i] = o; } }
  save() {
    const undo = []; for (const f of this.fields) if (f.snap) undo.push(f.snap());
    const o = super.save();
    const c = []; for (const [k, a] of this.clods) for (const q of a) c.push(k, q.x, q.y, q.z, q.r, ...q.q, q.s, q.o); o.clods = Float32Array.from(c); for (const u of undo) u(); o.turf = this.turf.slice(); return o;
  }
  load(o) {
    super.load(o && { ...o, fields: [] }); if (o?.turf?.length === this.turf.length) this.turf.set(o.turf);
    for (const s of o?.fields ?? []) {
      const f = new FlytField(this.t, this.scene, this); f.kx = s.kx; f.kz = s.kz; f.ready = true;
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
        const w = Math.max(0, 1 - Math.abs(a + (i + .5) / SUB - .5)) * Math.max(0, 1 - Math.abs(b + (j + .5) / SUB - .5)); if (w <= 0) continue;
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
    // Fliser som nettopp ble synlige, må bygges nå. Resten har samme høyde som før og kan tas én om gangen.
    if (this.urgent) { this.urgent = false; for (const key of this.must ? this.now : [...this.dirty]) { this.dirty.delete(key); this.build(key); } this.now.clear(); this.must = false; } else for (const key of this.dirty) { this.dirty.delete(key); this.build(key); break; }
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
      P[k * 3] = x; if (!hn) { P[k * 3 + 1] = t.sample(x, z) + .015; P[k * 3 + 2] = z; S[k * 4] = Fi[k * 4] = 0; continue; }
      P[k * 3 + 1] = t.sample(x, z) + h / hn + .015 - SINK * clamp(l / 4 - 1, 0, 1); P[k * 3 + 2] = z;
      const u = clamp((x + HALF) / BIG, 0, N - 1.001), v = clamp((z + HALF) / BIG, 0, N - 1.001), a = u | 0, b = v | 0, fu = u - a, fv = v - b, q = b * N + a, m = T => (T[q] * (1 - fu) + T[q + 1] * fu) * (1 - fv) + (T[q + N] * (1 - fu) + T[q + N + 1] * fu) * fv, ls = clamp(m(t.loose) * 8, 0, 1), or = m(t.ore), gr = m(t.gravel);
      S[k * 4] = Math.max(m(t.grass), m(this.turf)); S[k * 4 + 1] = gr * ls; S[k * 4 + 2] = ls > .3 ? or : 0; S[k * 4 + 3] = m(t.pack); Fi[k * 4] = l / 4; Fi[k * 4 + 1] = ls > .3 ? or : 0; Fi[k * 4 + 2] = ls > .3 ? gr : 0;
    }
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const kx = tx * TILE + (i / SUB | 0), kz = tz * TILE + (j / SUB | 0); if (kx >= N || kz >= N || this.active[kz * N + kx] !== 1 || !this.mask[(gz0 + j) * NG + gx0 + i]) continue;
      const a = j * row + i; idx[ti++] = a; idx[ti++] = a + row; idx[ti++] = a + 1; idx[ti++] = a + 1; idx[ti++] = a + row; idx[ti++] = a + row + 1;
    }
    const Q = A.normal.array; for (let j = 0; j <= W; j++) for (let i = 0; i <= W; i++) { const k = j * row + i, dx = (i > 0 ? 1 : 0) + (i < W ? 1 : 0), dz = (j > 0 ? 1 : 0) + (j < W ? 1 : 0), nx = (P[(k - (i > 0)) * 3 + 1] - P[(k + (i < W)) * 3 + 1]) / dx, nz = (P[(k - (j > 0) * row) * 3 + 1] - P[(k + (j < W) * row) * 3 + 1]) / dz, l = Math.hypot(nx, CELL, nz); Q[k * 3] = nx / l; Q[k * 3 + 1] = CELL / l; Q[k * 3 + 2] = nz / l; }
    // Skjørt langs kanter der naboen tegnes av noe annet enn denne flisa.
    let e = row * row; const last = A.position.count, solid = (i, j) => i >= 0 && j >= 0 && i < W && j < W && this.active[(tz * TILE + (j / SUB | 0)) * N + tx * TILE + (i / SUB | 0)] === 1 && this.mask[(gz0 + j) * NG + gx0 + i], side = (p, q) => { if (e + 2 > last || ti + 6 > idx.length) return; for (const s of [p, q]) { for (const n in A) { const a = A[n], z = a.itemSize; for (let c = 0; c < z; c++) a.array[e * z + c] = a.array[s * z + c]; } P[e * 3 + 1] -= 1.2; e++; } idx[ti++] = p; idx[ti++] = e - 2; idx[ti++] = q; idx[ti++] = q; idx[ti++] = e - 2; idx[ti++] = e - 1; };
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { if (!solid(i, j)) continue; const a = j * row + i; if ((i % SUB === 0) && !solid(i - 1, j)) side(a, a + row); if (i % SUB === SUB - 1 && !solid(i + 1, j)) side(a + row + 1, a + 1); if (j % SUB === 0 && !solid(i, j - 1)) side(a + 1, a); if (j % SUB === SUB - 1 && !solid(i, j + 1)) side(a + row, a + row + 1); }
    for (const n in A) A[n].needsUpdate = true; o.geometry.index.needsUpdate = true; o.geometry.setDrawRange(0, ti);
    // Klumpene som ble liggende, står akkurat der kornene stoppet.
    const list = [], seat = c => { const s = t.sample(c.x, c.z) + this.off(c.x, c.z) + c.r * .8; if (c.y > s) c.y = s; return c; };      // ingen klump henger i lufta
    for (let b = 0; b < TILE; b++) for (let a = 0; a < TILE; a++) { const k = (tz * TILE + b) * N + tx * TILE + a; if (this.active[k] === 1) { const c = this.clods.get(k); if (c) for (const q of c) list.push(seat(q)); } }
    const U = o.userData; if (list.length > U.cap) { U.near.clear(); U.far.clear(); U.cap = Math.ceil(list.length * 1.3) + 32; U.at = inst(U.cap); U.near.add(clodMesh(U.at, NEAR)); const f = clodMesh(U.at, FAR); f.castShadow = false; U.far.add(f); }
    if (U.at) { list.forEach((c, i) => put(U.at, i, c)); for (const n in U.at) U.at[n].needsUpdate = true; for (const g of [U.near, U.far]) g.children[0].geometry.instanceCount = list.length; }
  }
}
// Høyden på den løse jorda slik den tegnes, samme regning som hAt i landscape.js.
const sunk = (lo, l) => { const e = clamp((l - .02) / .1, 0, 1); return l - SINK * Math.max(clamp(lo - 1, 0, 1), e * e * (3 - 2 * e)); };
const put = (A, i, c) => { A.iP.array.set([c.x, c.y, c.z, c.r], i * 4); A.iR.array.set(c.q, i * 4); A.iC.array[i * 2] = c.s; A.iC.array[i * 2 + 1] = c.o; };

/* ---------- Der maskinen jobber ---------- */
// Jordas egenskaper. Jord er ikke grus: den henger sammen, og den blir stående der den er lagt.
// TAN_MOVE: så bratt ligger jord som skyves eller raser akkurat nå (42 grader).
// TAN_REST og COH: jord i ro står mye brattere (63 grader), og en kant på opptil 20 cm står loddrett. Derfor holder grøftekanter og voller formen.
// HOT: jorda er i bevegelse bare i det bildet den blir dyttet eller får jord på seg. Så snart det stopper, er den i ro.
// Jord i bevegelse renner lett den veien den går, og står som jord i ro i de andre retningene.
// GAP: så høyt må skjæret være løftet før jord går under det. RIDE: så mye kan stålet løfte jorda i buen i ett delsteg; mer enn det, og jorda skyves fram.
let OWNER = null; const TAN_MOVE = .9, TAN_REST = 2, COH = .2, GAP = .08, EPS = .008, HOT = .012, RIDE = .25, THICK = .25, NB = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => ({ o: b * NF + a, x: a * CELL, z: b * CELL, d: CELL * Math.hypot(a, b) })), NO = Int32Array.from(NB, v => v.o), NDD = Float64Array.from(NB, v => v.d), OV = new Float64Array(8), GO = new Float64Array(8), MAXC = 9000, BN = 36, BC = WIN / BN;
class FlytField {
  constructor(t, scene, det) {
    const f = n => new Float32Array(n);
    Object.assign(this, { nf: NF, t, scene, det, h: f(COUNT), c: f(COUNT), ore: f(COUNT), gr: f(COUNT), g: f(COUNT), lo: new Uint8Array(COUNT), used: new Uint8Array(NV * NV), on: new Uint8Array(COUNT), hit: new Uint8Array(COUNT), kx: -1e9, kz: -1e9, ready: false, tick: 0, front: 0, deep: 0, cutNow: 0, idle: 0, ms: 0, alive: 0, shown: false });
    det.fields.add(this);
  }
  get ox() { return this.kx * BIG - HALF - BIG / 2; } get oz() { return this.kz * BIG - HALF - BIG / 2; }
  get volume() { let s = 0; for (let i = 0; i < COUNT; i++) s += this.h[i] + this.c[i]; return s * FA; }
  cell(x, z) { const i = Math.floor((x - this.ox) / CELL), j = Math.floor((z - this.oz) / CELL); return i < 0 || j < 0 || i >= NF || j >= NF ? -1 : j * NF + i; }
  dispose() { if (OWNER === this) this.commitAll(); this.scene.remove(this.mesh, this.stones); this.mesh?.geometry.dispose(); this.det.fields.delete(this); }
  own(b) {
    if (OWNER === this) return; OWNER?.commitAll(); OWNER = this; this.r0 = b.hw > 2.6 ? .105 : b.hw > 1.8 ? .082 : .064;
    if (!this.mesh) {
      const tx = (n, d, f, T) => { const x = new THREE.DataTexture(d, n, n, f, T); x.magFilter = x.minFilter = THREE.LinearFilter; return x; }, f = n => new Float32Array(n);
      Object.assign(this, { B: f(COUNT * 4), ov: f(SN * SN), co: f(NV * NV * 4), qx: f(COUNT), qz: f(COUNT), ux: f(COUNT), uz: f(COUNT), wall: new Int32Array(COUNT), wallY: f(COUNT), ceil: f(COUNT), belt: new Uint8Array(COUNT), lift: f(COUNT), lifted: [], warm: f(COUNT), spec: new Int32Array(COUNT), specId: 0, edgeY: f(COUNT), hot: f(COUNT), cx: f(MAXC), cy: f(MAXC), cz: f(MAXC), cr: f(MAXC), cs: f(MAXC), cg: f(MAXC), cd: f(MAXC), ck: new Uint8Array(MAXC), cq: f(MAXC * 4), nc: 0, bin: new Uint16Array(BN * BN), stamp: 0, act: new Int32Array(COUNT), inA: new Uint8Array(COUNT), na: 0 });
      this.uni = { tB: { value: tx(NF, this.B, THREE.RGBAFormat, THREE.FloatType) }, tS: { value: tx(SN, this.ov, THREE.RedFormat, THREE.FloatType) }, tC: { value: tx(NV, this.co, THREE.RGBAFormat, THREE.FloatType) }, uB: { value: new THREE.Vector2() }, uLive: { value: new THREE.Vector2() } }; this.uni.tS.value.needsUpdate = true;
      const g = new THREE.PlaneGeometry(WIN + 2 * WIN / SN, WIN + 2 * WIN / SN, SN + 2, SN + 2).rotateX(-Math.PI / 2).translate(WIN / 2, 0, WIN / 2); g.deleteAttribute('uv'); this.mesh = new THREE.Mesh(g, fineMaterial(this.uni)); this.mesh.customDepthMaterial = winDepth(this.uni); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false;
      this.at = inst(MAXC); this.stones = clodMesh(this.at, NEAR); this.scene.add(this.mesh, this.stones);
    }
    this.nc = 0; this.shown = false; this.last = null; this.ux.fill(0); this.uz.fill(0); this.hot.fill(0); this.relist();
  }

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
    det.active[k] = -1 & 255; det.mark(k, keep ? 1 : 0); det.touchTile(k); for (const dx of [-1, 1]) for (const dz of [-1, 1]) det.now.add(Math.floor((kz + dz) / TILE) * 1000 + Math.floor((kx + dx) / TILE)); det.must = true; det.urgent = true;
  }

  take(a, b) {
    const k = (this.kz + b) * N + this.kx + a, det = this.det, r = det.res.get(k); if (!r) return; const l8 = det.lo.get(k), t = this.t, loose = t.loose[k] > .03;
    for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const q = (b * SUB + j) * NF + a * SUB + i, p = j * SUB + i; if (l8 && l8[p] > 100 && r[p] > 0) this.h[q] += r[p]; else this.c[q] += r[p]; if (l8 && l8[p] > this.lo[q]) this.lo[q] = l8[p]; if (!(this.h[q] > 0)) { this.ore[q] = loose ? t.ore[k] : 0; this.gr[q] = loose ? t.gravel[k] : 0; } }
    det.res.delete(k); det.lo.delete(k); this.used[b * NV + a] = 1; { const C = det.clods.get(k); if (C && this.cx) { for (const q of C) this.add(q.x, q.y, q.z, q.r, q.q, q.s, q.o); det.clods.delete(k); } } det.active[k] = 2; (this.later ??= []).push(k);     // flisa bygges om først når vinduet faktisk viser ruta
  }

  // Rutene der jorda rører på seg står i en liste, så bare de regnes.
  heat(q, v) { this.hot[q] = v; if (v > 0) this.warm[q] = .3; if (!this.inA[q]) { this.inA[q] = 1; this.act[this.na++] = q; } }
  // Ruta skal ses på i raset, uten at jorda i den regnes som rørt.
  wake(q) { if (!this.inA[q]) { this.inA[q] = 1; this.act[this.na++] = q; } }
  // Blir en rute lavere, kan naboene rase ned i den. Derfor vekkes de også.
  stir(q) { this.wake(q); for (let v = 0; v < 8; v++) { const p = q + NO[v]; if (p >= 0 && p < COUNT && this.h[p] > .004) this.wake(p); } }
  relist() { this.inA.fill(0); this.na = 0; for (let q = 0; q < COUNT; q++) if (this.hot[q] > 0 || this.warm[q] > 0 || this.ux[q] !== 0 || this.uz[q] !== 0) this.wake(q); }
  /* Klumpene */
  add(x, y, z, r, q, sd, kind, grow = 1) { if (this.nc >= MAXC) return; const i = this.nc++; this.cx[i] = x; this.cy[i] = y; this.cz[i] = z; this.cr[i] = r; this.cs[i] = sd; this.cg[i] = grow; this.cd[i] = 1; this.ck[i] = kind; this.cq.set(q, i * 4); }
  drop(i) { const j = --this.nc; if (i === j) return; for (const a of [this.cx, this.cy, this.cz, this.cr, this.cs, this.cg, this.cd, this.ck]) a[i] = a[j]; for (let e = 0; e < 4; e++) this.cq[i * 4 + e] = this.cq[j * 4 + e]; }
  clod(i) { return { x: this.cx[i], y: this.cy[i], z: this.cz[i], r: this.cr[i], q: Array.from(this.cq.subarray(i * 4, i * 4 + 4)), s: this.cs[i], o: this.ck[i] }; }
  // Høyden på flata slik den tegnes.
  top(x, z) { const u = clamp((x - this.ox) / CELL - .5, 0, NF - 1.001), v = clamp((z - this.oz) / CELL - .5, 0, NF - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NF + i, H = q => this.g[q] + this.c[q] + (this.h[q] > .01 ? this.lift[q] : 0) + this.h[q] - (this.lo[q] > 100 ? SINK * (this.lo[q] - 100) / 155 : 0); return (H(k) * (1 - a) + H(k + 1) * a) * (1 - b) + (H(k + NF) * (1 - a) + H(k + NF + 1) * a) * b; }
  recentre(b) {
    const kx = Math.round((b.x + HALF) / BIG) - NV / 2, kz = Math.round((b.z + HALF) / BIG) - NV / 2;
    if (!this.ready) { this.kx = kx; this.kz = kz; this.ready = true; } else {
      if (Math.abs(kx - this.kx) < 2 && Math.abs(kz - this.kz) < 2) return; const sx = kx - this.kx, sz = kz - this.kz;
      const x0 = kx * BIG - HALF - BIG / 2, z0 = kz * BIG - HALF - BIG / 2; for (let i = this.nc - 1; i >= 0; i--) if (!(this.cx[i] >= x0 && this.cz[i] >= z0 && this.cx[i] < x0 + WIN && this.cz[i] < z0 + WIN)) { this.det.addClod(this.t.index(this.cx[i], this.cz[i]), this.clod(i)); this.drop(i); }
      for (let q = 0; q < COUNT; q++) if (this.h[q] !== 0 || this.c[q] !== 0 || this.lo[q]) this.used[(q / NF / SUB | 0) * NV + (q % NF / SUB | 0)] = 1;
      for (let again = true; again;) { again = false; for (let c = 0; c < NV; c++) for (let a = 0; a < NV; a++) if (this.used[c * NV + a] && (a - sx < 0 || c - sz < 0 || a - sx >= NV || c - sz >= NV)) { this.bake(a, c); again = true; } }
      const old = {}, K = ['h', 'c', 'lo', 'ore', 'gr', 'ux', 'uz', 'hot']; this.belt.fill(0); const sp = this.spare ??= {}; for (const k of K) { old[k] = this[k]; const n = sp[k] ?? new old[k].constructor(COUNT); n.fill(0); this[k] = n; sp[k] = old[k]; } old.used = this.used; this.used = new Uint8Array(NV * NV); this.on.fill(0); this.wall.fill(0);
      for (let c = 0; c < NV; c++) for (let a = 0; a < NV; a++) { if (!old.used[c * NV + a]) continue; const na = a - sx, nb = c - sz; this.used[nb * NV + na] = 1; for (let j = 0; j < SUB; j++) { const s = (c * SUB + j) * NF + a * SUB, w = (nb * SUB + j) * NF + na * SUB; for (const k of K) this[k].set(old[k].subarray(s, s + SUB), w); } }
      this.kx = kx; this.kz = kz; this.relist();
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

  /* ---------- Jorda rundt skjæret ----------
     Én regel for jorda: løs jord som står brattere enn den kan, raser til naboruta. Den gjelder likt overalt og i alle retninger.
     Én regel for stålet: der det står stål, kan det ikke være jord. Skjæret er målt på modellen, så stålet i fysikken er det du ser.
     Alt annet følger av de to. Haugen foran skjæret, vollene rundt endene og jorda som går over toppen, er ikke egne regler. */
  // Stålet er buet. Eggen står framme, midten ligger lenger bak, og toppen lener seg fram igjen.
  // edge0: eggen. deep0: det dypeste i buen. front0: hvor langt fram stålet står over en søyle med høyden y. roof0: taket over en rute i buen.
  col(b, l) { const a = Math.min(.9999, Math.abs(l) / b.hw) * 4, c = a | 0, F = b.face, R = this.rows ??= new Float32Array(8); let r = 0; for (let k = 0; k < 8; k++) { R[k] = F[k * 5 + c] + (F[k * 5 + c + 1] - F[k * 5 + c]) * (a - c); if (R[k] < R[r]) r = k; } this.dr = r; return R; }
  edge0(b, l) { return this.col(b, l)[0]; }
  deep0(b, l) { const R = this.col(b, l); return R[this.dr]; }
  front0(b, l, y) { const R = this.col(b, l), v = clamp(y / b.top, 0, .9999) * 7, k = v | 0; if (v <= this.dr) return R[this.dr]; let m = R[this.dr]; for (let q = this.dr + 1; q <= k; q++) m = Math.max(m, R[q]); return Math.max(m, R[k] + (R[k + 1] - R[k]) * (v - k)); }
  // Taket over en søyle i buen: så høyt kan jorda stå før den møter stålet som lener seg fram over den.
  roof0(b, l, d) { const R = this.col(b, l), u = b.top / 7; for (let q = this.dr; q < 7; q++) if (R[q + 1] > d) return (q + clamp((d - R[q]) / (R[q + 1] - R[q]), 0, 1)) * u; return 1e9; }
  // Gulvet i buen: bak egglinja ligger den nedre delen av stålet under jorda, og jorda hviler på det. Så høyt over eggen står stålet i en rute d bak egglinja.
  floor0(b, l, d) { const R = this.col(b, l), u = b.top / 7; for (let q = 0; q < this.dr; q++) if (R[q + 1] <= d) return (q + clamp((R[q] - d) / Math.max(1e-6, R[q] - R[q + 1]), 0, 1)) * u; return this.dr * u; }
  // Merker rutene stålet står i nå, og flytter ut jorda som står der stålet skal være.
  // wall = id: stål fra eggen og opp. wall = -id: i buen, der jorda kan ligge mellom gulvet og taket som stålet lager.
  // Jorda som står i stålets høyde, skyves den veien skjæret går. Jorda som står høyere enn skjærtoppen, blir ikke skjøvet: skjæret går under den, og den faller ned på baksiden.
  sweep(b, vn, w) {
    this.pose = b; const { h, c, g, lo, wall, wallY, ceil, edgeY, lift, ore, gr, t } = this, id = ++this.stamp, ox = this.ox, oz = this.oz, WP = this.wp ??= new Int32Array(64), WU = this.wu ??= new Float64Array(64);
    const old = this.liftOld ??= new Float32Array(COUNT), prev = this.liftedPrev ??= []; prev.length = 0; for (const q of this.lifted) { old[q] = lift[q]; lift[q] = 0; prev.push(q); } this.lifted.length = 0;
    const R = Math.hypot(b.hw + .2, 1.6) / CELL, ci = (b.x - ox) / CELL, cj = (b.z - oz) / CELL, i0 = Math.max(1, Math.floor(ci - R)), i1 = Math.min(NF - 2, Math.ceil(ci + R)), j0 = Math.max(1, Math.floor(cj - R)), j1 = Math.min(NF - 2, Math.ceil(cj + R)), L = this.list ??= [], F = this.foot ??= []; L.length = 0; F.length = 0;
    let fmax = -9, fmin = 9; for (let k = 0; k < 40; k++) { const v = b.face[k]; if (v > fmax) fmax = v; if (v < fmin) fmin = v; } fmax += .2; fmin -= THICK + .01;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const X = ox + (i + .5) * CELL, Z = oz + (j + .5) * CELL, dx = X - b.x, dz = Z - b.z, l = dx * b.rx + dz * b.rz; if (Math.abs(l) > b.hw) continue;
      const q = j * NF + i, d = dx * b.nx + dz * b.nz; if (d > fmax || d < fmin) continue; const edge = b.y + l * b.left, P = this.deep0(b, l); if (d < P - THICK) continue;
      if (d >= P) {
        // I buen, foran det dypeste stålet. Bak egglinja er grunnen skåret: fast jord over eggen løsner der den står.
        const E = this.edge0(b, l), m = g[q] + c[q] - edge;
        if (d < E && m > .002) { const k = t.index(X, Z); if (!t.locked(k)) { const soft = t.loose[k] > .03, sum = h[q] + m; ore[q] = (ore[q] * h[q] + (soft ? t.ore[k] : t.oreHere(k)) * m) / sum; gr[q] = (gr[q] * h[q] + (soft ? t.gravel[k] : 0) * m) / sum; c[q] -= m; h[q] = sum; lo[q] = 255; this.heat(q, HOT); this.cutNow += m * FA; } }
        const rf = this.roof0(b, l, d); if (rf > b.top) continue;      // ikke noe stål over denne ruta
        const base = Math.max(g[q] + c[q], d < E ? edge + this.floor0(b, l, d) : -1e9);
        wall[q] = -id; F.push(q); wallY[q] = edge + b.top; edgeY[q] = edge; ceil[q] = Math.max(base, edge + rf); if (base > g[q] + c[q]) { lift[q] = base - g[q] - c[q]; this.lifted.push(q); }
        // shave: det stålet løftet mer enn jorda kan følge. Det skyves fram, sammen med det som står opp i stålet over.
        // rest er jorda som blir liggende på stålet. Står den opp i stålet over, må det overskytende fram. Står den høyere enn skjærtoppen, faller det ned bak.
        const shave = Math.min(h[q], Math.max(0, lift[q] - old[q] - RIDE)), T1 = base + h[q] - shave, roof = Math.max(0, T1 - ceil[q]), up = shave + roof; if (up > .005) L.push(q, l, up, Math.min(roof, Math.max(0, T1 - wallY[q])));
        continue;
      }
      // Stål fra eggen og opp. Jord som lå på stålet i buen, er skåret løs av eggen og skal med i sin helhet, også om skjæret har løftet seg litt siden.
      wall[q] = id; F.push(q); wallY[q] = edge + b.top; edgeY[q] = edge; { const T0 = g[q] + c[q] + h[q], up = old[q] > 0 ? h[q] + Math.max(0, g[q] + c[q] - edge) : T0 - edge; if (up > .002) L.push(q, l, up, Math.max(0, T0 - wallY[q])); }
    }
    for (let e = 0; e < L.length; e += 4) {
      // up: så mye jord må ut av ruta. ov: så mye av det sto høyere enn skjærtoppen.
      const q = L[e], l = L[e + 1], up = L[e + 2], ov = L[e + 3], T = g[q] + c[q] + lift[q] + h[q];
      const k = t.index(ox + (q % NF + .5) * CELL, oz + ((q / NF | 0) + .5) * CELL), mh = Math.min(h[q], up), mc = t.locked(k) ? 0 : up - mh, M = mh + mc; if (M <= 0) continue;
      const soft = t.loose[k] > .03, fo = (mh * ore[q] + mc * (soft ? t.ore[k] : t.oreHere(k))) / M, fg = (mh * gr[q] + mc * (soft ? t.gravel[k] : 0)) / M;
      h[q] -= mh; c[q] -= mc; this.stir(q); if (mc > 1e-4 || h[q] < .02) lo[q] = Math.min(lo[q] || 60, 60); if (mc > 0) this.cutNow += mc * FA;
      const way = vn + w * l >= 0 ? 1 : -1, back = this.deep0(b, l) - THICK, edge = edgeY[q], over = Math.min(M, ov), mid = M - over;
      // Det stålet skyver: legges i de nærmeste frie rutene foran stålet, laveste først. Derfra raser det som all annen jord.
      if (mid > 1e-7) {
        const from = way > 0 ? this.front0(b, clamp(l, -b.hw, b.hw), clamp(T - edge, 0, b.top * .999)) : back, want = clamp(Math.ceil(mid / .15), 3, 20); let n = 0;
        for (let s = 1; s < 60 && n < want; s++) { const D = from + way * CELL * s, r = this.cell(b.x + b.rx * l + b.nx * D, b.z + b.rz * l + b.nz * D); if (r < 0) break; if (wall[r] === id || wall[r] === -id) continue; WP[n] = r; WU[n++] = g[r] + c[r] + h[r]; }
        const left = this.level(n, mid, 1e9, fo, fg, b.nx * way * .3, b.nz * way * .3); if (left > 1e-7) h[q] += left;
      }
      // Det som sto høyere enn skjæret: skjæret har gått under det, og det faller ned på baksiden.
      if (over > 1e-7) {
        const from = way > 0 ? back : this.front0(b, clamp(l, -b.hw, b.hw), b.top * .999), want = clamp(Math.ceil(over / .15), 3, 20); let n = 0;
        for (let s = 1; s < 60 && n < want; s++) { const D = from - way * CELL * s, r = this.cell(b.x + b.rx * l + b.nx * D, b.z + b.rz * l + b.nz * D); if (r < 0) break; if (wall[r] === id || wall[r] === -id) continue; WP[n] = r; WU[n++] = g[r] + c[r] + h[r]; }
        const left = this.level(n, over, 1e9, fo, fg, -b.nx * way * .3, -b.nz * way * .3); if (left > 1e-7) h[q] += left; this.spilt += (over - left) * FA;
      }
    }
    for (const q of prev) old[q] = 0;
    // Rutene inntil stål og belter merkes, så raset vet hvor det må regne nøye.
    { const sp = this.spec, sid = ++this.specId, mark = q => { for (let dj = -NF; dj <= NF; dj += NF) for (let di = -1; di <= 1; di++) { const p = q + dj + di; if (p >= 0 && p < COUNT) sp[p] = sid; } }; for (const q of F) mark(q); const M = this.beltCells; if (M) for (let n = 0; n < M.length; n += 4) mark(M[n]); }
  }
  // En klump har landet der maskinen jobber: jorda legges ut over rutene rundt, laveste først, så den ikke blir en spiss.
  landAt(x, z, v, ore, gr) {
    const q0 = this.cell(x, z); if (q0 < 0 || !this.ready || !this.lift || !(v > 0)) return false; const WP = this.wp ??= new Int32Array(64), WU = this.wu ??= new Float64Array(64), id = this.stamp, i0 = q0 % NF; let n = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const q = q0 + dj * NF + di; if (q < 0 || q >= COUNT || i0 + di < 0 || i0 + di >= NF || (id && (this.wall[q] === id || this.wall[q] === -id))) continue; WP[n] = q; WU[n++] = this.g[q] + this.c[q] + this.h[q]; }
    if (!n) return false; const left = this.level(n, v / FA, 1e9, ore / v, gr / v, 0, 0); if (left > 1e-9) this.h[q0] += left; return true;
  }
  // Legger jord i rutene som står i wp og wu (rute og høyde nå). De laveste fylles først, opp til et felles nivå, og aldri over cap. Gir tilbake det som ikke fikk plass.
  level(n, left, cap, fo, fg, mx, mz) {
    if (!n || left <= 0) return left; const { h, ore, gr, lo, qx, qz } = this, WP = this.wp, WU = this.wu; let lowest = 1e9, room = 0; for (let i = 0; i < n; i++) { if (WU[i] < lowest) lowest = WU[i]; room += Math.max(0, Math.min(cap, 1e6) - WU[i]); }
    let a = lowest, z = Math.min(cap, lowest + left + 1e-6); if (room > left) for (let it = 0; it < 16; it++) { const mid = (a + z) / 2; let v = 0; for (let i = 0; i < n; i++) if (WU[i] < mid) v += mid - WU[i]; if (v > left) z = mid; else a = mid; }
    const lvl = room > left ? z : cap; let sum = 0; for (let i = 0; i < n; i++) if (WU[i] < lvl) sum += lvl - WU[i]; if (sum <= 0) return left; const k = sum > left ? left / sum : 1;
    for (let i = 0; i < n; i++) { if (WU[i] >= lvl) continue; const p = WP[i], m = (lvl - WU[i]) * k, t = h[p] + m; ore[p] = (ore[p] * h[p] + fo * m) / t; gr[p] = (gr[p] * h[p] + fg * m) / t; h[p] = t; if (t > .04) lo[p] = 255; left -= m; qx[p] += m * mx; qz[p] += m * mz; this.heat(p, HOT); }
    return Math.max(0, left);
  }
  /* Raset. Løs jord som står brattere enn den kan, flytter seg til naboene. Samme regel overalt og i alle åtte retninger.
     Stålet er eneste hinder. Jord kan ligge under et løftet skjær opp til eggen, og i buen opp til stålet over.
     Står jorda høyere enn skjærtoppen, og det er lavere på den andre siden, går den over toppen. Beltene er også stål: jord legger seg mot dem. */
  slump(times, full) {
    const { h, c, g, lo, wall, wallY, ceil, belt, edgeY, lift, ore, gr, qx, qz, hot, act } = this, id = this.stamp, P = this.pose, tp = this.tp ??= new Float32Array(COUNT), TG = this.tg ??= new Int32Array(8), CP = this.cp8 ??= new Float64Array(8), TH = this.trackH ?? .8, spec = this.spec, sid = this.specId; let any = 0; this.steep = 0;
    for (let q = 0; q < COUNT; q++) tp[q] = g[q] + c[q] + lift[q] + h[q];
    // Første frie rute på den andre siden av stålet, sett fra q. hop er hvor mange ruter unna den ligger.
    const past = (q, p) => { const x = this.ox + (p % NF + .5) * CELL, z = this.oz + ((p / NF | 0) + .5) * CELL, s = ((this.ox + (q % NF + .5) * CELL - P.x) * P.nx + (this.oz + ((q / NF | 0) + .5) * CELL - P.z) * P.nz) >= ((x - P.x) * P.nx + (z - P.z) * P.nz) ? -1 : 1; for (let n = 1; n < 30; n++) { const r = this.cell(x + P.nx * s * n * CELL, z + P.nz * s * n * CELL); if (r < 0) return -1; if (wall[r] !== id && wall[r] !== -id) { this.hop = n; return r; } } return -1; };
    let cur = this.f1 ??= new Int32Array(COUNT), nxt = this.f2 ??= new Int32Array(COUNT), nc = 0, nn = 0; const mk = this.mk ??= new Int32Array(COUNT);
    if (full) { for (let q = 0; q < COUNT; q++) if (h[q] >= .004) cur[nc++] = q; } else { nc = this.na; cur.set(act.subarray(0, nc)); }
    for (let n = 0; n < times && nc; n++) {
      any = 0; this.steep = 0; nn = 0; const id2 = this.mid = (this.mid ?? 0) + 1, rot = n & 7;
      for (let e0 = 0; e0 < nc; e0++) {
        const q = cur[n & 1 ? nc - 1 - e0 : e0]; if (h[q] < .004) continue; const j = q / NF | 0, i = q - j * NF; if (i < 1 || j < 1 || i > NF - 2 || j > NF - 2) continue;
        // Jord som blir skjøvet eller får jord på seg i dette bildet, er i bevegelse, og bevegelsen har en retning (ux, uz).
        // Den veien renner jorda lett. På tvers og bakover står den like bratt som jord i ro: jord fortsetter dit den blir dyttet, den snur ikke rundt enden av skjæret.
        const H = tp[q]; let live = hot[q] > 0, mn = 1e9, open = 0;
        // open: hvor mange av de åtte naboene som ligger klart lavere. Jord henger sammen langs en kant, men en spiss eller en tynn rygg har ingenting å støtte seg på: den raser som løs jord.
        for (let v = 0; v < 8; v++) { const x = tp[q + NO[v]]; if (x < mn) mn = x; if (H - x > TAN_MOVE * NDD[v] + .05) open++; }
        const peak = open >= 5; if (peak) live = true;
        // De aller fleste rutene ligger i ro. De siles ut her: står ikke ruta brattere mot sin laveste nabo enn jord kan stå, skjer ingenting. Ruter inntil stål og belter regnes alltid fullt ut.
        if (spec[q] !== sid && H - mn <= (live ? TAN_MOVE * CELL : COH + TAN_REST * CELL) + EPS) continue;
        const fx = live && !peak ? qx[q] : 0, fz = live && !peak ? qz[q] : 0, fl2 = live && !peak ? Math.hypot(fx, fz) : 0; let best = EPS, sum = 0, cnt = 0;
        for (let e = 0; e < 8; e++) {
          const v = (e + rot) & 7; let p = q + NO[v], o, cap = 1e9; const wl = wall[p], go = !live ? 0 : fl2 < 1e-7 ? 1 : Math.max(0, (NB[v].x * fx + NB[v].z * fz) / (NDD[v] * fl2)), tan = TAN_REST + (TAN_MOVE - TAN_REST) * go, coh = COH * (1 - go);
          if (wl === id || wl === -id) {
            const room = (wl === id ? edgeY[p] - GAP : ceil[p]) - tp[p];
            if (room > .01) { o = H - coh - tp[p] - tan * NDD[v]; cap = room; }      // under et løftet skjær, eller inn i buen
            else { if (H <= wallY[p] + .02) { OV[v] = 0; continue; } const far = past(q, p); if (far < 0) { OV[v] = 0; continue; } o = H - coh - Math.max(tp[far], wallY[p]) - tan * (NDD[v] + this.hop * CELL); p = far; }      // over toppen
          } else if (belt[p]) o = H - coh - Math.max(tp[p], g[p] + c[p] + TH) - tan * NDD[v];
          else o = H - coh - tp[p] - tan * NDD[v];
          OV[v] = o; TG[v] = p; CP[v] = cap; GO[v] = go; if (o > EPS) { sum += o; cnt++; if (o > best) best = o; }
        }
        if (!cnt) continue; any++; if (best > this.steep) this.steep = best; const M = Math.min(h[q] * .99, best * .5), fo = ore[q], fg = gr[q]; let gone = 0;
        for (let v = 0; v < 8; v++) {
          if (!(OV[v] > EPS)) continue; const p = TG[v], m = Math.min(M * OV[v] / sum, CP[v]); if (m <= 0) continue;
          const s = h[p] + m; ore[p] = (ore[p] * h[p] + fo * m) / s; gr[p] = (gr[p] * h[p] + fg * m) / s; h[p] = s; if (s > .04) lo[p] = 255; tp[p] += m; gone += m; if (p !== q + NO[v]) this.spilt += m * FA;
          if (GO[v] > .3 && hot[p] < HOT) this.heat(p, HOT); else this.wake(p); if (mk[p] !== id2) { mk[p] = id2; nxt[nn++] = p; } const fl = m * .5, vx = NB[v].x * fl, vz = NB[v].z * fl; qx[q] += vx; qz[q] += vz; qx[p] += vx; qz[p] += vz;
        }
        if (!gone) continue; h[q] = Math.max(0, h[q] - gone); tp[q] -= gone; this.wake(q);
        if (mk[q] !== id2) { mk[q] = id2; nxt[nn++] = q; } for (let v = 0; v < 8; v++) { const p = q + NO[v]; if (mk[p] !== id2) { mk[p] = id2; nxt[nn++] = p; } }
      }
      const sw = cur; cur = nxt; nxt = sw; nc = nn; if (!any) break;
    }
    return any;
  }
  /* Beltene. En tung maskin klatrer ikke opp på løs jord, den klemmer den flat og ut til siden mens den kjører over. */
  looseAt(x, z) { const A = this.t.loose, u = clamp((x + HALF) / BIG, 0, N - 1.001), v = clamp((z + HALF) / BIG, 0, N - 1.001), a = u | 0, b = v | 0, q = b * N + a, e = u - a, f = v - b; return (A[q] * (1 - e) + A[q + 1] * e) * (1 - f) + (A[q + N] * (1 - e) + A[q + N + 1] * e) * f; }
  // move: maskinen kjører. Står den, ligger beltene bare der som stål. De flytter ikke jord.
  press(T, dt, move = true) {
    const { h, c, g, lo, ore, gr, t, wall, belt } = this, ox = this.ox, oz = this.oz, k = 1 - Math.exp(-dt * T.rate), M = [], WP = this.wp ??= new Int32Array(64), WU = this.wu ??= new Float64Array(64), id = this.stamp; belt.fill(0); this.trackH = T.high ?? .8;
    for (const B of T.belts) {
      const R = Math.hypot(T.len, T.half) / CELL + 1, ci = (B.x - ox) / CELL, cj = (B.z - oz) / CELL, i0 = Math.max(1, Math.floor(ci - R)), i1 = Math.min(NF - 2, Math.ceil(ci + R)), j0 = Math.max(1, Math.floor(cj - R)), j1 = Math.min(NF - 2, Math.ceil(cj + R));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const q = j * NF + i, x = ox + (i + .5) * CELL, z = oz + (j + .5) * CELL, dx = x - B.x, dz = z - B.z, d = dx * T.nx + dz * T.nz, l = dx * T.rx + dz * T.rz; if (Math.abs(d) > T.len || Math.abs(l) > T.half || (id && (wall[q] === id || wall[q] === -id))) continue; belt[q] = 1; M.push(q, x, z, l); } }
    this.beltCells = M; if (!move) return;
    for (let w = 0; w < M.length; w += 4) {
      const q = M[w], x = M[w + 1], z = M[w + 2], l = M[w + 3], kk = t.index(x, z), slack = t.locked(kk) ? 0 : Math.max(0, this.looseAt(x, z) + Math.min(0, c[q])), over = h[q] + slack - T.keep; if (over < .01) continue;
      const m = over * k, mh = Math.min(h[q], m), mc = m - mh, fo = (mh * ore[q] + mc * t.ore[kk]) / m, fg = (mh * gr[q] + mc * t.gravel[kk]) / m, sg = l >= 0 ? 1 : -1; let n = 0;
      // Ut til nærmeste kant av beltet, i de første rutene utenfor, laveste først. Derfra raser den som all annen jord.
      for (let s = 1; s <= 4; s++) { const e = sg * (T.half + CELL * s) - l, p = this.cell(x + T.rx * e, z + T.rz * e); if (p < 0 || belt[p] || (id && (wall[p] === id || wall[p] === -id))) continue; WP[n] = p; WU[n++] = g[p] + c[p] + h[p]; }
      if (!n) continue; const rest = this.level(n, m, 1e9, fo, fg, T.rx * sg * .5, T.rz * sg * .5), done = m - rest, dh = Math.min(mh, done); h[q] -= dh; c[q] -= done - dh; if (!lo[q]) lo[q] = 200; this.stir(q);
    }
  }
  /* Regel 3: klumpene flyter med massen */
  drift(dt, b, vn, w) {
    const { ux, uz, qx, qz, h, hot, cx, cy, cz, cr, cg, cd, cq, bin } = this, ox = this.ox, oz = this.oz, k = 1 - Math.exp(-dt / .09); let live = 0;
    for (let n = 0; n < this.na; n++) { const q = this.act[n], wm = this.warm[q] > 0; if (wm) this.warm[q] -= dt; if (hot[q] > 0) { hot[q] -= dt; live++; } else if (ux[q] === 0 && uz[q] === 0) continue; const d = dt * (h[q] + .06); let x = qx[q] / d, z = qz[q] / d; const s = Math.hypot(x, z); if (s > 4) { x *= 4 / s; z *= 4 / s; } ux[q] += (x - ux[q]) * k; uz[q] += (z - uz[q]) * k; if (Math.abs(ux[q]) + Math.abs(uz[q]) < .01) ux[q] = uz[q] = 0; } qx.fill(0); qz.fill(0); this.live = live; this.relist();
    bin.fill(0); const by = b.y;
    for (let i = this.nc - 1; i >= 0; i--) {
      const u = clamp((cx[i] - ox) / CELL - .5, 0, NF - 1.001), v = clamp((cz[i] - oz) / CELL - .5, 0, NF - 1.001), a = u | 0, c = v | 0, fu = u - a, fv = v - c, q = c * NF + a, S = A => (A[q] * (1 - fu) + A[q + 1] * fu) * (1 - fv) + (A[q + NF] * (1 - fu) + A[q + NF + 1] * fu) * fv; const X = S(ux), Z = S(uz), s = Math.hypot(X, Z);
      if (s > .03) { cx[i] += X * dt; cz[i] += Z * dt; this.roll(i, X, Z, s * dt / cr[i] * .55); }
      if (h[q] < .02 && this.lift[q] === 0 && cd[i] > 0) cd[i] = -1;      // klumper ligger bare der det er løs jord
      if (cd[i] < 0) { cg[i] -= dt * 4; if (cg[i] <= 0) { this.drop(i); continue; } } else if (cg[i] < 1) cg[i] = Math.min(1, cg[i] + dt * 5);
      const T = this.top(cx[i], cz[i]) + cr[i] * (this.cs[i] * .75 - .1); cy[i] = T;
      // Skjæret er en vegg for klumpene også.
      const dx = cx[i] - b.x, dz = cz[i] - b.z, l = dx * b.rx + dz * b.rz; if (Math.abs(l) < b.hw + cr[i]) { const d = dx * b.nx + dz * b.nz, e = b.y + l * b.left, y = cy[i] - e; if (y < b.top && y > -cr[i]) { const L = clamp(l, -b.hw, b.hw), F = this.front0(b, L, y + cr[i]) + cr[i] * .9, K = this.deep0(b, L) - THICK - cr[i]; if (d < F && d > K && Math.abs(l) > b.hw) { const s = (l > 0 ? b.hw + cr[i] : -b.hw - cr[i]) - l; cx[i] += b.rx * s; cz[i] += b.rz * s; cy[i] = this.top(cx[i], cz[i]) + cr[i] * (this.cs[i] * .75 - .1); } else if (d < F && d > K) { const g = (vn + w * l > .01 ? F : vn + w * l < -.01 ? K : F - d < d - K ? F : K) - d; cx[i] += b.nx * g; cz[i] += b.nz * g; cy[i] = this.top(cx[i], cz[i]) + cr[i] * (this.cs[i] * .75 - .1); } } }
      const p = clamp((cz[i] - oz) / BC | 0, 0, BN - 1) * BN + clamp((cx[i] - ox) / BC | 0, 0, BN - 1); if (cd[i] > 0) bin[p]++;
    }
    // Der jorda rører på seg, holdes det passe mange klumper i flata. De nye kommer opp fra jorda, og de som er for mange, synker ned.
    const want = .62 * BC * BC / (this.r0 * this.r0 * 3.1), SB = NF / BN; const moving = this.mov ??= new Uint8Array(BN * BN);
    for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) { let n = 0, m = 0; for (let e = 0; e < SB; e++) for (let f = 0; f < SB; f++) { const q = (j * SB + e) * NF + i * SB + f; if (h[q] > .07) n++; if (this.warm[q] > 0) m++; } const p = j * BN + i, need = want * n / (SB * SB); moving[p] = m && bin[p] > need * 1.35 + 1 ? 1 : 0; if ((m || this.fill) && bin[p] < need * .85) for (let r = Math.min(3, Math.ceil(need - bin[p])); r > 0; r--) { const x = ox + (i + Math.random()) * BC, z = oz + (j + Math.random()) * BC, q = this.cell(x, z); if (q < 0 || h[q] < .07 || this.wall[q] === this.stamp) continue; const a = Math.random(), s = [Math.random() - .5, Math.random() - .5, Math.random() - .5, Math.random() - .5], L = Math.hypot(...s), o = Math.random(); this.add(x, this.top(x, z), z, this.r0 * (.62 + .95 * a * a), s.map(y => y / L), Math.random(), o < this.ore[q] ? 1 : o < this.ore[q] + this.gr[q] ? 2 : 0, .05); } }
    for (let i = 0; i < this.nc; i++) if (cd[i] > 0) { const p = clamp((cz[i] - oz) / BC | 0, 0, BN - 1) * BN + clamp((cx[i] - ox) / BC | 0, 0, BN - 1); if (moving[p] && Math.random() < dt * 3) cd[i] = -1; }
  }
  roll(i, X, Z, a) { const s = Math.hypot(X, Z), ax = Z / s, az = -X / s, sn = Math.sin(a / 2), cs = Math.cos(a / 2), q = this.cq, o = i * 4, x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3], bx = ax * sn, bz = az * sn; q[o] = cs * x + bx * w - bz * y; q[o + 1] = cs * y + bz * x - bx * z; q[o + 2] = cs * z + bz * w + bx * y; q[o + 3] = cs * w - bx * x - bz * z; }
  step(dt, b) {
    this.cutNow = this.spilt = 0; if (OWNER !== this) { if (!b.cut && !b.back) { this.front = this.deep = 0; return; } this.own(b); }
    if (!b.face) { const F = this.bow ??= new Float32Array(40); for (let r = 0; r < 8; r++) F.fill(-b.R * 4 * (r / 7) * (1 - r / 7), r * 5, r * 5 + 5); b.face = F; }
    // En maskin som står, dirrer noen millimeter. Jorda skal ikke merke det: skjæret står der det sto, til det har flyttet seg på ordentlig.
    // Uten dette bytter rutene helt inntil stålet side hvert bilde, og jorda i dem pumpes fram og tilbake.
    { const Q = this.last; if (Q && Math.abs(b.v ?? 0) < .2 && Math.hypot(b.x - Q.x, b.z - Q.z) < .025 && Math.abs(b.y - Q.y) < .012 && Math.abs(b.nx - Q.nx) + Math.abs(b.nz - Q.nz) < .005 && Math.abs(b.left - Q.left) < .005) b = { ...b, x: Q.x, y: Q.y, z: Q.z, nx: Q.nx, nz: Q.nz, rx: Q.rx, rz: Q.rz, left: Q.left }; }
    const t0 = performance.now(), P = this.last, far = P && Math.hypot(b.x - P.x, b.z - P.z) > 1.5, still = P && Math.hypot(b.x - P.x, b.z - P.z) + Math.abs(b.y - P.y) + Math.abs(b.nx - P.nx) < 5e-4; this.idle = still ? this.idle + dt : 0;
    if (this.idle > .4 && !this.live && this.shown) return;
    this.recentre({ x: b.x + b.nx * (b.back ? -1.5 : 1), z: b.z + b.nz * (b.back ? -1.5 : 1) }); if (this.tick++ % 4 === 0) this.ground(); this.det.focus = { x: b.x, z: b.z };
    // Beveger skjæret seg mer enn en halv rute, deles det opp. Slik kan det aldri hoppe over en rute, uansett hvor få bilder det er i sekundet.
    const A = !P || far ? b : P, yaw = Math.atan2(A.nz * b.nx - A.nx * b.nz, A.nx * b.nx + A.nz * b.nz), sx = b.x - A.x, sz = b.z - A.z, n = clamp(Math.ceil((Math.hypot(sx, sz) + Math.abs(yaw) * b.hw) / (CELL * .5)), 1, 24), vn = (sx * b.nx + sz * b.nz) / dt, w = -yaw / dt; let pose = b;
    // hold: maskinen står så godt som stille. Da skyver skjæret den veien det sist gikk, og ingen jord bytter side fordi maskinen dirrer.
    const turn = Math.abs(w) * b.hw, hold = still || (Math.abs(vn) < .15 && turn < .15); if (!hold && Math.abs(vn) >= .15) this.way = Math.sign(vn); const SV = hold || Math.abs(vn) < .15 ? (this.way ?? 1) * Math.max(Math.abs(vn), 1e-3) : vn, SW = hold ? 0 : w, moving = Math.abs(b.v ?? 1) > .1;
    if (b.tracks) this.press(b.tracks, dt, moving); else this.belt.fill(0);
    for (let s = 1; s <= n; s++) { const f = s / n; let nx = A.nx + (b.nx - A.nx) * f, nz = A.nz + (b.nz - A.nz) * f; const L = Math.hypot(nx, nz); nx /= L; nz /= L; pose = { ...b, x: A.x + sx * f, z: A.z + sz * f, y: A.y + (b.y - A.y) * f, left: A.left + (b.left - A.left) * f, nx, nz, rx: nz, rz: -nx }; this.sweep(pose, SV, SW); if (s < n) this.slump(3, false); }
    // Raset kommer alltid sist, og det går til jorda ligger i ro. Hvert femte bilde ses all løs jord over, ikke bare den som nettopp rørte seg.
    // Rekker det ikke helt fram på tida, fortsetter det neste bilde. Ingen spiss blir stående.
    { const lim = performance.now() + 2.5; let first = this.tick % 5 === 0, e = 0; for (; e < 4; e++) { const any = this.slump(5, first); first = false; if (!any || this.steep <= .05 || performance.now() > lim) break; } this.rounds = e + 1; this.left = this.steep; }
    this.drift(dt, b, hold ? 0 : SV, SW); this.last = { ...b, face: null };
    // Det skjæret står mot akkurat nå, målt i hele bredden: hvor dypt det skjærer i fast grunn rett foran eggen, og hvor mye løs jord som ligger i veien de neste fem meterne.
    // Løs jord er både haugen skjæret skyver, og gamle hauger og tippet masse som ligger i terrenget. Bare det som står høyere enn eggen, teller.
    // Måles hvert bilde, også når maskinen står. Løftes skjæret, blir begge mindre med en gang.
    { const t = this.t, wy = this.way ?? 1; let n = 0, sd = 0, vol = 0;
      for (let l = -b.hw + CELL / 2; l < b.hw; l += CELL) { const from = wy > 0 ? Math.max(0, this.edge0(b, l)) : this.deep0(b, l) - THICK, edge = b.y + l * b.left; let fm = 0;
        for (let j = 0; j < 40; j++) { const D = from + wy * CELL * (j + .5), X = b.x + b.rx * l + b.nx * D, Z = b.z + b.rz * l + b.nz * D, q = this.cell(X, Z); if (q < 0) break; const k = t.index(X, Z), up = Math.max(0, this.g[q] + this.c[q] - edge), cl = t.loose[k] > .03 ? Math.min(up, t.loose[k]) : 0; if (j > 0 && j < 4) fm = Math.max(fm, up - cl); vol += j < 14 ? Math.max(0, this.g[q] + this.c[q] + this.h[q] - edge) - (up - cl) : Math.max(0, Math.min(this.h[q], this.g[q] + this.c[q] + this.h[q] - edge)); }
        sd += fm * fm; n++; }
      this.deep = n ? Math.min(3, Math.sqrt(sd / n)) : 0; this.ahead = vol * FA; }
    const { h, c, g, lo, lift, B } = this; for (let q = 0; q < COUNT; q++) { const o = q * 4; B[o] = g[q] + c[q] + (h[q] > .01 ? lift[q] : 0) + h[q]; B[o + 1] = look(lo[q]); B[o + 2] = this.ore[q]; B[o + 3] = this.gr[q]; } this.front = this.ahead ?? 0; this.alive = this.nc;
    if (this.tick % 5 === 0 || !this.shown) this.claim(); this.show(); this.ms += (performance.now() - t0 - this.ms) * .05;
  }
  show() {
    this.uni.tB.value.needsUpdate = true; this.uni.uB.value.set(this.ox, this.oz); this.mesh.visible = true; this.shown = true; this.uB0 = this.kx; this.uB1 = this.kz; if (this.later) { for (const k of this.later) this.det.touchTile(k); this.later = null; } if (this.det.urgent) this.det.update();
    const A = this.at, iP = A.iP.array, iC = A.iC.array; for (let i = 0; i < this.nc; i++) { iP[i * 4] = this.cx[i]; iP[i * 4 + 1] = this.cy[i]; iP[i * 4 + 2] = this.cz[i]; iP[i * 4 + 3] = this.cr[i] * this.cg[i]; iC[i * 2] = this.cs[i]; iC[i * 2 + 1] = this.ck[i]; } A.iR.array.set(this.cq.subarray(0, this.nc * 4)); this.stones.geometry.instanceCount = this.nc; for (const k in A) { const x = A[k]; x.clearUpdateRanges(); x.addUpdateRange(0, this.nc * x.itemSize); x.needsUpdate = true; } this.seen = this.nc;
  }
  draw() {}
  reset() { if (OWNER === this) OWNER = null; this.nc = 0; this.ready = this.shown = false; for (const k of ['h', 'c', 'lo', 'used', 'on']) this[k].fill(0); this.front = 0; this.last = null; this.kx = this.kz = -1e9; if (this.mesh) { this.mesh.visible = false; this.stones.geometry.instanceCount = 0; } }
  snap() { if (OWNER !== this || !this.ready) return () => {}; const kept = this.det.clods; this.det.clods = new Map([...kept].map(([k, a]) => [k, a.slice()])); for (let i = 0; i < this.nc; i++) this.det.addClod(this.t.index(this.cx[i], this.cz[i]), this.clod(i)); return () => { this.det.clods = kept; }; }
  commitAll() {
    if (OWNER === this) OWNER = null; if (!this.ready) return; for (let i = 0; i < (this.nc ?? 0); i++) this.det.addClod(this.t.index(this.cx[i], this.cz[i]), this.clod(i)); this.nc = 0;
    for (let q = 0; q < COUNT; q++) if (this.h[q] !== 0 || this.lo[q] || this.c[q] !== 0) { this.used[(q / NF / SUB | 0) * NV + (q % NF / SUB | 0)] = 1; this.det.setMask(this.kx * SUB + q % NF, this.kz * SUB + (q / NF | 0), 255); }
    for (let again = true; again;) { again = false; for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) if (this.used[b * NV + a]) { this.bake(a, b); again = true; } }
    this.ready = this.shown = false; this.front = 0; this.last = null; if (this.mesh) { this.mesh.visible = false; this.stones.geometry.instanceCount = 0; } this.h.fill(0); this.c.fill(0); this.lo.fill(0); this.det.urgent = true;
  }
}
// En klump som har falt ned der en maskin jobber, går inn i jorda der. Ellers tar terrenget den.
export const land = (x, z, v, ore, gr) => !!(OWNER?.ready && OWNER.landAt(x, z, v, ore, gr));
export const Detail = NyDetail, BladeField = FlytField, stats = () => OWNER && { korn: OWNER.nc, synlige: OWNER.nc, ms: OWNER.ms, feil: null, felt: OWNER };
