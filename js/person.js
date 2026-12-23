// Arbeideren til fots. Har de samme feltene som maskinene bruker i kamera, HUD og lyd, så resten av spillet kan behandle den likt.
import * as THREE from 'three';
import { HALF, clamp } from './world.js';

const box = (g, color, w, h, d, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: .8 })); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
export class Person {
  constructor(world) {
    Object.assign(this, { w: world, name: 'Til fots', key: 'person', gear: 2, fuel: 1, tank: 1, effort: 0, slip: 0, speed: 0, yaw: 0, x: 0, y: 0, z: 0, baseMass: 85, payload: 0, strain: 0, vtop: 5.5, phase: 0, load: { v: 0, ore: 0, gravel: 0 } });
    this.body = { vel: new THREE.Vector3(), mass: 85 };
    const g = this.root = new THREE.Group(); g.visible = false; world.scene.add(g);
    // Hjelm, refleksvest og arbeidsbukse.
    box(g, 0xf2671a, .5, .62, .3, 0, 1.2, 0); box(g, 0xe8e8e8, .52, .08, .31, 0, 1.25, 0); box(g, 0xd9a273, .24, .26, .24, 0, 1.66, 0); box(g, 0xf6b91c, .3, .12, .32, 0, 1.82, 0);
    this.legs = [box(g, 0x2a3140, .2, .8, .22, .13, .45, 0), box(g, 0x2a3140, .2, .8, .22, -.13, .45, 0)];
    this.arms = [box(g, 0xf2671a, .14, .6, .16, .33, 1.2, 0), box(g, 0xf2671a, .14, .6, .16, -.33, 1.2, 0)];
    this.cabin = { obj: g, pos: [0, 1.68, .12] };
  }
  at(lx, lz) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return [this.x + s * lz + c * lx, this.z + c * lz - s * lx]; }
  place(x, z, yaw = this.yaw) { this.x = x; this.z = z; this.yaw = yaw; this.y = this.w.t.sample(x, z); this.pose(); }
  pose() { this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = this.yaw; }
  // Går dit kameraet ser. Shift løper. Dypt vann og kartkanten stopper deg.
  step(dt, inp, camYaw, run) {
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw); let dx = fx * inp.thr + fz * inp.steer, dz = fz * inp.thr - fx * inp.steer; const len = Math.hypot(dx, dz);
    const want = len > .05 ? (run ? 5.5 : 2.8) : 0; this.speed += (want - this.speed) * Math.min(1, dt * 9);
    if (len > .05) {
      dx /= len; dz /= len; const nx = clamp(this.x + dx * this.speed * dt, 9 - HALF, HALF - 9), nz = clamp(this.z + dz * this.speed * dt, 9 - HALF, HALF - 9), h = this.w.t.sample(nx, nz);
      if (h > -.9 && h - this.y < 1.1) { this.x = nx; this.z = nz; }
      const turn = Math.atan2(Math.sin(Math.atan2(dx, dz) - this.yaw), Math.cos(Math.atan2(dx, dz) - this.yaw)); this.yaw += turn * Math.min(1, dt * 12);
    }
    const ground = this.w.t.sample(this.x, this.z); this.y += (ground - this.y) * Math.min(1, dt * 14);
    this.body.vel.set(dx * this.speed, 0, dz * this.speed); this.effort = 0;
    this.phase += dt * this.speed * 2.6; const sw = Math.sin(this.phase) * Math.min(1, this.speed / 2.5) * .7;
    this.legs[0].rotation.x = sw; this.legs[1].rotation.x = -sw; this.arms[0].rotation.x = -sw * .8; this.arms[1].rotation.x = sw * .8;
    this.pose();
  }
  save() { return null; }
}
