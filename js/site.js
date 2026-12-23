// Faste bygg: mottaket, gruslageret og hustomten.
import * as THREE from 'three';
import { DEPOT, GRAVEL, PLOT } from './world.js';

const std = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .85, flatShading: true, ...o });
export const SHED = { x: DEPOT.x - 13, z: DEPOT.z - 2, r: 7 };

function sign(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#1b52c4'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#fff'; g.font = '700 74px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .45, roughness: .6 });
}
export function buildSite(scene, terrain) {
  const g = new THREE.Group(), steel = std(0x5d6468, { metalness: .4, roughness: .5 }), conc = std(0xa7a39a), red = std(0xc2452f), roof = std(0x6b7076);
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), y = 4, X = DEPOT.x, Z = DEPOT.z;
  add(new THREE.CylinderGeometry(DEPOT.r + 1, DEPOT.r + 1.4, .5, 40), conc, X, y - .2, Z);
  add(new THREE.CylinderGeometry(DEPOT.r - 1, DEPOT.r - 1, .1, 40), std(0x17191b), X, y + .06, Z);
  for (let k = -4; k <= 4; k++) { const l = 2 * Math.sqrt(25 - k * k * 1.2); add(B(l, .1, .16), steel, X, y + .14, Z + k * 1.05); add(B(.1, .08, l), steel, X + k * 1.05, y + .12, Z); }
  // Knuseverk med transportbånd bort fra risten
  add(B(6, 6.5, 8), red, SHED.x, y + 3.2, SHED.z); add(B(6.6, .3, 4.8), roof, SHED.x, y + 7.2, SHED.z - 2.1, .36); add(B(6.6, .3, 4.8), roof, SHED.x, y + 7.2, SHED.z + 2.1, -.36);
  add(B(6, 1.7, 1.7), red, SHED.x, y + 6.55, SHED.z, Math.PI / 4);
  add(B(.1, 1, 4), sign('MOTTAK'), SHED.x + 3.08, y + 4.6, SHED.z);
  for (const s of [-2.6, 2.6]) add(B(.12, 2, 1.4), std(0xe8e2d2), SHED.x + 3.05, y + 2.4, SHED.z + s);
  add(B(9, .35, 1.3), std(0x24272a), X - 7, y + 1.7, Z, 0, 0, -.38); for (const s of [-.7, .7]) add(B(9, .25, .1), steel, X - 7, y + 1.95, Z + s, 0, 0, -.38);
  // Gruslager
  for (const [dx, dz, w, d] of [[0, 5, 11, .5], [5.3, 1.5, .5, 7], [-5.3, 1.5, .5, 7]]) add(B(w, 2.2, d), conc, GRAVEL.x + dx, y + 1, GRAVEL.z + dz + 4);
  const p = new THREE.ConeGeometry(4.6, 3.2, 14, 3), q = p.attributes.position;
  for (let i = 0; i < q.count; i++) q.setY(i, q.getY(i) + Math.sin(i * 5.1) * .16);
  p.computeVertexNormals(); add(p, std(0x86857f), GRAVEL.x, y + 1.3, GRAVEL.z + 4.5);
  add(B(3.4, .9, .12), sign('GRUS'), GRAVEL.x - 7.8, y + 2.6, GRAVEL.z + 5.4); add(B(.15, 3, .15), steel, GRAVEL.x - 7.8, y + 1.3, GRAVEL.z + 5.5);
  // Stikker rundt hustomten viser riktig nivå
  const level = terrain.first[terrain.index(PLOT.x, PLOT.z)], h = PLOT.half, tape = std(0xff5a2a);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { add(B(.12, 5, .12), std(0xd9b98a), PLOT.x + a * h, level + .5, PLOT.z + b * h); add(B(.2, .3, .2), tape, PLOT.x + a * h, level + 2.6, PLOT.z + b * h); }
  const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new THREE.Vector3(PLOT.x + a * h, level + .06, PLOT.z + b * h))), new THREE.LineBasicMaterial({ color: 0xff5a2a, depthTest: false, transparent: true, opacity: .75 }));
  g.add(ring); scene.add(g);
  return { level };
}
