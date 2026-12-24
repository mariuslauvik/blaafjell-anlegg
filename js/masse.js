// Masse i en beholder (dumperkasse, skuffe): en flate med ekte volum som ligger på stålet i modellen.
// Beholderens form leses fra modellen selv, så det som holder massen, er nøyaktig det du ser. Det som ikke får plass, renner over kanten.
// Massen raser ut etter tyngdekrafta slik beholderen står akkurat nå, og siger når beholderen bremser, humper eller tipper.
import * as THREE from 'three';

const CELL = .08, V = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), C = new THREE.Color(), SC = new THREE.Vector3();
// Materialer: vekt i kg per m³ løs masse, rasvinkel i grader, og hvor godt massen kleber til stål (0–1).
export const MATERIALS = {
  jord: { kg: 1500, repose: 35, stick: .35, color: [.30, .125, .06] },
  grus: { kg: 1700, repose: 32, stick: .05, color: [.40, .40, .38] },
  malm: { kg: 2600, repose: 38, stick: .10, color: [.03, .13, .50] },
};
const KEYS = Object.keys(MATERIALS), TAN = KEYS.map(k => Math.tan(MATERIALS[k].repose * Math.PI / 180)), STICK = KEYS.map(k => MATERIALS[k].stick), NK = KEYS.length;

