// Spor etter hjul og belter: et bånd av firkanter som legges på bakken bak hvert hjul og blekner etter et par minutter.
import * as THREE from 'three';

const MAX = 6000, LIFE = 160, STEP = .3;
export class Marks {
  constructor(scene, terrain) {
    this.t = terrain; terrain.marks = this; this.n = 0; this.time = { value: 0 };
    const g = new THREE.BufferGeometry(), attr = (name, size, fill) => {
      const a = new THREE.BufferAttribute(new Float32Array(MAX * 4 * size), size).setUsage(THREE.DynamicDrawUsage);
      if (fill) for (let i = 0; i < a.count; i++) a.setXYZ(i, ...fill);
      g.setAttribute(name, a); return a;
    };
    this.attrs = [attr('position', 3), attr('uv', 2), attr('mk', 3)]; attr('normal', 3, [0, 1, 0]);
    const idx = new Uint32Array(MAX * 6);
    for (let k = 0; k < MAX; k++) idx.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 2, k * 4 + 1, k * 4 + 3], k * 6);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.MeshLambertMaterial({ color: 0x2b170c, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    mat.onBeforeCompile = s => {
      s.uniforms.uNow = this.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 mk;varying vec3 vMk;varying vec2 vMuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMk=mk;vMuv=uv;');
      // mk: styrke, tidspunktet sporet ble satt, og 1 for belte (tverrstriper) eller 0 for dekk (fiskebein).
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNow;varying vec3 vMk;varying vec2 vMuv;').replace('#include <color_fragment>', `#include <color_fragment>
        float tread=vMk.z>.5?smoothstep(.3,.45,abs(fract(vMuv.y*3.3)-.5)):smoothstep(.2,.35,abs(fract(vMuv.y*2.6+abs(vMuv.x-.5)*1.8)-.5));
        float edge=smoothstep(0.,.14,vMuv.x)*smoothstep(1.,.86,vMuv.x);
        diffuseColor.a=vMk.x*(.4+.6*tread)*edge*(1.-smoothstep(${LIFE * .5}.,${LIFE}.,uNow-vMk.y));`);
    };
    const m = this.mesh = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 1; scene.add(m);
  }
  // Fjerner sporene i de grove rutene i settet. Bakken under dem er endret, og de ville hengt i lufta.
  wipe(cells) {
    const P = this.attrs[0].array, K = this.attrs[2]; let any = false;
    for (let k = 0, n = Math.min(this.n, MAX); k < n; k++) { if (!K.array[k * 12]) continue; for (let i = 0; i < 4; i++) if (cells.has(this.t.index(P[k * 12 + i * 3], P[k * 12 + i * 3 + 2]))) { for (let e = 0; e < 4; e++) K.array[k * 12 + e * 3] = 0; any = true; break; } }
    if (any) { K.clearUpdateRanges(); K.needsUpdate = true; }
  }
  // Kalles for hvert hjul hver gang maskinen flytter seg. w.mark er sporbredden, w.kind er 1 for belter.
  stamp(w, strength) {
    const m = w.mk ??= { on: false, has: false, x: 0, z: 0, d: 0, lx: 0, lz: 0, l: null, r: null };
    if (!w.N || this.t.held?.(this.t.index(w.P.x, w.P.z))) { m.on = false; return; }     // ingen spor på jord som er skåret eller skjøvet
    const x = w.P.x, z = w.P.z, dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz);
    if (!m.on || d > 2.5) { Object.assign(m, { on: true, has: false, x, z }); return; }   // nytt spor: første punkt gir bare retningen
    if (d < STEP) return;
    const hw = w.mark / 2, t = this.t; let lx = -dz / d * hw, lz = dx / d * hw;
    if (m.has && lx * m.lx + lz * m.lz < 0) { lx = -lx; lz = -lz; }                       // maskinen snudde kjøreretning
    const L = [x + lx, t.sample(x + lx, z + lz) + .04, z + lz], R = [x - lx, t.sample(x - lx, z - lz) + .04, z - lz];
    if (m.has) {
      const k = this.n++ % MAX, [P, U, K] = this.attrs, now = this.time.value;
      P.array.set([...m.l, ...m.r, ...L, ...R], k * 12);
      U.array.set([0, m.d, 1, m.d, 0, m.d + d, 1, m.d + d], k * 8);
      for (let i = 0; i < 4; i++) K.array.set([strength, now, w.kind ? 1 : 0], k * 12 + i * 3);
      for (const a of this.attrs) { a.addUpdateRange(k * 4 * a.itemSize, 4 * a.itemSize); a.needsUpdate = true; }
    }
    Object.assign(m, { has: true, x, z, lx, lz, l: L, r: R, d: m.d + d });
  }
}
