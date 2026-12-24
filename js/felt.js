// Fint terreng der det er jobbet. Bakken har ruter på 75 cm, og det er for grovt til en haug inntil et skjær eller en renne med skarpe kanter.
// Rundt skjæret ligger derfor et arbeidsfelt med ruter på 12,5 cm. Der kutter skjæret fast grunn, skyver løs masse og lar den rase.
// Når skjæret drar videre, blir formen liggende: snittet av hver grovrute går til terrenget (som eier volumet), og resten lagres som fin detalj oppå.
// Ingenting forsvinner: terrenget pluss feltet har samme volum hele tiden, og den lagrede detaljen har null i snitt.
import * as THREE from 'three';
import { N, CELL as BIG, HALF } from './world.js';
import { soilTexture } from './masse.js';

const SUB = 6, CELL = BIG / SUB, FA = CELL * CELL, NV = 20, NF = NV * SUB, COUNT = NF * NF, TAN = Math.tan(36 * Math.PI / 180) * CELL, SHARDS = 4200, TILE = 8;
const M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();
const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
// Normalene regnes rett fra høydene til naboene i rutenettet. Det er mye raskere enn å gå gjennom alle trekantene.
function normals(geo, row, i0, i1, j0, j1) {
  const P = geo.attributes.position.array; let nrm = geo.attributes.normal; if (!nrm) { nrm = new THREE.BufferAttribute(new Float32Array(P.length), 3); geo.setAttribute('normal', nrm); }
  const Nn = nrm.array, last = row - 1;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * row + i, x = P[(k - (i > 0)) * 3 + 1] - P[(k + (i < last)) * 3 + 1], z = P[(k - (j > 0) * row) * 3 + 1] - P[(k + (j < last) * row) * 3 + 1], len = Math.hypot(x, 2 * CELL, z);
    Nn[k * 3] = x / len; Nn[k * 3 + 1] = 2 * CELL / len; Nn[k * 3 + 2] = z / len;
  }
  nrm.needsUpdate = true;
}
let MAT = null;
const material = () => { if (!MAT) { const tex = soilTexture(); MAT = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, bumpMap: tex, bumpScale: 2.4, roughness: 1 }); } return MAT; };
// Fargen på jorda: lys og grov der massen er løs, mørkere og jevn der den er høvlet eller pakket. Malm er blå, grus grå.
const shade = (out, k, lo, ore, gr, v) => { const d = Math.max(0, 1 - ore - gr), l = .62 + .38 * lo; out[k] = (.48 * d + .05 * ore + .62 * gr) * v * l; out[k + 1] = (.2 * d + .2 * ore + .62 * gr) * v * l; out[k + 2] = (.1 * d + .8 * ore + .6 * gr) * v * l; };

