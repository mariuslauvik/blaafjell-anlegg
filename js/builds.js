// Byggeprosjektene i terrenget: stikker og bånd som viser tomta, og selve bygget som reiser seg når materialene er levert.
import * as THREE from 'three';
import { SITES } from './progress.js';

const std = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...o });
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function add(g, geo, m, x, y, z, ry = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; g.add(o); return o; }
// Saltak: et trekantet prisme langs z.
function roof(w, h, d) { const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [0, h]].map(p => new THREE.Vector2(...p))); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2); }
const MAKE = {
  house(g) {
    const wall = std(0xe9e1d2), red = std(0x8c2f24), dark = std(0x2b2f33), conc = std(0xa7a39a);
    add(g, B(9, .4, 7), conc, 0, .2, 0); add(g, B(8, 3, 6), wall, 0, 1.9, 0); add(g, roof(8.8, 2.4, 6.8), red, 0, 3.4, 0);
    add(g, B(1.1, 2.1, .1), dark, -1.5, 1.45, 3.02); for (const x of [1, 2.8, -3.2]) add(g, B(1.1, 1.1, .1), std(0x9fc4d8, { roughness: .2 }), x, 2.1, 3.02);
    add(g, B(.7, 2.2, .7), std(0x6d655c), 2.2, 5.0, -1);
  },
  workshop(g) {
    const wall = std(0x4f6b7a), dark = std(0x23272b), conc = std(0xa7a39a);
    add(g, B(12, .4, 10), conc, 0, .2, 0); add(g, B(11, 4.2, 9), wall, 0, 2.5, 0); add(g, B(11.6, .3, 9.6), dark, 0, 4.75, 0);
    for (const x of [-3, 3]) add(g, B(4, 3.4, .1), dark, x, 2.1, 4.52); add(g, B(4, .8, .1), std(0xf6b91c), 0, 4.0, 4.53);
  },
  crusher(g) {
    const yel = std(0xe9a20a), steel = std(0x5d6468, { metalness: .4 }), conc = std(0xa7a39a), grey = std(0x86857f);
    add(g, B(10, .4, 9), conc, 0, .2, 0); add(g, new THREE.CylinderGeometry(2.6, .9, 2.6, 4), yel, -2, 5.2, 0, Math.PI / 4);
    for (const [x, z] of [[-3.6, -1.6], [-.4, -1.6], [-3.6, 1.6], [-.4, 1.6]]) add(g, B(.3, 3.9, .3), steel, x, 2.3, z);
    add(g, B(2.4, 1.6, 2.2), steel, -2, 3.2, 0); const belt = add(g, B(7, .3, 1.2), steel, 2.2, 2.6, 0); belt.rotation.z = .42;
    add(g, new THREE.ConeGeometry(2.4, 2.4, 12), grey, 5.2, 1.5, 0);
  },
  smelter(g) {
    const wall = std(0x7a4a3a), dark = std(0x23272b), conc = std(0xa7a39a), brick = std(0x6b5a52);
    add(g, B(14, .4, 11), conc, 0, .2, 0); add(g, B(12, 5, 9), wall, 0, 2.9, 0); add(g, B(12.6, .3, 9.6), dark, 0, 5.55, 0);
    for (const x of [-3.5, 3.5]) add(g, new THREE.CylinderGeometry(.75, .95, 11, 14), brick, x, 5.9, -2.5);
    add(g, B(3, 2.6, .1), new THREE.MeshStandardMaterial({ color: 0xff7a22, emissive: 0xff5a10, emissiveIntensity: 1.6 }), 0, 1.7, 4.52);
  },
  washer(g) {
    const steel = std(0x7d868c, { metalness: .5, roughness: .5 }), blue = std(0x3f6f8f), conc = std(0xa7a39a), yel = std(0xe9a20a);
    add(g, B(12, .4, 10), conc, 0, .2, 0);
    for (const x of [-3.4, -.4]) add(g, new THREE.CylinderGeometry(1.5, 1.5, 4.2, 18), blue, x, 2.5, -2.2);
    const drum = add(g, new THREE.CylinderGeometry(1.1, 1.1, 5.5, 16), steel, 1.2, 3.0, 2.0); drum.rotation.set(0, 0, 1.36);
    for (const [x, z] of [[-1.2, 1.2], [3.4, 1.2], [-1.2, 2.8], [3.4, 2.8]]) add(g, B(.25, 2.6, .25), yel, x, 1.7, z);
    add(g, new THREE.ConeGeometry(1.8, 1.8, 12), std(0x2c4a7a), 4.6, 1.3, -2.4);
  },
  hall(g) {
    const wall = std(0x55695a), dark = std(0x23272b), conc = std(0xa7a39a);
    add(g, B(15, .4, 12), conc, 0, .2, 0); add(g, B(14, 4.6, 11), wall, 0, 2.7, 0);
    const arch = add(g, new THREE.CylinderGeometry(7, 7, 11, 20, 1, false, 0, Math.PI), std(0x8a9197, { metalness: .5, roughness: .5 }), 0, 5, 0); arch.rotation.set(Math.PI / 2, 0, Math.PI / 2); arch.scale.x = .28;
    for (const x of [-4.4, 0, 4.4]) add(g, B(3.6, 3.8, .1), dark, x, 2.3, 5.52);
  },
};

export class Builds {
  constructor(scene, terrain, world) {
    this.w = world; this.level = []; this.items = SITES.map(s => {
      const level = terrain.first[terrain.index(s.x, s.z)], h = s.half, mark = new THREE.Group(), tape = std(0xff5a2a);
      for (const a of [-1, 1]) for (const b of [-1, 1]) { add(mark, B(.12, 5, .12), std(0xd9b98a), s.x + a * h, level + .5, s.z + b * h); add(mark, B(.2, .3, .2), tape, s.x + a * h, level + 2.6, s.z + b * h); }
      mark.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new THREE.Vector3(s.x + a * h, level + .06, s.z + b * h))), new THREE.LineBasicMaterial({ color: 0xff5a2a, depthTest: false, transparent: true, opacity: .75 })));
      const house = new THREE.Group(); house.position.set(s.x, level, s.z); MAKE[s.id](house); house.visible = false;
      scene.add(mark, house); this.level.push(level);
      return { mark, house, solid: false };
    });
  }
  // Viser stikkene på tomta som er i arbeid, og lar bygget vokse opp mens det reises.
  update(progress) {
    this.items.forEach((it, i) => {
      const st = progress.sites[i], s = SITES[i];
      it.mark.visible = st.stage < 2 && i === progress.site;
      it.house.visible = st.stage >= 2;
      if (!it.house.visible) return;
      const k = st.stage === 2 ? Math.min(1, st.t / 25) : 1; it.house.scale.y = .02 + .98 * k * k * (3 - 2 * k);
      if (st.stage === 2 && Math.random() < .3) this.w.dust(s.x + (Math.random() - .5) * s.half * 2, this.level[i] + 1, s.z + (Math.random() - .5) * s.half * 2, 2.2);
      if (!it.solid) { it.solid = true; this.w.obstacles.push({ x: s.x, z: s.z, r: s.half * .75 }); }
    });
  }
}
