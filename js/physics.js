// Stive legemer og hjulkontakt. Alt regnes i meter, kilo og sekunder.
import * as THREE from 'three';
import { clamp } from './world.js';

export const GRAV = 9.81;
const r = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3();

export class Body {
  constructor(mass, w, h, l) {
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.inv = new THREE.Quaternion();
    this.vel = new THREE.Vector3(); this.ang = new THREE.Vector3(); this.invI = new THREE.Vector3();
    this.box = [w, h, l]; this.setMass(mass);
  }
  setMass(m) {
    const [w, h, l] = this.box; this.mass = m; this.invMass = 1 / m;
    this.invI.set(12 / (m * (h * h + l * l)), 12 / (m * (w * w + l * l)), 12 / (m * (w * w + h * h)));
  }
  toWorld(local, out) { return out.copy(local).applyQuaternion(this.quat).add(this.pos); }
  dir(local, out) { return out.copy(local).applyQuaternion(this.quat); }
  velAt(p, out) { r.subVectors(p, this.pos); return out.crossVectors(this.ang, r).add(this.vel); }
  spin(v) { return v.applyQuaternion(this.inv).multiply(this.invI).applyQuaternion(this.quat); }
  // Et støt med størrelse mag langs dir i punktet p.
  impulse(dir, mag, p) {
    this.vel.addScaledVector(dir, mag * this.invMass);
    r.subVectors(p, this.pos); t1.crossVectors(r, dir).multiplyScalar(mag); this.ang.add(this.spin(t1));
  }
  // Hvor tungt legemet «føles» når det dyttes langs u i punktet p.
  effMass(p, u) {
    r.subVectors(p, this.pos); t1.crossVectors(r, u); this.spin(t1); t2.crossVectors(t1, r);
    return 1 / (this.invMass + t2.dot(u));
  }
  integrate(h) {
    this.pos.addScaledVector(this.vel, h);
    const q = this.quat, w = this.ang, hx = w.x * h * .5, hy = w.y * h * .5, hz = w.z * h * .5, x = q.x, y = q.y, z = q.z, s = q.w;
    q.x += hx * s + hy * z - hz * y; q.y += hy * s + hz * x - hx * z; q.z += hz * s + hx * y - hy * x; q.w -= hx * x + hy * y + hz * z;
    q.normalize(); this.inv.copy(q).invert();
    this.ang.multiplyScalar(1 - .4 * h);
  }
}

const UP = new THREE.Vector3(0, 1, 0), up = new THREE.Vector3(), A = new THREE.Vector3(), P = new THREE.Vector3();
const vp = new THREE.Vector3(), f = new THREE.Vector3(), s = new THREE.Vector3(), nn = new THREE.Vector3();