export class Masse {
  // node er beholderdelen i modellen (for eksempel kassa). gate er en del som kan åpnes, og som bare holder når den er lukket.
  constructor(node, { gate = null, skip = [], pebbles = 5000 } = {}) {
    this.node = node; node.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(node.matrixWorld).invert(), solid = [], door = [];
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), box = new THREE.Box3();
    node.traverse(o => {
      if (!o.isMesh) return;
      let p = o, under = null; while (p && p !== node) { if (p === gate) under = 'gate'; else if (skip.includes(p)) under = 'skip'; p = p.parent; }
      if (under === 'skip') return;
      const m = new THREE.Mesh(o.geometry, mat); m.applyMatrix4(M.multiplyMatrices(inv, o.matrixWorld)); m.updateMatrixWorld(true);
      (under === 'gate' ? door : solid).push(m); box.expandByObject(m);
    });
    // Rutenettet dekker beholderen sett ovenfra, med litt luft rundt så det finnes et «utenfor» massen kan renne ut i.
    this.x0 = box.min.x - CELL * 2; this.z0 = box.min.z - CELL * 2; this.nx = Math.ceil((box.max.x - box.min.x) / CELL) + 4; this.nz = Math.ceil((box.max.z - box.min.z) / CELL) + 4;
    const n = this.n = this.nx * this.nz, nx = this.nx, nz = this.nz, H = CELL / 2, A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
    // Høyeste stål i hver rute, sett ovenfra. Hver trekant tegnes rett inn i kartet, med fire målepunkter per rute.
    const probe = list => {
      const f = new Float32Array(n).fill(-1e3), sx = this.x0 + H / 2, sz = this.z0 + H / 2;
      for (const m of list) {
        const p = m.geometry.attributes.position, ix = m.geometry.index, count = ix ? ix.count : p.count;
        for (let t = 0; t < count; t += 3) {
          A.fromBufferAttribute(p, ix ? ix.getX(t) : t).applyMatrix4(m.matrixWorld); B.fromBufferAttribute(p, ix ? ix.getX(t + 1) : t + 1).applyMatrix4(m.matrixWorld); D.fromBufferAttribute(p, ix ? ix.getX(t + 2) : t + 2).applyMatrix4(m.matrixWorld);
          const det = (B.x - A.x) * (D.z - A.z) - (D.x - A.x) * (B.z - A.z); if (Math.abs(det) < 1e-12) continue;       // loddrett sett ovenfra
          const a0 = Math.max(0, Math.ceil((Math.min(A.x, B.x, D.x) - sx) / H)), a1 = Math.min(nx * 2 - 1, Math.floor((Math.max(A.x, B.x, D.x) - sx) / H));
          const b0 = Math.max(0, Math.ceil((Math.min(A.z, B.z, D.z) - sz) / H)), b1 = Math.min(nz * 2 - 1, Math.floor((Math.max(A.z, B.z, D.z) - sz) / H));
          for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
            const x = sx + a * H - A.x, z = sz + b * H - A.z, u = (x * (D.z - A.z) - (D.x - A.x) * z) / det, v = ((B.x - A.x) * z - x * (B.z - A.z)) / det;
            if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
            const y = A.y + u * (B.y - A.y) + v * (D.y - A.y), i = (b >> 1) * nx + (a >> 1); if (y > f[i]) f[i] = y;
          }
        }
      }
      return f;
    };
    this.open = probe(solid); this.shut = door.length ? probe([...solid, ...door]) : this.open; this.floor = this.shut;
    this.h = new Float32Array(n); this.mix = KEYS.map(() => new Float32Array(n)); this.spilled = []; this.dirty = true; this.time = 0; this.awake = true; this.restUp = new THREE.Vector3();
    this.capacity = this.level(this.shut); this.trim();
    this.build(node, pebbles);
  }
  // Hvor mye beholderen rommer strøken full: «vannstanden» som akkurat ikke renner over laveste kant.
  level(floor) {
    const { nx, nz, n } = this, L = new Float32Array(n).fill(Infinity), heap = [], push = (i, v) => {
      if (v >= L[i]) return; L[i] = v; let k = heap.push([v, i]) - 1;
      while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
    }, pop = () => {
      const first = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let k = 0; ;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[c], heap[k]] = [heap[k], heap[c]]; k = c; } }
      return first;
    };
    for (let i = 0; i < n; i++) { const x = i % nx, z = (i / nx) | 0; if (floor[i] < -900 || !x || !z || x === nx - 1 || z === nz - 1) push(i, floor[i]); }
    while (heap.length) {
      const [v, i] = pop(), x = i % nx; if (v > L[i]) continue;
      for (const j of [i - 1, i + 1, i - nx, i + nx]) { if (j < 0 || j >= n || Math.abs((j % nx) - x) > 1) continue; push(j, Math.max(L[i], floor[j])); }
    }
    this.water = L; let v = 0; for (let i = 0; i < n; i++) if (floor[i] > -900 && L[i] < Infinity) v += Math.max(0, L[i] - floor[i]);
    return v * CELL * CELL;
  }
  // Skiller innsiden fra hyller, armer og bjelker utenpå. Innsiden er bassenget pluss alt stål som heller ned i det.
  // Rutene rett utenfor (toppen av veggen) beholdes som kant. Alt lenger ut er «utenfor», og masse som kommer dit, faller av.
  trim() {
    const { nx, n, shut, open, water } = this, near = [1, -1, nx, -nx], all = [...near, nx + 1, nx - 1, 1 - nx, -nx - 1], seen = new Uint8Array(n); let main = [];
    for (let i = 0; i < n; i++) {
      if (seen[i] || !(shut[i] > -900 && water[i] - shut[i] > .01)) continue; const pool = [i]; seen[i] = 1;
      for (let k = 0; k < pool.length; k++) for (const d of near) { const j = pool[k] + d; if (!seen[j] && shut[j] > -900 && water[j] - shut[j] > .01) { seen[j] = 1; pool.push(j); } }
      if (pool.length > main.length) main = pool;
    }
    const inside = this.inside = new Uint8Array(n); for (const i of main) inside[i] = 1;
    for (const i of [...shut.keys()].filter(i => shut[i] > -900 && !inside[i]).sort((a, b) => shut[a] - shut[b])) {
      let low = shut[i] - 1e-4, to = -1; for (const d of near) if (shut[i + d] < low) { low = shut[i + d]; to = i + d; }
      if (to >= 0 && inside[to] === 1) inside[i] = 1;
    }
    for (let i = 0; i < n; i++) if (!inside[i] && shut[i] > -900 && all.some(d => inside[i + d] === 1)) inside[i] = 2;
    for (let i = 0; i < n; i++) if (!inside[i]) shut[i] = open[i] = -1e3;
  }
  get volume() { let v = 0; for (let i = 0; i < this.n; i++) v += this.h[i]; return v * CELL * CELL; }
  get kg() { let m = 0; for (let k = 0; k < KEYS.length; k++) { let s = 0; for (let i = 0; i < this.n; i++) s += this.h[i] * this.mix[k][i]; m += s * MATERIALS[KEYS[k]].kg; } return m * CELL * CELL; }
  index(x, z) { const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i; }
  // Legger vol m³ av et materiale ned på punktet (x, z) i beholderens egne mål. Treffer det utenfor, går det rett til bakken.
  add(x, z, vol, kind = 'jord', spread = .22) {
    const k = KEYS.indexOf(kind), cells = [], r = Math.ceil(spread / CELL);
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { if (di * di + dj * dj > r * r) continue; cells.push(this.index(x + di * CELL, z + dj * CELL)); }
    this.awake = true; const dh = vol / cells.length / (CELL * CELL);
    for (const i of cells) { if (i < 0 || this.floor[i] < -900) { this.spill(i, x, z, dh, k); continue; } this.put(i, dh, k); }
    this.dirty = true;
  }
  put(i, dh, k, from = -1) {
    const old = this.h[i], sum = old + dh; if (sum <= 0) return;
    for (let m = 0; m < KEYS.length; m++) { const f = from >= 0 ? this.mix[m][from] : +(m === k); this.mix[m][i] = (this.mix[m][i] * old + f * dh) / sum; }
    this.h[i] = sum;
  }
  spill(i, x, z, dh, k, from = -1) { const v = dh * CELL * CELL; let kind = KEYS[k]; if (from >= 0) { let best = 0; for (let m = 0; m < KEYS.length; m++) if (this.mix[m][from] > best) { best = this.mix[m][from]; kind = KEYS[m]; } } this.spilled.push({ x, z, v, kind }); }
  // Ett steg. up er «opp» sett fra beholderen (tyngdekraft pluss bremsing og støt), gateOpen om luka er åpen.
  // Returnerer det som rant ut siden sist, som en liste med punkt, volum og materiale, så spillet kan slippe det mot bakken.
  step(dt, up, gateOpen = false) {
    const { nx, nz, n, h, mix } = this, floor = gateOpen ? this.open : this.shut; this.time += dt;
    // Ligger alt i ro og kassa står som før, er det ingenting å regne på.
    if (floor !== this.floor || this.restUp.distanceToSquared(up) > 4e-4) this.awake = true;
    this.floor = floor; if (!this.awake) { const o = this.spilled; this.spilled = []; return o; }
    this.restUp.copy(up); this.awake = false;
    const ux = up.x, uy = Math.max(.2, up.y), uz = up.z, tilt = Math.acos(Math.min(1, up.y / Math.hypot(up.x, up.y, up.z)));
    // Mot stål holder massen igjen til det er bratt nok, og slipper så i ett sig.
    const slide = Math.min(1, Math.max(0, (tilt - .5) / .22)), hold = TAN.map((t, m) => t * (1 - slide * (1 - STICK[m])) * CELL), sx = CELL * ux, sz = CELL * uz;
    for (let pass = 0; pass < 3; pass++) for (let q = 0; q < n; q++) {
      const i = pass & 1 ? n - 1 - q : q, hi = h[i]; if (hi < 1e-4) continue;
      const x = i % nx, z = (i - x) / nx, top = (floor[i] + hi) * uy; let lim = 0; for (let m = 0; m < NK; m++) lim += mix[m][i] * hold[m];
      let best = lim, to = -2, dir = 0, d;
      if (x + 1 < nx && floor[i + 1] > -900) { d = top - (floor[i + 1] + h[i + 1]) * uy - sx; if (d > best) { best = d; to = i + 1; } } else { best = 1e3; to = -1; dir = 0; }
      if (to !== -1) { if (x > 0 && floor[i - 1] > -900) { d = top - (floor[i - 1] + h[i - 1]) * uy + sx; if (d > best) { best = d; to = i - 1; } } else { best = 1e3; to = -1; dir = 1; } }
      if (to !== -1) { if (z + 1 < nz && floor[i + nx] > -900) { d = top - (floor[i + nx] + h[i + nx]) * uy - sz; if (d > best) { best = d; to = i + nx; } } else { best = 1e3; to = -1; dir = 2; } }
      if (to !== -1) { if (z > 0 && floor[i - nx] > -900) { d = top - (floor[i - nx] + h[i - nx]) * uy + sz; if (d > best) { best = d; to = i - nx; } } else { best = 1e3; to = -1; dir = 3; } }
      if (to === -2) continue;
      const dh = to < 0 ? hi : Math.min(hi, (best - lim) * .45 / uy + 1e-4);
      h[i] = hi - dh; this.awake = this.dirty = true;
      if (to < 0) this.spill(-1, this.x0 + (x + .5 + (dir === 0) - (dir === 1)) * CELL, this.z0 + (z + .5 + (dir === 2) - (dir === 3)) * CELL, dh, 0, i); else this.put(to, dh, 0, i);
    }
    const out = this.spilled; this.spilled = []; return out;
  }
  // Tømmer alt ut der det ligger, for eksempel når maskinen har veltet.
  empty() {
    for (let i = 0; i < this.n; i++) if (this.h[i] > 1e-4) { const x = i % this.nx, z = (i - x) / this.nx; this.spill(-1, this.x0 + (x + .5) * CELL, this.z0 + (z + .5) * CELL, this.h[i], 0, i); this.h[i] = 0; }
    this.dirty = this.awake = true;
  }
  // Volumet av hvert materiale, i samme rekkefølge som MATERIALS.
  volumes() { return this.mix.map(m => { let s = 0; for (let i = 0; i < this.n; i++) s += this.h[i] * m[i]; return s * CELL * CELL; }); }
  clear() { this.h.fill(0); for (const m of this.mix) m.fill(0); this.dirty = this.awake = true; }
  /* Tegning */
  build(node, count) {
    const { nx, nz } = this, g = new THREE.PlaneGeometry(1, 1, nx, nz).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const k = j * (nx + 1) + i; p.setXYZ(k, this.x0 + i * CELL, 0, this.z0 + j * CELL); uv.setXY(k, i * CELL * .9, j * CELL * .9); }
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3), 3));
    // Bare rutene som har masse, tegnes. Slik følger flata formen på kassa, og det blir ingen firkantet ramme rundt.
    this.idx = new Uint32Array(nx * nz * 6); g.setIndex(new THREE.BufferAttribute(this.idx, 1)); g.setDrawRange(0, 0);
    const tex = soilTexture(); this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, bumpMap: tex, bumpScale: 2.2, roughness: 1, metalness: 0 }));
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; node.add(this.mesh);
    // Småstein strødd på overflata. De er bare tegnet, så tusenvis koster nesten ingenting.
    const rock = new THREE.IcosahedronGeometry(1, 0), rp = rock.attributes.position;
    for (let i = 0; i < rp.count; i++) { const k = .75 + .5 * Math.abs(Math.sin(rp.getX(i) * 12.9 + rp.getY(i) * 78.2 + rp.getZ(i) * 37.7)); rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k * .7, rp.getZ(i) * k); }
    rock.computeVertexNormals();
    this.rocks = new THREE.InstancedMesh(rock, new THREE.MeshStandardMaterial({ roughness: 1 }), count); this.rocks.castShadow = this.rocks.receiveShadow = true; this.rocks.frustumCulled = false; node.add(this.rocks);
    const rnd = s => { const x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x); };
    this.spots = Array.from({ length: count }, (_, i) => ({ x: this.x0 + rnd(i + 1) * nx * CELL, z: this.z0 + rnd(i + 7.3) * nz * CELL, s: rnd(i + 3.1) < .04 ? .07 + rnd(i + 9) * .07 : .015 + rnd(i + 5.7) * .03, a: rnd(i + 2.2) * 6.28, u: rnd(i + 4.4), b: .55 + rnd(i + 8.8) * .7 }));
    this.draw();
  }
  surface(x, z) { const i = this.index(x, z); return i < 0 || this.h[i] < .012 ? null : this.floor[i] + this.h[i]; }
  draw() {
    if (!this.dirty) return; this.dirty = false;
    const { nx, nz, h, floor } = this, row = nx + 1, has = this.has ??= new Uint8Array(row * (nz + 1)), p = this.mesh.geometry.attributes.position, col = this.mesh.geometry.attributes.color;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      let s = 0, w = 0, r = 0, g = 0, b = 0, lowest = 1e3;
      for (let b2 = j - 1; b2 <= j; b2++) for (let a = i - 1; a <= i; a++) {
        if (a < 0 || b2 < 0 || a >= nx || b2 >= nz) continue; const c = b2 * nx + a; if (floor[c] < -900) continue;
        lowest = Math.min(lowest, floor[c]); if (h[c] < .006) continue;
        s += floor[c] + h[c]; w++; for (let m = 0; m < KEYS.length; m++) { const f = this.mix[m][c], cc = MATERIALS[KEYS[m]].color; r += f * cc[0]; g += f * cc[1]; b += f * cc[2]; }
      }
      const k = j * row + i; has[k] = w ? 1 : 0; if (!w) p.setY(k, lowest);
      if (!w) continue;                                                      // ingen masse rundt dette punktet, og det tegnes heller ikke
      p.setY(k, s / w); col.setXYZ(k, r / w * 1.6, g / w * 1.6, b / w * 1.6);
    }
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const k = j * row + i; if (has[k]) continue; let s = 0, w = 0, r = 0, g = 0, b = 0;
      for (let b2 = Math.max(0, j - 1); b2 <= Math.min(nz, j + 1); b2++) for (let a = Math.max(0, i - 1); a <= Math.min(nx, i + 1); a++) { const c = b2 * row + a; if (has[c] !== 1) continue; s += p.getY(c); r += col.getX(c); g += col.getY(c); b += col.getZ(c); w++; }
      if (!w) { p.setY(k, 0); continue; }
      has[k] = 2; p.setY(k, Math.min(s / w, p.getY(k) - .02)); col.setXYZ(k, r / w, g / w, b / w);      // mot vegg: rett inn i stålet. I foten av haugen: ned under gulvet
    }
    let t = 0; const idx = this.idx;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const c0 = j * nx + i, a = j * row + i, b = a + 1, c = a + row, d = c + 1; if (h[c0] < .006 && (floor[c0] < -900 || !has[a] || !has[b] || !has[c] || !has[d])) continue;
      idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d;
    }
    idx.fill(0, t); this.mesh.geometry.index.needsUpdate = true; this.mesh.geometry.setDrawRange(0, t); this.mesh.visible = t > 0;
    p.needsUpdate = col.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
    this.spots.forEach((o, i) => {
      const y = this.surface(o.x, o.z); if (y === null) { this.rocks.setMatrixAt(i, M.makeScale(0, 0, 0)); return; }
      const c = this.index(o.x, o.z); let u = o.u, kind = KEYS[0]; for (let m = 0; m < KEYS.length; m++) { u -= this.mix[m][c]; if (u <= 0) { kind = KEYS[m]; break; } }
      this.rocks.setMatrixAt(i, M.compose(V.set(o.x, y + o.s * .25, o.z), o.q ??= new THREE.Quaternion().setFromEuler(new THREE.Euler(o.a, o.a * 2.1, o.a * .7)), SC.setScalar(o.s)));
      const cc = MATERIALS[kind].color; this.rocks.setColorAt(i, C.setRGB(cc[0] * 1.5 * o.b, cc[1] * 1.5 * o.b, cc[2] * 1.5 * o.b));
    });
    this.rocks.instanceMatrix.needsUpdate = true; if (this.rocks.instanceColor) this.rocks.instanceColor.needsUpdate = true;
  }
}

// Jordtekstur laget av støy i flere størrelser: gir både fargeflekker og kornete overflate.
export function soilTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), img = g.createImageData(S, S);
  const hsh = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const noise = (x, y, f, s) => { x *= f; y *= f; const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, w = (a, b) => hsh(((ix + a) % f + f) % f, ((iy + b) % f + f) % f, s), sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); return (w(0, 0) * (1 - sx) + w(1, 0) * sx) * (1 - sy) + (w(0, 1) * (1 - sx) + w(1, 1) * sx) * sy; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, n = noise(u, v, 6, 1) * .35 + noise(u, v, 18, 2) * .3 + noise(u, v, 48, 3) * .2 + hsh(x, y, 4) * .15, k = 255 * (.45 + .55 * n); img.data.set([k, k, k, 255], (y * S + x) * 4); }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