// Den fine detaljen som ligger igjen etter arbeid, for hele kartet. Lagret per grovrute, og tegnet i fliser på 8 × 8 grovruter.
export class Detail {
  constructor(terrain, scene) {
    Object.assign(this, { t: terrain, scene, res: new Map(), lo: new Map(), active: new Uint8Array(N * N), tiles: new Map(), dirty: new Set() });
    terrain.sunk = new Uint8Array(N * N);
  }
  // Grovruta k er dekket av fint terreng (1: lagret detalj, 2: i et arbeidsfelt). Terrenget under senkes ut av syne når alle naboene også er dekket.
  mark(k, v) {
    if (this.active[k] === v) return;
    this.active[k] = v; const t = this.t, x = k % N, z = (k - x) / N;
    for (let b = Math.max(0, z - 1); b <= Math.min(N - 1, z + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(N - 1, x + 1); a++) {
      const j = b * N + a; let all = this.active[j] > 0;
      for (let d = Math.max(0, b - 1); all && d <= Math.min(N - 1, b + 1); d++) for (let c = Math.max(0, a - 1); c <= Math.min(N - 1, a + 1); c++) if (!this.active[d * N + c]) { all = false; break; }
      if (t.sunk[j] !== +all) { t.sunk[j] = +all; t.touch(j); }
    }
    this.touchTile(k);
  }
  touchTile(k) { const x = k % N, z = (k - x) / N; for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) this.dirty.add((Math.floor((z + dz) / TILE)) * 1000 + Math.floor((x + dx) / TILE)); }
  // Høyden i en fin rute i hele kartets fine rutenett, målt som avvik fra det grove terrenget. Null der ingenting er lagret.
  fine(gx, gz) { const kx = Math.floor(gx / SUB), kz = Math.floor(gz / SUB); if (kx < 0 || kz < 0 || kx >= N || kz >= N) return 0; const r = this.res.get(kz * N + kx); return r ? r[(gz - kz * SUB) * SUB + gx - kx * SUB] : 0; }
  loose(gx, gz) { const kx = Math.floor(gx / SUB), kz = Math.floor(gz / SUB), r = this.lo.get(kz * N + kx); return r ? r[(gz - kz * SUB) * SUB + gx - kx * SUB] / 255 : 0; }
  // Bygger flisene som er endret, noen få per bilde.
  update() { for (const key of this.dirty) { this.dirty.delete(key); this.build(key); break; } }
  build(key) {
    const tx = key % 1000, tz = (key - tx) / 1000, t = this.t, W = TILE * SUB, row = W + 1; let o = this.tiles.get(key), any = false;
    for (let b = 0; b < TILE && !any; b++) for (let a = 0; a < TILE; a++) { const x = tx * TILE + a, z = tz * TILE + b; if (x < N && z < N && this.active[z * N + x] === 1) { any = true; break; } }
    if (!any) { if (o) { this.scene.remove(o); o.geometry.dispose(); this.tiles.delete(key); } return; }
    if (!o) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(row * row * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(row * row * 3), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(row * row * 2), 2)); geo.setIndex(new THREE.BufferAttribute(new Uint32Array(W * W * 6), 1));
      o = new THREE.Mesh(geo, material()); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.scene.add(o); this.tiles.set(key, o);
    }
    // Fliskanten ligger en halv grovrute før første punkt, siden hver grovrute er området rundt sitt punkt.
    const x0 = tx * TILE * BIG - HALF - BIG / 2, z0 = tz * TILE * BIG - HALF - BIG / 2, gx0 = tx * W, gz0 = tz * W, g = o.geometry, P = g.attributes.position.array, Cc = g.attributes.color.array, U = g.attributes.uv.array, idx = g.index.array; let ti = 0;
    for (let j = 0; j <= W; j++) for (let i = 0; i <= W; i++) {
      const k = j * row + i, x = x0 + i * CELL, z = z0 + j * CELL;
      const h = (this.fine(gx0 + i - 1, gz0 + j - 1) + this.fine(gx0 + i, gz0 + j - 1) + this.fine(gx0 + i - 1, gz0 + j) + this.fine(gx0 + i, gz0 + j)) / 4;
      const lo = (this.loose(gx0 + i - 1, gz0 + j - 1) + this.loose(gx0 + i, gz0 + j - 1) + this.loose(gx0 + i - 1, gz0 + j) + this.loose(gx0 + i, gz0 + j)) / 4;
      P[k * 3] = x; P[k * 3 + 1] = t.sample(x, z) + h + .015; P[k * 3 + 2] = z; U[k * 2] = x * .8; U[k * 2 + 1] = z * .8;
      const c = t.index(x, z), loose = t.loose[c] > .03; shade(Cc, k * 3, lo, loose ? t.ore[c] : t.oreHere(c), loose ? t.gravel[c] : 0, .85 + .3 * hash(gx0 + i, gz0 + j));
    }
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const kx = tx * TILE + (i / SUB | 0), kz = tz * TILE + (j / SUB | 0); if (kx >= N || kz >= N || this.active[kz * N + kx] !== 1) continue;
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1; idx[ti++] = a; idx[ti++] = c; idx[ti++] = b; idx[ti++] = b; idx[ti++] = c; idx[ti++] = d;
    }
    g.setDrawRange(0, ti); g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.uv.needsUpdate = g.index.needsUpdate = true; normals(g, row, 0, W, 0, W);
  }
  // Terrenget under er endret (ras, graving): flisa må tegnes på nytt så den følger med.
  coarseChanged(k) { if (this.active[k] === 1) this.touchTile(k); }
}