// Ett tidssteg for et kjøretøy: tyngde, fjæring, drivkraft, brems og sidegrep for hvert hjul.
export function stepVehicle(v, h, t) {
  const B = v.body;
  B.vel.y -= GRAV * h;
  B.dir(UP, up); if (v.wheels[0]?.pad) { B.dir(f.set(0, 0, 1), f); const l = Math.hypot(f.x, f.z) || 1; f.x /= l; f.z /= l; }
  for (const w of v.wheels) {
    w.N = 0; w.slipping = false;
    if (up.y < .3) { w.len = w.rest; continue; }            // ligger for skjevt til at hjulene bærer
    B.toWorld(w.at, A);
    // Avstand langs fjæra ned til bakkeplanet under hjulet.
    let len = w.len; const un = Math.max(.3, up.dot(w.n));
    // Et belte er stivt og tungt. Det løftes og senkes rolig etter bakken under seg, og aldri i rykk. slow er hvor tregt, i sekunder.
    if (w.pad) { const d = len + w.r, raw = t.bridge(A.x - up.x * d, A.z - up.z * d, f.x, f.z, w.pad[0], w.pad[1]); if (w.gy == null || Math.abs(raw - w.gy) > 2.5) w.gy = raw; const e = (raw - w.gy) * (1 - Math.exp(-h / w.slow)); w.gv = (w.gv ?? 0) + (e / h - (w.gv ?? 0)) * (1 - Math.exp(-h / .08)); w.gy += w.gv * h; }
    for (let k = 0; k < 2; k++) {
      const d = len + w.r, x = A.x - up.x * d, z = A.z - up.z * d;
      len = ((A.x - x) * w.n.x + (A.y - (w.pad ? w.gy : t.top(x, z))) * w.n.y + (A.z - z) * w.n.z) / un - w.r;
    }
    if (len >= w.rest) { w.len = w.rest; w.n.set(0, 1, 0); continue; }   // hjulet henger i lufta
    const raw = len; len = w.len = Math.max(len, w.min);
    P.copy(A).addScaledVector(up, -(len + w.r));
    t.normal(P.x, P.z, w.n);
    // prog gjør fjæra stivere jo mer den trykkes sammen: myk for en tom maskin, men full last slår ikke i bunn.
    const x = w.rest - len; let N = w.k * x * (1 + (w.prog ?? 0) * (x / w.rest) ** 2) - w.c * B.velAt(P, vp).dot(w.n);
    if (raw < w.min) N += w.k * 3 * Math.min(.3, w.min - raw);            // fjæra har slått i bunn
    N = clamp(N, 0, w.maxN);
    if (!N) continue;
    w.N = N; w.P.copy(P); w.jf = w.jl = 0;
    B.impulse(w.n, N * h, P);
  }
  // Friksjon løses i tre runder, så maskinen står helt stille i bakke når den bremser.
  for (let it = 0; it < 3; it++) for (const w of v.wheels) {
    if (!w.N) continue;
    B.dir(f.set(Math.sin(w.steer), 0, Math.cos(w.steer)), f); f.addScaledVector(w.n, -f.dot(w.n)).normalize();
    s.crossVectors(w.n, f);
    B.velAt(w.P, vp); const vf = vp.dot(f), vl = vp.dot(s), lim = w.grip * w.N * h;
    let jl = w.jl - vl * B.effMass(w.P, s), jf = w.jf;
    if (it === 0) {
      w.vf = vf; w.braking = Math.abs(w.thr) < .05 || (!w.servo && vf * w.thr < -.4);
      // Belter styres mot en ønsket fart på hver side, hjul får kraft som avtar mot toppfart.
      if (w.servo && !w.braking) jf += w.fmax * clamp((w.thr * w.vmax - vf) / (.2 * w.vmax), -1, 1) * h;
      else if (!w.braking) {
        // Motoren har begrenset effekt: full trekkraft bare i lav fart, og mindre jo fortere det går. Slik bremser bakker og bløt mark en tung maskin.
        let F = w.fmax * clamp(1 - vf * Math.sign(w.thr) / w.vmax, 0, 1);
        if (w.pmax) F = Math.min(F, w.pmax / Math.max(Math.abs(vf), 1.2));
        jf += w.thr * F * h;
      }
      jf -= Math.sign(vf) * Math.min(Math.abs(vf) * B.effMass(w.P, f) * .3, w.rr * w.N * h);   // rullemotstand
    }
    if (w.braking) jf -= vf * B.effMass(w.P, f) * w.brake;
    // Grepet brukes først til drift og brems. Det som er igjen holder imot sidelengs, så spinnende hjul sklir lett ut.
    const maxF = lim * w.muF;
    if (Math.abs(jf) > maxF) { jf = Math.sign(jf) * maxF; w.slipping = true; }
    // Belter har kammer og dekk har grove knaster, så det meste av sidegrepet er igjen også når maskinen drar for fullt.
    const maxL = lim * w.muL * Math.max(w.servo ? .85 : .7, Math.sqrt(1 - (jf / maxF) ** 2));
    jl = clamp(jl, -maxL, maxL);
    B.impulse(f, jf - w.jf, w.P); B.impulse(s, jl - w.jl, w.P);
    w.jf = jf; w.jl = jl;
  }
  // Skroget tar nedi når hjulene ikke rekker bakken.
  let hit = false;
  for (const hp of v.hull) {
    B.toWorld(hp, P); const pen = t.top(P.x, P.z) - P.y - (v.wheels[0]?.pad ? .45 : 0);      // buken på en beltemaskin skyver løs jord unna, den løftes ikke av den
    if (pen <= 0) continue;
    hit = true; t.normal(P.x, P.z, nn); B.velAt(P, vp);
    const vn = vp.dot(nn), N = clamp(v.hullK * pen - v.hullC * vn, 0, B.mass * GRAV * 1.5);
    B.impulse(nn, N * h, P);
    vp.addScaledVector(nn, -vn); const sp = vp.length();
    if (sp > 1e-3) B.impulse(vp.multiplyScalar(-1 / sp), Math.min(sp * B.mass * .1, .7 * N * h), P);
  }
  if (hit) B.ang.multiplyScalar(1 - 3 * h);                 // skrog mot bakken demper rulling
  B.integrate(h);
}
