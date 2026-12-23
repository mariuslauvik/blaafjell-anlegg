// Ferdige maskinmodeller med bevegelige deler. Hver rigg tar imot tilstanden fra spillet (styring, tipp, fart, skjær) og stiller delene deretter.
// Modulen vet ingenting om fysikken. Den bare viser det spillet allerede regner ut.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const A = new THREE.Vector3(), Bv = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
export async function loadModel(url) {
  const [g, rig] = await Promise.all([new GLTFLoader().loadAsync(url), fetch(url.replace(/\.glb$/, '.rigg.json')).then(r => r.ok ? r.json() : {}).catch(() => ({}))]), parts = {};
  g.scene.traverse(o => { parts[o.name] = o; if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return { scene: g.scene, parts, rig };
}
// En hydraulikksylinder: hylsa sitter i den ene enden og stempelet i den andre, og begge peker alltid mot hverandre.
class Ram {
  constructor(root, a, b, barrel, shaft) {
    root.updateWorldMatrix(true, true); Object.assign(this, { a, b, items: [[barrel, a], [shaft, b]].filter(x => x[0]).map(([node, at]) => ({ node, at, q0: node.getWorldQuaternion(new THREE.Quaternion()) })) });
    this.d0 = b.getWorldPosition(new THREE.Vector3()).sub(a.getWorldPosition(new THREE.Vector3())).normalize(); this.root = root; this.r0 = root.getWorldQuaternion(new THREE.Quaternion());
  }
  update() {
    this.a.getWorldPosition(A); this.b.getWorldPosition(Bv); D.copy(Bv).sub(A).normalize();
    // Retningen i hvile følger maskinen når den svinger og vipper, og dreies så til dagens retning.
    this.root.getWorldQuaternion(Q2).multiply(Q.copy(this.r0).invert()); const rest = A.copy(this.d0).applyQuaternion(Q2); Q.setFromUnitVectors(rest, D).multiply(Q2);
    for (const it of this.items) {
      const p = it.node.parent; it.at.getWorldPosition(Bv); p.worldToLocal(Bv); it.node.position.copy(Bv);
      it.node.quaternion.copy(p.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(Q).multiply(it.q0);
    }
  }
}

// Leddumper. state: steer (radianer, + mot venstre), tilt (0–1), spin (hjulvinkler, seks tall: foran v/h, midt v/h, bak v/h)
export class DumperRig {
  constructor({ scene, parts, rig }) {
    Object.assign(this, { scene, p: parts }); scene.updateWorldMatrix(true, true);
    for (const k of ['wheel_fl', 'wheel_fr']) parts.front.attach(parts[k]);                    // framhjulene følger forvogna når den svinger
    this.wheels = ['wheel_fl', 'wheel_fr', 'wheel_ml', 'wheel_mr', 'wheel_rl', 'wheel_rr'].map(k => parts[k]);
    this.rams = (rig.cylinders ?? []).map(c => new Ram(scene, parts[c.base], parts[c.end], parts[c.barrel], parts[c.shaft]));
    this.maxTilt = 60 * Math.PI / 180;
  }
  update(s) {
    this.p.front.rotation.y = s.steer ?? 0; this.p.bed.rotation.x = -(s.tilt ?? 0) * this.maxTilt; this.p.tailgate.rotation.x = (s.tilt ?? 0) * 1.1;
    this.wheels.forEach((w, i) => { w.rotation.x = s.spin?.[i] ?? 0; });
    this.scene.updateWorldMatrix(true, true); for (const r of this.rams) r.update();
  }
}

// Bulldoser. state: left og right (meter hvert belte har gått), lift (grader, −10 til 20), angle (grader, ±21), tilt (grader, ±8)
export class DozerRig {
  constructor({ scene, parts, rig }) {
    Object.assign(this, { scene, p: parts, rig }); scene.updateWorldMatrix(true, true);
    // Beltebanen som en lukket linje, med avstand langs banen til hvert punkt.
    const pts = rig.path, n = pts.length; this.pts = pts; this.acc = [0];
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; this.acc.push(this.acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    this.len = this.acc[n]; this.pads = rig.tracks.map(t => ({ node: parts[t.node], side: t.side, phase: t.phase, y: parts[t.node].position.y }));
    // Hjul og ruller: radien er avstanden fra navet til beltebanen.
    this.wheels = Object.keys(parts).filter(k => /^wheel_(left|right)_/.test(k)).map(k => { const w = parts[k]; let r = 9; for (const q of pts) r = Math.min(r, Math.hypot(q[0] - w.position.x, q[1] - w.position.z)); return { node: w, left: k.includes('left'), r: Math.max(.12, r) }; });
    this.rams = rig.cylinders.map(c => new Ram(scene, parts[c.base], parts[c.end], parts[c.barrel], parts[c.shaft]));
  }
  at(s, out) {
    s = ((s % this.len) + this.len) % this.len; let i = 0; while (this.acc[i + 1] < s) i++;
    const a = this.pts[i], b = this.pts[(i + 1) % this.pts.length], k = (s - this.acc[i]) / (this.acc[i + 1] - this.acc[i] || 1);
    out.x = a[0] + (b[0] - a[0]) * k; out.z = a[1] + (b[1] - a[1]) * k; return -Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  update(s) {
    for (const pad of this.pads) { const ang = this.at(pad.phase + (pad.side > 0 ? s.left ?? 0 : s.right ?? 0), pad.node.position); pad.node.position.y = pad.y; pad.node.rotation.set(0, ang, 0); }
    for (const w of this.wheels) w.node.rotation.y = (w.left ? s.left ?? 0 : s.right ?? 0) / w.r;
    const rad = Math.PI / 180; this.p.d5_frame.rotation.y = -(s.lift ?? 0) * rad; this.p.d5_yaw.rotation.z = (s.angle ?? 0) * rad; this.p.d5_blade.rotation.x = (s.tilt ?? 0) * rad;
    this.scene.updateWorldMatrix(true, true); for (const r of this.rams) r.update();
  }
}
