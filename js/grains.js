// Løs masse som ekte klumper. Fysikkmotoren Rapier regner ut hvordan de faller, støter mot hverandre og blir liggende i dumperkassa.
// Bakken er fortsatt et høydekart: en klump som treffer bakken, går tilbake til terrenget, så bare massen som er i bevegelse koster regnekraft.
// Hver fysiske klump tegnes som en klynge småstein, så massen ser finkornet ut uten at fysikken må regne på hvert korn.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { HALF } from './world.js';
import { pour } from './terrain.js';

await RAPIER.init();
const MAX = 3200, K = 6, M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), L = new THREE.Vector3(), MOVE = new THREE.Matrix4();
const E = new THREE.Euler();
export const TUNE = { top: 4, speed: 3, drop: .005 }; let TOP = 4;   // toppen på lasten i en skuffe: hvor godt den følger stålet, hvor fort skuffa må gå før det drysser, og hvor stor del som løsner per bilde
const JOLT = 1.5;   // fartsendring i m/s på ett bilde som river lasten løs
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0), COL = new THREE.Color(), rnd = () => Math.random() - .5;
// En liten, kantete stein. Den samme formen brukes for alle korn, med ulik størrelse, vridning og farge.
export function pebble() {
  const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = .78 + .44 * Math.abs(Math.sin(p.getX(i) * 12.9 + p.getY(i) * 78.2 + p.getZ(i) * 37.7)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .82, p.getZ(i) * k); }
  g.computeVertexNormals(); return g;
}
// Fargen på ett korn: blå malm, grå grus eller rødbrun jord, med litt variasjon.
export function grainColor(c, ore, gravel) {
  const p = Math.random();
  p < ore ? c.setRGB(.03, .16, .62) : p < ore + gravel ? c.setRGB(.5, .5, .48) : c.setRGB(.36, .15, .07);
  return c.multiplyScalar(.6 + Math.random() * .65);
}

// En V-formet kasse, slik en leddumper har: smal bunn, skrå sider opp til en knekk, rette sider derfra til karmen,
// en frontvegg som heller framover, og en renne som stiger mot leppa bak. Målene står i kassas egne enheter, med nullpunktet i hengslet:
// fh og rh er halve bredden i bunnen og ved karmen, fy, ky og ry høyden på bunnen, knekken og karmen, zf, zc og zl fronten, starten på renna og leppa.
// half(y) gir halve bredden i høyden y, floorAt(z) bunnen i lengden z, struck volumet opp til karmen og topArea åpningen øverst.
export function vProfile(p) {
  const half = y => p.fh + (p.rh - p.fh) * Math.min(1, Math.max(0, (y - p.fy) / (p.ky - p.fy)));
  const floorAt = z => p.fy + p.rise * Math.min(1, Math.max(0, (p.zc - z) / (p.zc - p.zl)));
  const tan = Math.tan(p.lean), d = .02; let struck = 0;
  for (let z = p.zl + d / 2; z < p.zf + (p.ry - p.fy) * tan; z += d) for (let y = floorAt(Math.min(z, p.zf)) + d / 2; y < p.ry; y += d) if (z < p.zf + (y - p.fy) * tan) struck += 2 * half(y) * d * d;
  return { ...p, half, floorAt, struck, topArea: 2 * p.rh * (p.zf + (p.ry - p.fy) * tan - p.zl) };
}
// Det som ligger på lasteplanet akkurat nå. Tallene oppdateres av Grains hver gang klumpene er flyttet.
export class Bed {
  constructor(group) { Object.assign(this, { g: group, wd: 2.5, ln: 4.6, wallH: .87, volume: 0, oreVolume: 0, gravelVolume: 0 }); }
  save() { return { v: this.volume, ore: this.oreVolume, gravel: this.gravelVolume }; }
}

