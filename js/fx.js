// Effekter som bygger på partiklene i debris.js: støv og gnister ved graving, og dynamitt med krater, ild, røyk og trykkbølge.
import * as THREE from 'three';
import { newMix } from './terrain.js';

const rnd = () => Math.random() - .5, R = 4.6, DEPTH = 1.9;
export const CHARGE_PRICE = 1500;
export class Fx {
  constructor(world, scene, dust, debris) {
    Object.assign(this, { w: world, scene, dust, debris, charges: [] });
    // Lyset fra smellet finnes hele tiden med styrke null, så bildet ikke hakker når det tennes.
    this.flash = new THREE.PointLight(0xffb060, 0, 70, 1.5); scene.add(this.flash);
    this.geo = new THREE.CylinderGeometry(.07, .07, .45, 10);
  }
  // Skuffa river i bakken: støv i fargen til massen, og gnister når den skraper mot fjell.
  dig(p, vel, rock, ore) {
    const d = this.dust, tint = rock ? { r: .52, g: .51, b: .5 } : ore > .3 ? { r: .32, g: .42, b: .68 } : {};
    for (let k = 0; k < 2; k++) d.emit({ x: p.x + rnd(), y: p.y + .3, z: p.z + rnd(), vx: vel.x * .3 + rnd() * 1.6, vy: .7 + Math.random(), vz: vel.z * .3 + rnd() * 1.6, size: 1 + Math.random(), grow: 2.4, rate: .5, a: .24, ...tint });
    if (rock) for (let k = 0; k < 3; k++) d.emit({ x: p.x + rnd() * .6, y: p.y + .25, z: p.z + rnd() * .6, vx: rnd() * 7, vy: 2 + Math.random() * 4, vz: rnd() * 7, size: .1, grow: 0, rate: 2.2, r: 1, g: .72, b: .28, a: 1, add: 1, grav: 9.8 });
  }
  // big er en ladning som er boret ned: større og dypere krater.
  place(x, z, big = false) {
    const y = this.w.t.sample(x, z), mesh = new THREE.Mesh(this.geo, new THREE.MeshStandardMaterial({ color: 0xb31a12, emissive: 0xff2a10, roughness: .6 }));
    mesh.position.set(x, y + .22, z); mesh.castShadow = true; this.scene.add(mesh);
    this.charges.push({ x, y, z, left: 0, beep: 0, mesh, go: false, big });
  }
  // Tenner alle ladningene som er lagt ut. De går av etter tur med et lite mellomrom, slik en salve gjør.
  detonate() { let n = 0; for (const c of this.charges) if (!c.go) { c.go = true; c.left = .9 + n++ * .22; } return n;
  }
  // onTick kalles for hvert pip på lunta, onBoom når det smeller.
  update(dt, onTick, onBoom) {
    this.flash.intensity *= Math.exp(-dt * 8);
    this.charges = this.charges.filter(c => {
      c.beep -= dt;
      // En ladning som venter, blinker rolig. Når den er tent, piper og blinker den fort til det smeller.
      if (c.beep <= 0) { c.beep = c.go ? .12 : .8; if (c.go) onTick(c); c.on = !c.on; c.mesh.material.emissiveIntensity = c.on ? 3 : .2; }
      if (!c.go) return true;
      c.left -= dt; if (c.left > 0) return true;
      this.scene.remove(c.mesh); c.mesh.material.dispose(); onBoom(c, this.explode(c)); return false;
    });
  }
  explode(c) {
    const w = this.w, t = w.t, mix = newMix(), d = this.dust, R = c.big ? 6.4 : 4.6, DEPTH = c.big ? 3.1 : 1.9;
    // Krateret: dypest i midten. Fjell knuses like lett som jord, og alt som tas ut, kastes eller legges i en voll rundt.
    t.each(c.x, c.z, R, (i, dist) => {
      const cut = DEPTH * (1 - (dist / R) ** 2); if (cut < .02) return;
      const loose = Math.min(cut, t.loose[i]);
      t.take(i, t.soil[i] <= t.rock[i] ? loose + (cut - loose) * 5 : cut, mix);
    });
    const vol = mix.v;
    this.debris.emit(mix, vol * .55, { x: c.x, y: c.y + .4, z: c.z }, { x: 0, y: 0, z: 0 }, R * .7, Math.max(.05, vol * .55 / 420), 15);
    for (let k = 0, n = 12, part = mix.v / n; k < n; k++) { const a = k / n * 6.283; t.drop(c.x + Math.cos(a) * R * 1.15, c.z + Math.sin(a) * R * 1.15, 1.9, mix, part * 1.001); }
    if (mix.v > 0) t.drop(c.x, c.z, R, mix, mix.v);
    const nat = w.nature;
    for (const tr of nat.trees) if (!tr.state && Math.hypot(tr.x - c.x, tr.z - c.z) < R * 2.6) nat.fell(tr, Math.atan2(tr.x - c.x, tr.z - c.z));
    for (const r of nat.rocks) { const dx = r.x - c.x, dz = r.z - c.z, q = Math.hypot(dx, dz) || 1; if (q < R * 2.8) { r.vx += dx / q * 10; r.vz += dz / q * 10; r.awake = true; } }
    for (const m of w.machines) {
      const dx = m.x - c.x, dz = m.z - c.z, q = Math.hypot(dx, dz) || 1, k = 1 - q / 15; if (k <= 0) continue;
      m.body.vel.x += dx / q * 7 * k; m.body.vel.z += dz / q * 7 * k; m.body.vel.y += 4.5 * k;
    }
    this.flash.position.set(c.x, c.y + 2.5, c.z); this.flash.intensity = 2600;
    const y = c.y + .6;
    d.emit({ x: c.x, y: y + 1, z: c.z, vy: 0, size: 11, grow: .6, rate: 6, r: 1, g: .95, b: .8, a: 1, add: 1 });
    for (let k = 0; k < 30; k++) d.emit({ x: c.x + rnd() * 2, y: y + Math.random() * 1.5, z: c.z + rnd() * 2, vx: rnd() * 9, vy: 3 + Math.random() * 8, vz: rnd() * 9, size: 2 + Math.random() * 2.5, grow: 1.4, rate: 1.5, drag: 2, r: 1, g: .5 + Math.random() * .2, b: .12, a: .9, add: 1 });
    for (let k = 0; k < 60; k++) d.emit({ x: c.x + rnd() * 3, y: y + Math.random() * 2, z: c.z + rnd() * 3, vx: rnd() * 5, vy: 2.5 + Math.random() * 6, vz: rnd() * 5, size: 2.6 + Math.random() * 3, grow: 2.6, rate: .14 + Math.random() * .1, drag: .9, r: .13, g: .12, b: .11, a: .6 });
    for (let k = 0; k < 44; k++) { const a = k / 44 * 6.283, s = 10 + Math.random() * 6; d.emit({ x: c.x + Math.cos(a) * 2, y: c.y + .5, z: c.z + Math.sin(a) * 2, vx: Math.cos(a) * s, vy: .6, vz: Math.sin(a) * s, size: 2.2, grow: 3.2, rate: .45, drag: 1.6, a: .36 }); }
    for (let k = 0; k < 70; k++) d.emit({ x: c.x + rnd(), y, z: c.z + rnd(), vx: rnd() * 26, vy: 5 + Math.random() * 16, vz: rnd() * 26, size: .12, grow: 0, rate: .9 + Math.random(), r: 1, g: .7, b: .25, a: 1, add: 1, grav: 9.8 });
    return vol;
  }
}