// Arbeidsfeltet rundt ett skjær. h er løs masse, c er hvor mye den faste grunnen er kuttet (eller detalj som lå der fra før), lo hvor løs overflata ser ut.
export class BladeField {
  constructor(terrain, scene, detail) {
    Object.assign(this, { t: terrain, det: detail, h: new Float32Array(COUNT), c: new Float32Array(COUNT), lo: new Uint8Array(COUNT), ore: new Float32Array(COUNT), gr: new Float32Array(COUNT), g: new Float32Array(COUNT), mv: new Float32Array(COUNT),
      used: new Uint8Array(NV * NV), kx: -1, kz: -1, tick: 0, dirty: false, awake: false, total: 0, front: 0, deep: 0, cutNow: 0, alive: 0,
      px: new Float32Array(SHARDS), pz: new Float32Array(SHARDS), pa: new Float32Array(SHARDS), pt: new Float32Array(SHARDS), live: new Uint8Array(SHARDS), pool: new Int32Array(512), pooled: 0 });
    const geo = new THREE.PlaneGeometry(1, 1, NF, NF).rotateX(-Math.PI / 2), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let j = 0; j <= NF; j++) for (let i = 0; i <= NF; i++) { p.setXYZ(j * (NF + 1) + i, i * CELL, 0, j * CELL); uv.setXY(j * (NF + 1) + i, i * CELL * .8, j * CELL * .8); }
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3), 3));
    this.idx = new Uint32Array(COUNT * 6); geo.setIndex(new THREE.BufferAttribute(this.idx, 1)); geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, material()); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
    // Klumper på løs masse: kantete biter i ulik størrelse som følger massen.
    const shard = new THREE.IcosahedronGeometry(1, 0), sp = shard.attributes.position;
    for (let i = 0; i < sp.count; i++) { const k = .7 + .6 * Math.abs(Math.sin(sp.getX(i) * 12.9 + sp.getY(i) * 78.2 + sp.getZ(i) * 37.7)); sp.setXYZ(i, sp.getX(i) * k, sp.getY(i) * k * .55, sp.getZ(i) * k); }
    shard.computeVertexNormals();
    this.shards = new THREE.InstancedMesh(shard, new THREE.MeshStandardMaterial({ roughness: 1 }), SHARDS); this.shards.castShadow = this.shards.receiveShadow = true; this.shards.frustumCulled = false; this.shards.count = 0; this.mesh.add(this.shards);
  }
  // Volumet feltet holder utover det terrenget vet om: løs masse pluss det som er kuttet (negativt).
  get volume() { let s = 0; for (let i = 0; i < COUNT; i++) s += this.h[i] + this.c[i]; return s * FA; }
  get ox() { return this.kx * BIG - HALF - BIG / 2; }
  get oz() { return this.kz * BIG - HALF - BIG / 2; }
  cell(x, z) { const i = Math.floor((x - this.ox) / CELL), j = Math.floor((z - this.oz) / CELL); return i < 0 || j < 0 || i >= NF || j >= NF ? -1 : j * NF + i; }
  put(i, dh, ore, gr) { const old = this.h[i], sum = old + dh; if (sum <= 0) return; this.ore[i] = (this.ore[i] * old + ore * dh) / sum; this.gr[i] = (this.gr[i] * old + gr * dh) / sum; this.h[i] = sum; this.lo[i] = 255; this.mv[i] = 1; }
  // Masse som havner utenfor feltet, går rett til terrenget.
  toTerrain(x, z, vol, ore, gr) { const k = this.t.index(x, z); this.t.add(k, vol / (BIG * BIG), ore, gr); this.t.wake(k); }
  // Legger én grovrute tilbake: snittet til terrenget, og formen som fin detalj. a og b er rutas plass i feltet.
  bake(a, b) {
    const { h, c, lo, t, det } = this, kx = this.kx + a, kz = this.kz + b; this.used[b * NV + a] = 0;
    if (kx < 0 || kz < 0 || kx >= N || kz >= N) return;
    const k = kz * N + kx; let sum = 0, hs = 0, os = 0, gs = 0, rough = 0, big = 0;
    for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const q = (b * SUB + j) * NF + a * SUB + i; sum += h[q] + c[q]; hs += h[q]; os += h[q] * this.ore[q]; gs += h[q] * this.gr[q]; rough += lo[q]; }
    const mean = sum / 36;
    if (mean > 1e-6) { t.add(k, mean, hs > 0 ? os / hs : t.ore[k], hs > 0 ? gs / hs : t.gravel[k]); t.wake(k); }
    else if (mean < -1e-6) { const l = Math.min(t.loose[k], -mean); t.loose[k] -= l; t.soil[k] += mean + l; t.grass[k] = 0; t.touch(k); t.wake(k); }
    const r = new Float32Array(36), l8 = new Uint8Array(36);
    for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const q = (b * SUB + j) * NF + a * SUB + i, v = h[q] + c[q] - mean; r[j * SUB + i] = v; l8[j * SUB + i] = lo[q]; big = Math.max(big, Math.abs(v)); h[q] = c[q] = 0; lo[q] = 0; this.mv[q] = 0; }
    if (big > .012 || rough > 36 * 20) { det.res.set(k, r); det.lo.set(k, l8); det.mark(k, 1); det.touchTile(k); } else { det.res.delete(k); det.lo.delete(k); det.mark(k, 0); }
  }
  // Henter detaljen som lå i en grovrute inn i feltet igjen, så skjæret kan jobbe videre på den.
  take(a, b) {
    const k = (this.kz + b) * N + this.kx + a, det = this.det, r = det.res.get(k); if (!r) return;
    const l8 = det.lo.get(k), t = this.t, loose = t.loose[k] > .03;
    for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const q = (b * SUB + j) * NF + a * SUB + i; this.c[q] = r[j * SUB + i]; this.h[q] = 0; this.lo[q] = l8 ? l8[j * SUB + i] : 0; this.ore[q] = loose ? t.ore[k] : 0; this.gr[q] = loose ? t.gravel[k] : 0; }
    det.res.delete(k); det.lo.delete(k); this.used[b * NV + a] = 1; det.mark(k, 2);
  }
  commitAll() { if (this.kx < 0) return; for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) if (this.used[b * NV + a]) this.bake(a, b); this.total = this.front = 0; this.live.fill(0); this.alive = 0; this.dirty = true; this.draw(); }
  // Feltet følger skjæret i hele grovruter. Det som faller utenfor, legges tilbake, og det som kommer inn, hentes fram.
  recentre(x, z) {
    const kx = Math.round((x + HALF) / BIG) - NV / 2, kz = Math.round((z + HALF) / BIG) - NV / 2;
    if (this.kx > -1e8 && this.ready && Math.abs(kx - this.kx) < 3 && Math.abs(kz - this.kz) < 3) return;
    if (this.ready) {
      const sx = kx - this.kx, sz = kz - this.kz;
      for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) if (this.used[b * NV + a] && (a - sx < 0 || b - sz < 0 || a - sx >= NV || b - sz >= NV)) this.bake(a, b);
      const old = { h: this.h, c: this.c, lo: this.lo, ore: this.ore, gr: this.gr, used: this.used };
      this.h = new Float32Array(COUNT); this.c = new Float32Array(COUNT); this.lo = new Uint8Array(COUNT); this.ore = new Float32Array(COUNT); this.gr = new Float32Array(COUNT); this.used = new Uint8Array(NV * NV); this.mv.fill(0);
      for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) {
        if (!old.used[b * NV + a]) continue;
        const na = a - sx, nb = b - sz; this.used[nb * NV + na] = 1;
        for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) { const q = (b * SUB + j) * NF + a * SUB + i, w = (nb * SUB + j) * NF + na * SUB + i; this.h[w] = old.h[q]; this.c[w] = old.c[q]; this.lo[w] = old.lo[q]; this.ore[w] = old.ore[q]; this.gr[w] = old.gr[q]; }
      }
      this.live.fill(0);
    }
    this.kx = kx; this.kz = kz; this.ready = true;
    for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) { const x2 = kx + a, z2 = kz + b; if (x2 >= 0 && z2 >= 0 && x2 < N && z2 < N && !this.used[b * NV + a] && this.det.res.has(z2 * N + x2)) this.take(a, b); }
    this.ground(); this.dirty = true;
  }
  ground() { const t = this.t, g = this.g, ox = this.ox, oz = this.oz; for (let j = 0, k = 0; j < NF; j++) for (let i = 0; i < NF; i++, k++) g[k] = t.sample(ox + (i + .5) * CELL, oz + (j + .5) * CELL); }
  // Merker grovrutene der feltet har noe: der senkes det grove terrenget ut av syne og det fine tegnes i stedet.
  claim() {
    const { h, c, lo } = this;
    for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) {
      if (this.used[b * NV + a]) continue;
      let any = false;
      for (let j = 0; j < SUB && !any; j++) for (let i = 0; i < SUB; i++) { const q = (b * SUB + j) * NF + a * SUB + i; if (h[q] > .004 || c[q] < -.004 || c[q] > .004 || lo[q]) { any = true; break; } }
      const kx = this.kx + a, kz = this.kz + b;
      if (any && kx >= 0 && kz >= 0 && kx < N && kz < N) { this.used[b * NV + a] = 1; this.det.mark(kz * N + kx, 2); this.dirty = true; }
    }
  }
  // Ett steg. b er skjæret: midten av eggen (x, y, z), normalen framover (nx, nz), retningen mot venstre (rx, rz), halv bredde hw, høyde top,
  // left (hvor mye eggen stiger per meter mot venstre), act og speed (hvor fort det går), cut (om det får kutte fast grunn) og cap (hva det rommer).
  step(dt, b) {
    this.recentre(b.x, b.z);
    const moved = !this.last || Math.abs(b.x - this.last[0]) + Math.abs(b.z - this.last[2]) + Math.abs(b.y - this.last[1]) > 1e-4; this.last = [b.x, b.y, b.z]; this.deep = 0; this.cutNow = 0;
    if (!this.awake && !moved) return;
    if (this.tick++ % 4 === 0) this.ground();
    const { h, c, g, ore, gr, mv, lo, t } = this, ox = this.ox, oz = this.oz, full = Math.max(0, 1 - this.front / (b.cap * 2.5)); let any = false, total = 0, front = 0;
    for (let i = 0; i < COUNT; i++) mv[i] *= .9;
    const D = (x, z) => (x - b.x) * b.nx + (z - b.z) * b.nz, L = (x, z) => (x - b.x) * b.rx + (z - b.z) * b.rz;
    // Skjæret tar alt som står over eggen der stålet er. Løs masse følger med med en gang, fast grunn skrapes så fort den lar seg kutte.
    // Det som tas, legges rett foran stålet. Bak blir det liggende en jevn renne i skjærets bredde.
    const reach = (b.hw + 1.2) / CELL, ci = (b.x - ox) / CELL, cj = (b.z - oz) / CELL, i0 = Math.max(0, Math.floor(ci - reach)), i1 = Math.min(NF - 1, Math.ceil(ci + reach)), j0 = Math.max(0, Math.floor(cj - reach)), j1 = Math.min(NF - 1, Math.ceil(cj + reach));
    for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
      const i = j * NF + ii, x = ox + (ii + .5) * CELL, z = oz + (j + .5) * CELL, d = D(x, z), l = L(x, z);
      if (Math.abs(l) > b.hw || d >= 0 || d < -.8) continue;
      const over = g[i] + c[i] + h[i] - (b.y + l * b.left); if (over <= 1e-5) continue;
      const k = t.index(x, z), soft = t.loose[k] > .03, loose = Math.min(h[i], over); let firm = 0;
      if (over > loose && b.cut && !t.locked(k)) { firm = Math.min(over - loose, dt * (soft ? 3 : t.soil[k] <= t.rock[k] ? .15 : .9) * (soft ? 1 : full)); this.deep = Math.max(this.deep, over - loose - firm); }
      const got = loose + firm; if (got <= 1e-6) continue;
      const so = soft ? t.ore[k] : t.oreHere(k), sg = soft ? t.gravel[k] : 0, mo = (ore[i] * loose + so * firm) / got, mg = (gr[i] * loose + sg * firm) / got;
      h[i] -= loose; c[i] -= firm; lo[i] = 0; this.cutNow += firm * FA;
      const fwd = .06 + .4 * b.act * hash(i + this.tick, d) - d, q = this.cell(x + b.nx * fwd, z + b.nz * fwd);
      if (q < 0) this.toTerrain(x, z, got * FA, mo, mg); else this.put(q, got, mo, mg);
      any = true;
    }
    // Ras: løs masse brattere enn rasvinkelen siger til laveste nabo. Gjennom skjæret går det bare hvis haugen er høyere enn overkanten.
    for (let pass = 0; pass < 2; pass++) for (let q = 0; q < COUNT; q++) {
      const i = pass ? COUNT - 1 - q : q, hi = h[i]; if (hi < 1e-5) continue;
      const ix = i % NF, iz = i / NF | 0, top = g[i] + c[i] + hi, x = ox + (ix + .5) * CELL, z = oz + (iz + .5) * CELL, d = D(x, z), l = L(x, z);
      const edge = b.y + l * b.left + b.top, wall = d >= 0 && d < CELL * 1.6 && Math.abs(l) <= b.hw && top < edge;
      const near = d > -.3 && d < 2.6 && Math.abs(l) < b.hw + 1.6, lim = near ? TAN * (1 - .4 * b.act) : TAN, wing = d >= 0 && d < .45 && Math.abs(l) <= b.hw && top < edge;
      let best = lim, to = -1, dx = 0, dz = 0;
      for (let k = 0; k < 4; k++) {
        const ax = k === 0 ? 1 : k === 1 ? -1 : 0, az = k === 2 ? 1 : k === 3 ? -1 : 0, jx = ix + ax, jz = iz + az;
        if (wall && D(x + ax * CELL, z + az * CELL) < 0) continue;
        if (wing && Math.abs(L(x + ax * CELL, z + az * CELL)) > b.hw) continue;
        const n = jz * NF + jx, drop = jx < 0 || jz < 0 || jx >= NF || jz >= NF ? top - t.sample(x + ax * CELL, z + az * CELL) : top - g[n] - c[n] - h[n];
        if (drop > best) { best = drop; to = k; dx = ax; dz = az; }
      }
      if (to < 0) continue;
      const dh = Math.min(hi, (best - lim) * .45 + 1e-5), jx = ix + dx, jz = iz + dz; h[i] = hi - dh; any = true;
      if (jx < 0 || jz < 0 || jx >= NF || jz >= NF) this.toTerrain(x + dx * CELL, z + dz * CELL, dh * FA, ore[i], gr[i]);
      else { const keep = mv[jz * NF + jx]; this.put(jz * NF + jx, dh, ore[i], gr[i]); if (dh > 2e-4) mv[i] = 1; else mv[jz * NF + jx] = keep; }
    }
    for (let i = 0; i < COUNT; i++) { if (h[i] <= 0) continue; total += h[i]; const x = ox + (i % NF + .5) * CELL, z = oz + ((i / NF | 0) + .5) * CELL, d = D(x, z); if (d >= -.1 && d < 2.2 && Math.abs(L(x, z)) <= b.hw + .4) front += h[i]; }
    this.total = total * FA; this.front = front * FA; this.awake = any; if (any || moved) this.dirty = true;
    if (this.tick % 6 === 0) this.claim();
    this.stones(dt, b, D, L);
  }
  // Klumpene flyttes med massen: foran stålet skyves de fram og velter over haugen, og der massen raser, ruller de med nedover.
  stones(dt, b, D, L) {
    const { h, c, g, px, pz, pa, pt, live, lo } = this, ox = this.ox, oz = this.oz; let pooled = 0, alive = 0;
    for (let i = (this.tick * 37) % 7; i < COUNT; i += 7) if (lo[i] > 120 && h[i] > .02 && pooled < 512) this.pool[pooled++] = i;
    this.pooled = pooled;
    if (!pooled) { if (this.alive) { live.fill(0); this.alive = 0; this.dirty = true; } return; }
    for (let k = 0; k < SHARDS; k++) {
      let i = live[k] ? this.cell(px[k], pz[k]) : -1;
      if (i < 0 || lo[i] < 60 || h[i] < .012 || (this.mv[i] > .2 && (pt[k] -= dt) < 0)) {
        const q = this.pool[(hash(k, this.tick) * pooled) | 0]; if (lo[q] < 60) { live[k] = 0; continue; }
        px[k] = ox + (q % NF + hash(k, 1 + this.tick)) * CELL; pz[k] = oz + ((q / NF | 0) + hash(k + 3, this.tick)) * CELL; pt[k] = 4 + hash(k, 9) * 10; live[k] = 1; i = q;
      }
      alive++;
      const d = D(px[k], pz[k]), l = L(px[k], pz[k]);
      if (Math.abs(l) <= b.hw && d < 0 && d > -.8) { const f = .05 + .45 * b.act * hash(k, this.tick) - d; px[k] += b.nx * f; pz[k] += b.nz * f; pa[k] += 2 + hash(k, 5) * 3; continue; }
      const stir = d > -.3 && d < 2.4 && Math.abs(l) < b.hw + 1.4 ? b.act : 0;
      if (this.mv[i] > .2 || stir > .05) {
        const ix = i % NF, iz = i / NF | 0, s0 = g[i] + c[i] + h[i], su = n => g[n] + c[n] + h[n];
        const gx = (ix + 1 < NF ? su(i + 1) : s0) - (ix > 0 ? su(i - 1) : s0), gz = (iz + 1 < NF ? su(i + NF) : s0) - (iz > 0 ? su(i - NF) : s0), slope = Math.hypot(gx, gz) / (2 * CELL);
        const v = this.mv[i] > .2 ? Math.max(0, slope - .45) * 1.6 : 0, inv = 1 / (Math.hypot(gx, gz) || 1), jx = (hash(k, this.tick * 3) - .5) * stir * .6, jz = (hash(k + 7, this.tick * 3) - .5) * stir * .6;
        px[k] += (-gx * inv * v + b.nx * stir * b.speed * .55 + jx) * dt; pz[k] += (-gz * inv * v + b.nz * stir * b.speed * .55 + jz) * dt; pa[k] += (v + stir) * dt * 6;
      }
    }
    if (alive || this.alive) this.dirty = true;
    this.alive = alive;
  }
  draw() {
    if (!this.dirty || !this.ready) return;
    this.dirty = false;
    const { h, c, g, lo, used } = this, row = NF + 1, geo = this.mesh.geometry, p = geo.attributes.position, col = geo.attributes.color.array, ox = this.ox, oz = this.oz; let t = 0, n = 0;
    this.mesh.position.set(ox, 0, oz);
    const on = (i, j) => i >= 0 && j >= 0 && i < NF && j < NF && used[(j / SUB | 0) * NV + (i / SUB | 0)];
    // Bare området der feltet er i bruk, regnes og tegnes.
    let a0 = NV, a1 = -1, b0 = NV, b1 = -1; for (let b = 0; b < NV; b++) for (let a = 0; a < NV; a++) if (used[b * NV + a]) { if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
    const i0 = a0 * SUB, i1 = Math.min(NF, (a1 + 1) * SUB), j0 = b0 * SUB, j1 = Math.min(NF, (b1 + 1) * SUB);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let s = 0, w = 0, l = 0, o = 0, gv = 0, hs = 0;
      for (let b = j - 1; b <= j; b++) for (let a = i - 1; a <= i; a++) { if (!on(a, b)) continue; const q = b * NF + a; s += g[q] + c[q] + h[q]; l += lo[q]; o += this.ore[q] * h[q]; gv += this.gr[q] * h[q]; hs += h[q]; w++; }
      if (!w) continue;
      const k = j * row + i; p.setY(k, s / w + .015); shade(col, k * 3, l / w / 255, hs > 0 ? o / hs : 0, hs > 0 ? gv / hs : 0, .85 + .3 * hash(this.kx * SUB + i, this.kz * SUB + j));
    }
    const idx = this.idx;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { if (!on(i, j)) continue; const a = j * row + i, b = a + 1, d0 = a + row, d = d0 + 1; idx[t++] = a; idx[t++] = d0; idx[t++] = b; idx[t++] = b; idx[t++] = d0; idx[t++] = d; }
    geo.index.needsUpdate = true; geo.setDrawRange(0, t); this.mesh.visible = t > 0; p.needsUpdate = geo.attributes.color.needsUpdate = true; if (t) normals(geo, row, i0, i1, j0, j1);
    for (let k = 0; k < SHARDS; k++) {
      if (!this.live[k]) continue;
      const i = this.cell(this.px[k], this.pz[k]); if (i < 0 || lo[i] < 60) continue;
      const big = hash(k, 2), s = big > .93 ? .09 + big * .1 : .022 + hash(k, 4) * .05, sh = .7 + .6 * hash(k, 6), a = this.pa[k];
      E.set(Math.sin(a) * .9, a * 1.7, Math.cos(a * .8) * .9);
      this.shards.setMatrixAt(n, M.compose(V.set(this.px[k] - ox, g[i] + c[i] + h[i] + s * .25, this.pz[k] - oz), Q.setFromEuler(E), S.setScalar(s)));
      this.shards.setColorAt(n++, hash(k, 8) < this.ore[i] ? C.setRGB(.06 * sh, .22 * sh, .8 * sh) : C.setRGB(.5 * sh, .22 * sh, .11 * sh));
    }
    this.shards.count = n; this.shards.instanceMatrix.needsUpdate = true; if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;
  }
}