export class Grains {
  constructor(world, map) {
    this.w = world; this.rw = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.items = []; this.beds = []; this.bins = []; this.scoops = []; this.cost = 0;   // bins er beholdere som tar imot klumper selv, som kassa på modelldumperen
    this.rw.integrationParameters.numSolverIterations = 2;   // jord trenger ikke stive stabler, og dette halverer regnetiden
    this.free = Array.from({ length: MAX }, (_, i) => MAX - 1 - i);
    this.mesh = new THREE.InstancedMesh(pebble(), new THREE.MeshStandardMaterial({ map, roughness: 1 }), MAX * K);
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; world.scene.add(this.mesh);
    // Hvert korn har en fast plass i klynga si: litt ut fra midten, med egen størrelse og vridning.
    this.local = Array.from({ length: K }, (_, j) => {
      const a = j / (K - 1) * 6.283, off = j ? .62 : 0, s = j ? .5 + .22 * Math.sin(j * 2.3) : .72;
      return new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * off, (j % 3 - 1) * .5 * (j ? 1 : 0), Math.sin(a) * off), new THREE.Quaternion().setFromEuler(new THREE.Euler(j * 1.3, j * 2.1, j * .7)), new THREE.Vector3(s, s, s));
    });
    for (let i = 0; i < MAX * K; i++) { this.mesh.setMatrixAt(i, HIDE); this.mesh.setColorAt(i, COL.set(1, 1, 1)); }
    this.mesh.count = 0;
  }
  // Størrelsen på nye klumper. Når det er veldig mange i spill, blir de nye større, så bildefrekvensen holder.
  size(pv) { const n = this.items.length; return pv * (n > 2400 ? 3 : n > 1700 ? 1.9 : n > 1100 ? 1.35 : 1); }
  // Kassa er en fast form som følger dumperen. Klumpene ligger oppi, kastes rundt når den rister, og sklir ut når den tippes.
  attachBed(group, bed, open) {
    const body = this.rw.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()), b = { group, bed, open, body, parts: [], last: new THREE.Matrix4(), lastQ: new THREE.Quaternion(), inv: new THREE.Matrix4(), fresh: true, vel: new THREE.Vector3(), was: new THREE.Vector3(), jolt: 0, peak: 0, loose: false, jump: false };
    const k = bed.k ?? 1, wall = (hx, hy, hz, x, y, z) => this.rw.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(.75), body);
    if (!bed.v) { wall(1.6 * k, .3, 2.6 * k, 0, -.3, 2.3 * k); wall(1.9 * k, 1.0 * k, .3, 0, .975 * k, 4.61 * k + .3); }   // bunn og frontvegg i en kassa som er en boks
    this.beds.push(b); this.resizeBed(bed);
  }
  // En skuffe som fysisk beholder. Skallet er modellens egen skuffe som trekantnett, og følger leddet node.
  // box er rommet som regnes som skuffa, i leddets egne mål. Klumper der inne telles som last og går ikke tilbake til bakken selv om skuffa står nede i jorda.
  attachScoop(node, verts, idx, box) {
    const body = this.rw.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.rw.createCollider(RAPIER.ColliderDesc.trimesh(verts, idx).setFriction(1.3), body);
    const s = { scoop: true, node, body, box, last: new THREE.Matrix4(), lastQ: new THREE.Quaternion(), inv: new THREE.Matrix4(), move: new THREE.Matrix4(), fresh: true, vel: new THREE.Vector3(), was: new THREE.Vector3(), loose: true, jump: false, open: false, v: 0, ore: 0, gravel: 0, volume: 0, oreVolume: 0, gravelVolume: 0 };
    this.scoops.push(s); return s;
  }
  detachScoop(s) {
    for (let n = this.items.length - 1; n >= 0; n--) if (this.items[n].bed === s || this.items[n].frozen === s) this.remove(n);
    this.rw.removeRigidBody(s.body); this.scoops = this.scoops.filter(x => x !== s);
  }
  // Legger en klump i skuffa, i punktet (x, y, z) i leddets egne mål. Den får skuffas fart, så den ikke slenges ut.
  spawnIn(s, x, y, z, v, ore, gravel) {
    if (!this.free.length) return null;
    L.set(x, y, z).applyMatrix4(s.node.matrixWorld); const it = this.spawn(v, ore, gravel, L.x, L.y, L.z, s.vel.x, s.vel.y, s.vel.z); it.bed = s; return it;
  }
  // Tar bort kassa når dumperen byttes ut. Lasten som lå i den, tas ut av fysikken.
  detachBed(bed) {
    const b = this.beds.find(x => x.bed === bed); if (!b) return;
    for (let n = this.items.length - 1; n >= 0; n--) if (this.items[n].bed === b || this.items[n].frozen === b) this.remove(n);
    this.rw.removeRigidBody(b.body); this.beds.splice(this.beds.indexOf(b), 1);
  }
  // Karmene bygges på nytt når lasteplanet får en annen høyde.
  resizeBed(bed) {
    const b = this.beds.find(x => x.bed === bed); if (!b) return;
    for (const c of b.parts) this.rw.removeCollider(c, false);
    if (bed.v) return this.buildV(b);
    const h = bed.wallH, k = bed.k ?? 1, wall = (hx, hy, hz, x, y, z) => this.rw.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(.75), b.body);
    b.parts = [wall(.3, h / 2, 2.6 * k, 1.31 * k + .3, h / 2, 2.3 * k), wall(.3, h / 2, 2.6 * k, -1.31 * k - .3, h / 2, 2.3 * k)]; b.gate = wall(1.9 * k, h / 2, .25, 0, h / 2, -.06 * k - .25); b.parts.push(b.gate);
  }
  // Den V-formede kassa bygges av skrå plater. ext er påbygde karmer over den faste karmen, i kassas egne enheter.
  buildV(b) {
    const { fh, rh, fy, ky, ry, zf, zc, zl, rise, lean } = b.bed.v, k = b.bed.k ?? 1, top = ry + (b.bed.ext ?? 0), T = .15;
    const plate = (hx, hy, hz, x, y, z, axis, ang = 0) => this.rw.createCollider(RAPIER.ColliderDesc.cuboid(hx * k, hy * k, hz * k).setTranslation(x * k, y * k, z * k)
      .setRotation({ x: axis === 'x' ? Math.sin(ang / 2) : 0, y: 0, z: axis === 'z' ? Math.sin(ang / 2) : 0, w: Math.cos(ang / 2) }).setFriction(.75), b.body);
    const zEnd = zf + (top - fy) * Math.tan(lean) + .3, zLen = (zEnd - zl) / 2 + .1, zMid = (zEnd + zl) / 2, parts = [];
    parts.push(plate(fh + .1, T, (zf - zc) / 2 + .2, 0, fy - T, (zf + zc) / 2));                                             // bunnen
    const sl = Math.hypot(rh - fh, ky - fy), a = Math.atan2(ky - fy, rh - fh);
    for (const s of [1, -1]) parts.push(plate(sl / 2 + .1, T, zLen, s * ((fh + rh) / 2 + Math.sin(a) * T), (fy + ky) / 2 - Math.cos(a) * T, zMid, 'z', s * a));   // de skrå sidene
    for (const s of [1, -1]) parts.push(plate(T, (top - ky) / 2 + .02, zLen, s * (rh + T), (ky + top) / 2, zMid));           // rette sider over knekken, med påbygg
    const H = (top - fy) / Math.cos(lean) + .3;
    parts.push(plate(rh + .3, H / 2, T, 0, fy + Math.cos(lean) * H / 2 - Math.sin(lean) * T, zf + Math.sin(lean) * H / 2 + Math.cos(lean) * T, 'x', lean));   // frontveggen
    const cl = Math.hypot(zc - zl, rise), ca = Math.atan2(rise, zc - zl);
    parts.push(plate(rh, T, cl / 2 + .1, 0, fy + rise / 2 - Math.cos(ca) * T, (zc + zl) / 2 - Math.sin(ca) * T, 'x', ca));   // renna bak
    b.gate = plate(rh + .2, (top - fy - rise) / 2 + .1, .1, 0, (fy + rise + top) / 2, zl - .1); parts.push(b.gate);          // bakluka
    b.parts = parts;
  }
  // Fyller kassa med klumper som ligger i ro, for eksempel når et spill lastes inn. Tåler også lasten fra eldre lagringer.
  fillBed(bed, o) {
    const b = this.beds.find(x => x.bed === bed); if (!b || !o) return;
    if (o.h) { const a = bed.wd / 8 * bed.ln / 14; let v = 0, ore = 0, gr = 0; for (let k = 0; k < o.h.length; k++) { v += o.h[k]; ore += o.h[k] * o.ore[k]; gr += o.h[k] * o.gravel[k]; } o = { v: v * a, ore: ore * a, gravel: gr * a }; }
    for (let n = this.items.length - 1; n >= 0; n--) if (this.items[n].bed === b) this.remove(n);
    const count = Math.min(this.free.length, Math.round(o.v / (o.v > 30 ? .04 : o.v > 12 ? .022 : .012))); if (count < 1) return;
    const each = o.v / count, fo = o.ore / o.v, fg = o.gravel / o.v, step = Math.cbrt(each * .143) * 2.15 / (bed.k ?? 1); b.group.updateWorldMatrix(true, false);   // rutenettet regnes i modellens egne mål
    // Lag for lag fra bunnen. I en V-formet kasse følger hvert lag bredden i den høyden, og renna bak holdes fri.
    const v = bed.v, z0 = v ? v.zl + .25 : .25, z1 = v ? v.zf - .1 : 4.45;
    for (let k = 0, y = (v ? v.fy : 0) + step * .55; k < count; y += step * .9) for (let z = z0; z < z1 && k < count; z += step) {
      if (v && y < v.floorAt(z) + step * .4) continue;
      const hw = v ? Math.max(0, v.half(y) - step * .45) : 1.15;
      for (let x = -hw; x <= hw && k < count; x += step, k++) {
        L.set(x + rnd() * .03, y, z + rnd() * .03).applyMatrix4(b.group.matrixWorld);
        const p = Math.random(); this.spawn(each, p < fo ? each : 0, p >= fo && p < fo + fg ? each : 0, L.x, L.y, L.z, 0, 0, 0).bed = b;
      }
    }
    b.fresh = true;
  }
  // Slipper vol m³ fra mix som klumper på omtrent pv m³ hver. burst > 0 kaster dem utover og opp, som ved en sprengning.
  emit(mix, vol, pos, vel, spread = .3, pv = .02, burst = 0) {
    vol = Math.min(vol, mix.v);
    if (vol < 1e-5) return;
    const k = Math.max(1, Math.round(vol / this.size(pv * .5))), each = vol / k, part = { v: 0, ore: 0, gravel: 0 };
    for (let j = 0; j < k; j++) {
      part.v = part.ore = part.gravel = 0; pour(mix, part, each);
      if (!this.free.length) { this.w.land(pos.x, pos.z, part.v, part.ore, part.gravel); continue; }
      let vx = vel.x + rnd() * .9, vy = vel.y + rnd() * .6, vz = vel.z + rnd() * .9;
      if (burst) { const a = Math.random() * 6.283, s = burst * (.25 + .75 * Math.random()); vx = Math.cos(a) * s; vy = s * (.35 + Math.random() * .9); vz = Math.sin(a) * s; }
      this.spawn(part.v, part.ore, part.gravel, pos.x + rnd() * spread, pos.y + rnd() * spread * .5, pos.z + rnd() * spread, vx, vy, vz);
    }
  }
  spawn(v, ore, gravel, x, y, z, vx, vy, vz) {
    // Kuler pakker seg til rundt 60 % tetthet, så radien velges slik at haugen får riktig volum. Høy rullemotstand gjør at de oppfører seg som jord, ikke klinkekuler.
    const r = Math.cbrt(v * .143), body = this.rw.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(vx, vy, vz).setAngvel({ x: rnd() * 5, y: rnd() * 5, z: rnd() * 5 }).setLinearDamping(.05).setAngularDamping(4));
    this.rw.createCollider(RAPIER.ColliderDesc.ball(r).setFriction(1.1).setRestitution(.02).setDensity(1), body);
    const slot = this.free.pop(), it = { body, v, ore, gravel, r, slot, bed: null };
    for (let j = 0; j < K; j++) this.mesh.setColorAt(slot * K + j, grainColor(COL, ore / v, gravel / v));
    this.mesh.instanceColor.needsUpdate = true; this.mesh.count = Math.max(this.mesh.count, (slot + 1) * K);
    this.items.push(it); return it;
  }
  remove(n) {
    const it = this.items[n]; this.rw.removeRigidBody(it.body); for (let j = 0; j < K; j++) this.mesh.setMatrixAt(it.slot * K + j, HIDE); this.free.push(it.slot);
    this.items[n] = this.items[this.items.length - 1]; this.items.pop();
  }
  // Tar en klump som ligger i ro på planet ut av fysikken og lar den følge kassa. Slik ligger lasten tungt og fast, og koster nesten ingenting å regne på.
  freeze(it, b) {
    const p = it.body.translation(), q = it.body.rotation();
    it.lp = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(b.inv); it.lq = b.lastQ.clone().invert().multiply(Q.set(q.x, q.y, q.z, q.w));
    it.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, false); it.frozen = b; it.calm = 0;
  }
  // Slipper klumpen løs igjen med farten kassa hadde, så den fortsetter framover hvis dumperen bråstopper.
  thaw(it, vel) { it.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); it.body.setLinvel(vel, true); it.frozen = null; it.calm = 0; }
  /* Flerspiller: verten pakker klumpene som hele tall (centimeter, og radien i millimeter med slaget i de to øverste bitene).
     Gjesten tegner dem der de er, uten å regne fysikk på dem. */
  netPack() {
    const n = this.items.length, a = new Int16Array(n * 4);
    for (let i = 0; i < n; i++) { const it = this.items[i], p = it.body.translation(), kind = it.ore > it.v * .5 ? 1 : it.gravel > it.v * .5 ? 2 : 0;
      a[i * 4] = Math.round(p.x * 100); a[i * 4 + 1] = Math.round(p.y * 100); a[i * 4 + 2] = Math.round(p.z * 100); a[i * 4 + 3] = Math.min(8191, Math.round(it.r * 1000)) | kind << 13; }
    return a;
  }
  netShow(a) {
    const n = Math.min(MAX, a.length / 4), kinds = this.kinds ??= new Int8Array(MAX).fill(-1);
    for (let i = 0; i < n; i++) {
      const w = a[i * 4 + 3] & 0xffff, r = (w & 8191) / 1000, kind = w >> 13;
      M.compose(V.set(a[i * 4] / 100, a[i * 4 + 1] / 100, a[i * 4 + 2] / 100), Q.setFromEuler(E.set(i * 1.3, i * 2.1, i * .7)), S.setScalar(r * 1.05));
      for (let j = 0; j < K; j++) this.mesh.setMatrixAt(i * K + j, M2.multiplyMatrices(M, this.local[j]));
      if (kinds[i] !== kind) { kinds[i] = kind; for (let j = 0; j < K; j++) this.mesh.setColorAt(i * K + j, grainColor(COL, kind === 1 ? 1 : 0, kind === 2 ? 1 : 0)); this.mesh.instanceColor.needsUpdate = true; }
    }
    for (let i = n; i < (this.shown ?? 0); i++) for (let j = 0; j < K; j++) this.mesh.setMatrixAt(i * K + j, HIDE);
    this.mesh.count = Math.max(n, this.shown ?? 0) * K; this.shown = n; this.mesh.instanceMatrix.needsUpdate = true;
  }
  update(dt) {
    const t = this.w.t, lim = HALF - 1, t0 = performance.now(), h = Math.max(dt, 1e-3); TOP = TUNE.top;
    for (const b of this.beds) {
      const m = b.group.matrixWorld; m.decompose(V, Q, S);
      // Er dumperen flyttet eller vridd i ett rykk (rettet opp eller lastet inn), flyttes lasten med i stedet for å bli slengt ut.
      b.jump = !b.fresh && (V.distanceToSquared(L.setFromMatrixPosition(b.last)) > 1 || Q.angleTo(b.lastQ) > .1);
      if (b.jump || b.fresh) {
        b.body.setTranslation(V, true); b.body.setRotation(Q, true);
        if (b.jump) { MOVE.multiplyMatrices(m, b.inv); for (const it of this.items) if (it.bed === b && !it.frozen) { const p = it.body.translation(); L.set(p.x, p.y, p.z).applyMatrix4(MOVE); it.body.setTranslation(L, true); it.body.setLinvel({ x: 0, y: 0, z: 0 }, true); } }
        b.vel.set(0, 0, 0); b.was.set(0, 0, 0); b.jolt = 0;
      } else {
        // Farten til kassa, og hvor brått den endret seg siden forrige bilde. Et hardt støt, en velt eller tipping river lasten løs.
        b.was.copy(b.vel); b.vel.copy(V).sub(L.setFromMatrixPosition(b.last)).divideScalar(h); b.jolt = b.vel.distanceTo(b.was);
      }
      b.fresh = false;
      b.body.setNextKinematicTranslation(V); b.body.setNextKinematicRotation(Q);
      b.loose = b.open() || b.jolt > JOLT || m.elements[5] < .8;
      b.peak = Math.max(b.peak * .98, b.jolt);
      b.last.copy(m); b.lastQ.copy(Q); b.inv.copy(m).invert(); b.gate.setEnabled(!b.open()); b.v = b.ore = b.gravel = 0;
    }
    for (const s of this.scoops) {
      const m = s.node.matrixWorld; m.decompose(V, Q, S);
      s.jump = !s.fresh && (V.distanceToSquared(L.setFromMatrixPosition(s.last)) > 1 || Q.angleTo(s.lastQ) > .3);
      s.move.multiplyMatrices(m, s.inv);   // flytter et punkt som satt fast i skuffa forrige bilde, dit det er nå
      if (s.jump || s.fresh) {
        s.body.setTranslation(V, true); s.body.setRotation(Q, true);
        if (s.jump) for (const it of this.items) if (it.bed === s && !it.frozen) { const p = it.body.translation(); L.set(p.x, p.y, p.z).applyMatrix4(s.move); it.body.setTranslation(L, true); it.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
        s.vel.set(0, 0, 0); s.move.identity();
      } else s.vel.copy(V).sub(L.setFromMatrixPosition(s.last)).divideScalar(h);
      s.jolt = s.vel.distanceTo(s.was); s.was.copy(s.vel); s.fresh = false;
      s.body.setNextKinematicTranslation(V); s.body.setNextKinematicRotation(Q);
      s.loose = s.open; s.last.copy(m); s.lastQ.copy(Q); s.inv.copy(m).invert(); s.v = s.ore = s.gravel = 0;
    }
    // Klumper som ligger fast, flyttes med kassa. Skal lasten løsne, slippes de før fysikken regner.
    for (const it of this.items) {
      const b = it.frozen; if (!b) continue;
      if (b.loose) { this.thaw(it, b.was); continue; }
      if (it.top && b.scoop && b.vel.lengthSq() > TUNE.speed * TUNE.speed && Math.random() < TUNE.drop) { this.thaw(it, b.was); it.calm = -.8; continue; }   // svinger armen fort, løsner noen klumper fra toppen og drysser av
      L.copy(it.lp).applyMatrix4(b.last); Q.copy(b.lastQ).multiply(it.lq);
      if (b.jump) { it.body.setTranslation(L, false); it.body.setRotation(Q, false); }
      it.body.setNextKinematicTranslation(L); it.body.setNextKinematicRotation(Q);
    }
    if (this.items.length) { this.rw.timestep = Math.min(dt, 1 / 30); this.rw.step(); }
    for (let n = this.items.length - 1; n >= 0; n--) {
      const it = this.items[n], p = it.body.translation(); it.bed = it.frozen;
      if (!it.bed) for (const s of this.scoops) { const o = s.box; L.set(p.x, p.y, p.z).applyMatrix4(s.inv); if (Math.abs(L.x) < o.x && L.z > o.z0 && L.z < o.z1 && L.y > o.y0 && L.y < o.y1) { it.bed = s; break; } }
      if (!it.bed && this.bins.some(bin => bin.catch(p, it))) { this.remove(n); continue; }   // klumpen landet i en beholder og er blitt en del av lasten der
      if (!it.bed) for (const b of this.beds) {
        L.set(p.x, p.y, p.z).applyMatrix4(b.inv);
        const v = b.bed.v, hx = v ? v.rh + .5 : 1.8, za = v ? v.zl - .5 : -.5, zb = v ? v.zf + 1.4 : 5.2, ya = v ? v.fy - .4 : -.35;   // rommet som regnes som kassa
        if (Math.abs(L.x) < hx && L.z > za && L.z < zb && L.y > ya && L.y < (b.bed.wallH + 2.4) / (b.bed.k ?? 1)) { it.bed = b; break; }
      }
      const b = it.bed;
      if (b) { b.v += it.v; b.ore += it.ore; b.gravel += it.gravel; }
      else {
        const out = Math.abs(p.x) > lim || Math.abs(p.z) > lim;
        if (out || p.y - it.r <= (t.top ? t.top(p.x, p.z) : t.sample(p.x, p.z)) + .02) {
          if (!out) { this.w.land(p.x, p.z, it.v, it.ore, it.gravel); if (Math.random() < .12) this.w.dust(p.x, p.y + .2, p.z, .8 + Math.cbrt(it.v) * 3); }
          this.remove(n); continue;
        }
      }
      if (b?.scoop && !it.frozen) {
        // Massen i skuffa følger stålet den ligger mot, slik fuktig jord gjør, så den ikke skvetter ut når armen svinger. Åpnes skuffa, slipper den taket.
        L.set(p.x, p.y, p.z).applyMatrix4(b.move); const v = it.body.linvel(), ux = (L.x - p.x) / h, uy = (L.y - p.y) / h, uz = (L.z - p.z) / h, k = b.loose ? 0 : Math.min(1, (it.calm < 0 ? .6 : it.top ? TOP : 9) * dt), dx = ux - v.x, dy = uy - v.y, dz = uz - v.z;
        let nx = v.x + dx * k, ny = v.y + dy * k * .5, nz = v.z + dz * k;
        if (b.loose) {
          // Når lasten slipper taket, ligger klumpene tett og dytter på hverandre. Uten grenser spretter de ut til alle kanter.
          // Så lenge de er i skuffa, får de ikke fart oppover, og ikke mer enn et rolig sig sidelengs i forhold til skuffa. Nedover faller de fritt.
          const rx = nx - b.vel.x, rz = nz - b.vel.z, r = Math.hypot(rx, rz), lim = 1.3; if (r > lim) { nx = b.vel.x + rx / r * lim; nz = b.vel.z + rz / r * lim; }
          ny = Math.min(ny, Math.max(.25, b.vel.y));
        }
        it.body.setLinvel({ x: nx, y: ny, z: nz }, false);
        it.calm = dx * dx + dy * dy + dz * dz < .12 ? (it.calm ?? 0) + dt : 0;
        if (it.calm > .45 && !b.loose) this.freeze(it, b);
      } else if (b && !it.frozen) {
        // Løs masse på planet bremses mot kassa, slik tung, fuktig jord henger sammen. Ligger den rolig et halvt sekund, legger den seg fast.
        const v = it.body.linvel(), k = Math.min(1, 3 * dt), dx = b.vel.x - v.x, dy = b.vel.y - v.y, dz = b.vel.z - v.z;
        it.body.setLinvel({ x: v.x + dx * k, y: v.y + dy * k * .4, z: v.z + dz * k }, false);
        it.calm = dx * dx + dy * dy + dz * dz < .16 ? (it.calm ?? 0) + dt : 0;
        if (it.calm > .5 && !b.loose) this.freeze(it, b);
      }
      const q = it.body.rotation(); M.compose(V.set(p.x, p.y, p.z), Q.set(q.x, q.y, q.z, q.w), S.setScalar(it.r * 1.05));
      for (let j = 0; j < K; j++) this.mesh.setMatrixAt(it.slot * K + j, M2.multiplyMatrices(M, this.local[j]));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const b of this.beds) { b.bed.volume = b.v; b.bed.oreVolume = b.ore; b.bed.gravelVolume = b.gravel; }
    for (const s of this.scoops) { s.volume = s.v; s.oreVolume = s.ore; s.gravelVolume = s.gravel; }
    this.cost += (performance.now() - t0 - this.cost) * .05;   // glattet regnetid i millisekunder, for feilsøking
  }
}
