// Løs masse som ekte klumper. Fysikkmotoren Rapier regner ut hvordan de faller, støter mot hverandre og blir liggende i dumperkassa.
// Bakken er fortsatt et høydekart: en klump som treffer bakken, går tilbake til terrenget, så bare massen som er i bevegelse koster regnekraft.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { HALF } from './world.js';
import { pour } from './terrain.js';

await RAPIER.init();
const MAX = 2600, M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), L = new THREE.Vector3(), MOVE = new THREE.Matrix4();
const NX = 9, NZ = 16, HIDE = new THREE.Matrix4().makeScale(0, 0, 0), COL = new THREE.Color(), rnd = () => Math.random() - .5;

// Det som ligger på lasteplanet akkurat nå. Tallene oppdateres av Grains hver gang klumpene er flyttet.
export class Bed {
  constructor(group) { Object.assign(this, { g: group, wd: 2.5, ln: 4.6, wallH: .87, volume: 0, oreVolume: 0, gravelVolume: 0 }); }
  save() { return { v: this.volume, ore: this.oreVolume, gravel: this.gravelVolume }; }
}

export class Grains {
  constructor(world, map) {
    this.w = world; this.rw = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.items = []; this.beds = []; this.map = map;
    this.rw.integrationParameters.numSolverIterations = 2;   // jord trenger ikke stive stabler, og dette halverer regnetiden
    this.free = Array.from({ length: MAX }, (_, i) => MAX - 1 - i);
    this.mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ map, roughness: 1 }), MAX);
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; world.scene.add(this.mesh);
    for (let i = 0; i < MAX; i++) { this.mesh.setMatrixAt(i, HIDE); this.mesh.setColorAt(i, COL.set(1, 1, 1)); }
  }
  // Kassa er en fast form som følger dumperen. Klumpene ligger oppi, kastes rundt når den rister, og sklir ut når den tippes.
  attachBed(group, bed, open) {
    const body = this.rw.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()), b = { group, bed, open, body, parts: [], last: new THREE.Matrix4(), lastQ: new THREE.Quaternion(), inv: new THREE.Matrix4(), fresh: true };
    // En jordflate som følger toppen av klumpene, så lasten ser ut som en haug med jord der klumpene stikker opp som knoller.
    const geo = new THREE.BufferGeometry(), vn = (NX + 1) * (NZ + 1), uv = new Float32Array(vn * 2), idx = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vn * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vn * 3), 3));
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const k = j * (NX + 1) + i; uv[k * 2] = i * .13; uv[k * 2 + 1] = j * .13; if (i < NX && j < NZ) idx.push(k, k + NX + 1, k + 1, k + 1, k + NX + 1, k + NX + 2); }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
    b.skin = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: this.map, roughness: 1 })); b.skin.frustumCulled = false; b.skin.castShadow = b.skin.receiveShadow = true; group.add(b.skin);
    b.top = new Float32Array(NX * NZ); b.blue = new Float32Array(NX * NZ); b.grey = new Float32Array(NX * NZ); b.cnt = new Float32Array(NX * NZ);
    const wall = (hx, hy, hz, x, y, z) => this.rw.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(.75), body);
    wall(1.6, .3, 2.6, 0, -.3, 2.3); wall(1.9, 1.0, .3, 0, .975, 4.91);
    this.beds.push(b); this.resizeBed(bed);
  }
  // Karmene bygges på nytt når lasteplanet får en annen høyde.
  resizeBed(bed) {
    const b = this.beds.find(x => x.bed === bed); if (!b) return;
    for (const c of b.parts) this.rw.removeCollider(c, false);
    const h = bed.wallH, wall = (hx, hy, hz, x, y, z) => this.rw.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(.75), b.body);
    b.parts = [wall(.3, h / 2, 2.6, 1.61, h / 2, 2.3), wall(.3, h / 2, 2.6, -1.61, h / 2, 2.3)]; b.gate = wall(1.9, h / 2, .25, 0, h / 2, -.31); b.parts.push(b.gate);
  }
  // Fyller kassa med klumper som ligger i ro, for eksempel når et spill lastes inn. Tåler også lasten fra eldre lagringer.
  fillBed(bed, o) {
    const b = this.beds.find(x => x.bed === bed); if (!b || !o) return;
    if (o.h) { const a = bed.wd / 8 * bed.ln / 14; let v = 0, ore = 0, gr = 0; for (let k = 0; k < o.h.length; k++) { v += o.h[k]; ore += o.h[k] * o.ore[k]; gr += o.h[k] * o.gravel[k]; } o = { v: v * a, ore: ore * a, gravel: gr * a }; }
    for (let n = this.items.length - 1; n >= 0; n--) if (this.items[n].bed === b) this.remove(n);
    const count = Math.min(this.free.length, Math.round(o.v / .03)); if (count < 1) return;
    const each = o.v / count, fo = o.ore / o.v, fg = o.gravel / o.v, step = .34; b.group.updateWorldMatrix(true, false);
    for (let k = 0, y = .16; k < count; y += step) for (let z = .3; z < 4.4 && k < count; z += step) for (let x = -1.1; x <= 1.1 && k < count; x += step, k++) {
      L.set(x + rnd() * .05, y, z + rnd() * .05).applyMatrix4(b.group.matrixWorld);
      const p = Math.random(); this.spawn(each, p < fo ? each : 0, p >= fo && p < fo + fg ? each : 0, L.x, L.y, L.z, 0, 0, 0).bed = b;
    }
    b.fresh = true;
  }
  // Slipper vol m³ fra mix som klumper på omtrent pv m³ hver. burst > 0 kaster dem utover og opp, som ved en sprengning.
  emit(mix, vol, pos, vel, spread = .3, pv = .02, burst = 0) {
    vol = Math.min(vol, mix.v);
    if (vol < 1e-5) return;
    const k = Math.max(1, Math.round(vol / pv)), each = vol / k, part = { v: 0, ore: 0, gravel: 0 };
    for (let j = 0; j < k; j++) {
      part.v = part.ore = part.gravel = 0; pour(mix, part, each);
      if (!this.free.length) { this.w.land(pos.x, pos.z, part.v, part.ore, part.gravel); continue; }
      let vx = vel.x + rnd() * .9, vy = vel.y + rnd() * .6, vz = vel.z + rnd() * .9;
      if (burst) { const a = Math.random() * 6.283, s = burst * (.25 + .75 * Math.random()); vx = Math.cos(a) * s; vy = s * (.35 + Math.random() * .9); vz = Math.sin(a) * s; }
      this.spawn(part.v, part.ore, part.gravel, pos.x + rnd() * spread, pos.y + rnd() * spread * .5, pos.z + rnd() * spread, vx, vy, vz);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }
  spawn(v, ore, gravel, x, y, z, vx, vy, vz) {
    // Kuler pakker seg til rundt 60 % tetthet, så radien velges slik at haugen får riktig volum. Høy rullemotstand gjør at de oppfører seg som jord, ikke klinkekuler.
    const r = Math.cbrt(v * .143), body = this.rw.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(vx, vy, vz).setAngvel({ x: rnd() * 5, y: rnd() * 5, z: rnd() * 5 }).setLinearDamping(.05).setAngularDamping(4));
    this.rw.createCollider(RAPIER.ColliderDesc.ball(r).setFriction(1.1).setRestitution(.02).setDensity(1), body);
    const slot = this.free.pop(), c = Math.random(), o = ore / v, g = gravel / v, it = { body, v, ore, gravel, r, slot, bed: null };
    c < o ? COL.setRGB(.03, .16, .62) : c < o + g ? COL.setRGB(.5, .5, .48) : COL.setRGB(.36, .15, .07);
    this.mesh.setColorAt(slot, COL.multiplyScalar(.65 + Math.random() * .6)); this.mesh.instanceColor.needsUpdate = true;
    this.items.push(it); return it;
  }
  remove(n) {
    const it = this.items[n]; this.rw.removeRigidBody(it.body); this.mesh.setMatrixAt(it.slot, HIDE); this.free.push(it.slot);
    this.items[n] = this.items[this.items.length - 1]; this.items.pop();
  }
  update(dt) {
    const t = this.w.t, lim = HALF - 1;
    for (const b of this.beds) {
      const m = b.group.matrixWorld; m.decompose(V, Q, S);
      // Er dumperen flyttet eller vridd i ett rykk (rettet opp eller lastet inn), flyttes lasten med i stedet for å bli slengt ut.
      const jump = !b.fresh && (V.distanceToSquared(L.setFromMatrixPosition(b.last)) > 1 || Q.angleTo(b.lastQ) > .1);
      if (jump || b.fresh) {
        b.body.setTranslation(V, true); b.body.setRotation(Q, true);
        if (jump) { MOVE.multiplyMatrices(m, b.inv); for (const it of this.items) if (it.bed === b) { const p = it.body.translation(); L.set(p.x, p.y, p.z).applyMatrix4(MOVE); it.body.setTranslation(L, true); it.body.setLinvel({ x: 0, y: 0, z: 0 }, true); } }
        b.fresh = false;
      }
      b.body.setNextKinematicTranslation(V); b.body.setNextKinematicRotation(Q);
      b.last.copy(m); b.lastQ.copy(Q); b.inv.copy(m).invert(); b.gate.setEnabled(!b.open()); b.v = b.ore = b.gravel = 0; b.top.fill(0); b.blue.fill(0); b.grey.fill(0); b.cnt.fill(0);
    }
    if (this.items.length) { this.rw.timestep = Math.min(dt, 1 / 30); this.rw.step(); }
    for (let n = this.items.length - 1; n >= 0; n--) {
      const it = this.items[n], p = it.body.translation(); it.bed = null;
      for (const b of this.beds) {
        L.set(p.x, p.y, p.z).applyMatrix4(b.inv);
        if (Math.abs(L.x) < 1.8 && L.z > -.5 && L.z < 5.2 && L.y > -.35 && L.y < b.bed.wallH + 2.4) {
          it.bed = b; b.v += it.v; b.ore += it.ore; b.gravel += it.gravel;
          const i = Math.floor((L.x + 1.31) / 2.62 * NX), j = Math.floor((L.z + .06) / 4.67 * NZ);
          if (i >= 0 && i < NX && j >= 0 && j < NZ) { const k = j * NX + i; b.top[k] = Math.max(b.top[k], L.y + it.r * .25); b.cnt[k]++; b.blue[k] += it.ore / it.v; b.grey[k] += it.gravel / it.v; }
          break;
        }
      }
      if (!it.bed) {
        const out = Math.abs(p.x) > lim || Math.abs(p.z) > lim;
        if (out || p.y - it.r <= t.sample(p.x, p.z) + .02) {
          if (!out) { this.w.land(p.x, p.z, it.v, it.ore, it.gravel); if (Math.random() < .2) this.w.dust(p.x, p.y + .2, p.z, .8 + Math.cbrt(it.v) * 3); }
          this.remove(n); continue;
        }
      }
      const q = it.body.rotation();
      this.mesh.setMatrixAt(it.slot, M.compose(V.set(p.x, p.y, p.z), Q.set(q.x, q.y, q.z, q.w), S.setScalar(it.r * 1.12)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const b of this.beds) {
      b.bed.volume = b.v; b.bed.oreVolume = b.ore; b.bed.gravelVolume = b.gravel; b.skin.visible = b.v > .05;
      if (!b.skin.visible) continue;
      const P = b.skin.geometry.attributes.position, C = b.skin.geometry.attributes.color;
      for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
        let n = 0, y = 0, o = 0, g = 0, c = 0;
        for (let q = j - 1; q <= j; q++) for (let a = i - 1; a <= i; a++) { if (a < 0 || q < 0 || a >= NX || q >= NZ) continue; const k = q * NX + a; n++; y += b.top[k]; o += b.blue[k]; g += b.grey[k]; c += b.cnt[k]; }
        const fo = c ? o / c : 0, fg = c ? g / c : 0, mix = (soil, ore, gr) => (soil + (ore - soil) * fo) * (1 - fg) + gr * fg;
        P.setXYZ(j * (NX + 1) + i, -1.31 + i / NX * 2.62, c ? y / n : -.12, -.06 + j / NZ * 4.67); C.setXYZ(j * (NX + 1) + i, mix(.30, .03, .40), mix(.125, .13, .40), mix(.06, .5, .38));
      }
      P.needsUpdate = C.needsUpdate = true; b.skin.geometry.computeVertexNormals();
    }
  }
}
