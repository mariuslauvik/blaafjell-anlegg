// Lasteplanet har sitt eget lille høydekart, så massen blir liggende der den lander og sklir ut når planet tippes.
import * as THREE from 'three';
import { newMix } from './terrain.js';

const L = new THREE.Vector3(), DIRS = [[0, -1], [1, 0], [-1, 0], [0, 1]], TAN = .72, PV = .04;

export class Bed {
  constructor(group, map) {
    Object.assign(this, { g: group, nx: 8, nz: 14, wd: 2.5, ln: 4.6, wallH: .87, volume: 0, oreVolume: 0, dirty: true });
    const n = this.nx * this.nz; this.h = new Float32Array(n); this.ore = new Float32Array(n); this.gravel = new Float32Array(n);
    this.cx = this.wd / this.nx; this.cz = this.ln / this.nz; this.area = this.cx * this.cz;
    this.inv = new THREE.Matrix4(); this.grav = new THREE.Vector3(0, -1, 0); this.q = new THREE.Quaternion();
    this.out = Array.from({ length: this.nx + 2 }, newMix);       // bak per kolonne, så høyre og venstre side
    const geo = this.geo = new THREE.BufferGeometry(), vn = (this.nx + 1) * (this.nz + 1), uv = new Float32Array(vn * 2), idx = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vn * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vn * 3), 3));
    for (let j = 0; j <= this.nz; j++) for (let i = 0; i <= this.nx; i++) {
      const k = j * (this.nx + 1) + i; uv[k * 2] = i * this.cx * .4; uv[k * 2 + 1] = j * this.cz * .4;
      if (i < this.nx && j < this.nz) idx.push(k, k + this.nx + 1, k + 1, k + 1, k + this.nx + 1, k + this.nx + 2);
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 1 }));
    this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; group.add(this.mesh);
  }
  get frontH() { return this.wallH * 1.3; }
  // Kalles hver gang planet har flyttet seg.
  frame() {
    this.inv.copy(this.g.matrixWorld).invert();
    this.g.getWorldQuaternion(this.q); this.grav.set(0, -1, 0).applyQuaternion(this.q.invert());
  }
  add(k, dv, ore, gravel) {
    const dh = dv / this.area, old = this.h[k], sum = old + dh;
    this.ore[k] = (this.ore[k] * old + ore / dv * dh) / sum; this.gravel[k] = (this.gravel[k] * old + gravel / dv * dh) / sum;
    this.h[k] = sum; this.dirty = true;
  }
  // Fanger en klump som faller ned i planet.
  catch(x, y, z, v, ore, gravel) {
    L.set(x, y, z).applyMatrix4(this.inv);
    if (Math.abs(L.x) >= this.wd / 2 || L.z <= 0 || L.z >= this.ln) return false;
    const k = Math.floor(L.z / this.cz) * this.nx + Math.floor((L.x + this.wd / 2) / this.cx);
    if (L.y > this.h[k] + .06 || L.y < -.5) return false;
    this.add(k, v, ore, gravel); return true;
  }
  // Massen raser mot laveste nabo, sett i forhold til tyngdekraften. Åpen bakluke slipper den ut.
  relax(dt, open, emit) {
    const { nx, nz, cx, cz, h } = this, gx = this.grav.x, gz = this.grav.z, up = Math.max(.25, -this.grav.y), rate = Math.min(1, dt * 6);
    let moved = false;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, hk = h[k];
      if (hk < 2e-4) continue;
      const x = (i + .5) * cx - this.wd / 2, z = (j + .5) * cz, Hk = hk * up - x * gx - z * gz;
      let best = .004, to = -1, lim = hk, exit = -1;
      for (const [di, dj] of DIRS) {
        const ni = i + di, nj = j + dj, d = di ? cx : cz, base = -(x + di * cx) * gx - (z + dj * cz) * gz;
        if (ni >= 0 && ni < nx && nj >= 0 && nj < nz) {
          const n = nj * nx + ni, over = Hk - h[n] * up - base - TAN * d;
          if (over > best) { best = over; to = n; lim = hk; exit = -1; }
        } else {
          const wall = dj < 0 ? (open ? 0 : this.wallH) : dj > 0 ? this.frontH : this.wallH;
          if (hk <= wall) continue;
          const over = Hk - wall * up - base - (wall ? 0 : TAN * d * .5);
          if (over > best) { best = over; to = -2; lim = hk - wall; exit = dj < 0 ? i : nx + (dj > 0 ? +(i >= nx / 2) : +(di > 0)); }
        }
      }
      if (to === -1) continue;
      const dh = Math.min(lim, best * .3 / up, hk * rate + .004), o = this.ore[k], g = this.gravel[k];
      h[k] -= dh; moved = true;
      if (to >= 0) {
        const sum = h[to] + dh; this.ore[to] = (this.ore[to] * h[to] + o * dh) / sum; this.gravel[to] = (this.gravel[to] * h[to] + g * dh) / sum; h[to] = sum;
      } else { const m = this.out[exit], dv = dh * this.area; m.v += dv; m.ore += dv * o; m.gravel += dv * g; }
    }
    this.out.forEach((m, e) => {
      if (m.v < (moved ? PV : 1e-5)) return;
      const side = e - nx;                                        // 0 = høyre (−x), 1 = venstre (+x)
      if (side < 0) emit(m, L.set((e + .5) * cx - this.wd / 2, .15, -.15), 0, -1.3 + 2.5 * Math.min(0, gz));
      else emit(m, L.set((side ? 1 : -1) * (this.wd / 2 + .2), this.wallH + .1, this.ln * (.2 + .6 * Math.random())), side ? .8 : -.8, 0);
    });
    if (moved) this.dirty = true;
    let v = 0, o = 0;
    for (let k = 0; k < h.length; k++) { v += h[k]; o += h[k] * this.ore[k]; }
    this.volume = v * this.area; this.oreVolume = o * this.area;
  }
  draw() {
    if (!this.dirty) return;
    this.dirty = false; this.mesh.visible = this.volume > .01;
    const { nx, nz, h } = this, P = this.geo.attributes.position, C = this.geo.attributes.color;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      let n = 0, s = 0, o = 0, g = 0;
      for (let b = j - 1; b <= j; b++) for (let a = i - 1; a <= i; a++) {
        if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const k = b * nx + a; n++; s += h[k]; o += h[k] * this.ore[k]; g += h[k] * this.gravel[k];
      }
      const y = s / n, v = j * (nx + 1) + i, fo = s ? o / s : 0, fg = s ? g / s : 0, mix = (a, b, c) => (a + (b - a) * fo) * (1 - fg) + c * fg;
      P.setXYZ(v, i * this.cx - this.wd / 2, y < .004 ? -.09 : y, j * this.cz);
      C.setXYZ(v, mix(.36, .03, .42), mix(.15, .14, .42), mix(.07, .55, .40));
    }
    P.needsUpdate = C.needsUpdate = true; this.geo.computeVertexNormals();
  }
  save() { return { h: this.h.slice(), ore: this.ore.slice(), gravel: this.gravel.slice() }; }
  load(o) { for (const k of ['h', 'ore', 'gravel']) if (o?.[k]?.length === this[k].length) this[k].set(o[k]);
    let v = 0, ore = 0; for (let k = 0; k < this.h.length; k++) { v += this.h[k]; ore += this.ore[k]; }
    this.volume = v * this.area; this.oreVolume = ore * this.area; this.dirty = true; }
}
