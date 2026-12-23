// Trær, gress, steinblokker og småklumper.
import * as THREE from 'three';
import { N, HALF, GRAVEL, POCKET, VEIN, PLOT, hash, noise, landHeight, oreAt, clamp } from './world.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), AX = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), HIDE = new THREE.Matrix4().makeScale(0, 0, 0), TREE_LEN = 9;

// Bark øverst og barkvister nederst i samme bilde.
function atlas() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#4b3423'; g.fillRect(0, 0, 512, 256);
  for (let k = 0; k < 520; k++) {
    const x = hash(k, 61) * 512, y = hash(k, 62) * 256 - 30;
    g.strokeStyle = hash(k, 64) > .5 ? 'rgba(22,12,7,.6)' : 'rgba(128,96,68,.4)'; g.lineWidth = 1 + hash(k, 65) * 3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (hash(k, 66) - .5) * 6, Math.min(254, y + 20 + hash(k, 63) * 70)); g.stroke();
  }
  g.clearRect(0, 256, 512, 256); g.lineCap = 'round';
  g.fillStyle = '#10301a'; g.fillRect(0, 262, 512, 40);
  for (let k = 0; k < 1100; k++) {
    const x = hash(k, 71) * 512, y = 264 + hash(k, 72) * 90, l = 30 + hash(k, 73) ** 2 * 190, v = 30 + hash(k, 74) * 62, dx = (hash(k, 76) - .5) * 40;
    g.strokeStyle = `rgb(${v * .42 | 0},${v * .9 + 24 | 0},${v * .5 | 0})`; g.lineWidth = 3 + hash(k, 75) * 8;
    for (const o of [-512, 0, 512]) { g.beginPath(); g.moveTo(x + o, y); g.lineTo(x + o + dx, Math.min(506, y + l)); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
// Furu: rund stamme og hengende greinkranser med nåler.
function pine(seed, tiers = 13, segs = 11) {
  const P = [], Nn = [], U = [], Cc = [], I = [];
  const v = (x, y, z, nx, ny, nz, u, w, c) => { const l = Math.hypot(nx, ny, nz); P.push(x, y, z); Nn.push(nx / l, ny / l, nz / l); U.push(u, w); Cc.push(c, c, c); };
  const bend = y => [Math.sin(y * .4 + seed) * .14, Math.cos(y * .33 + seed) * .12];
  const rings = [[-.8, .34], [1.5, .26], [5, .17], [8.5, .07], [10, .015]], sides = 7;
  for (const [y, r] of rings) {
    const [bx, bz] = bend(y);
    for (let k = 0; k <= sides; k++) { const a = k / sides * 6.2832; v(bx + Math.cos(a) * r, y, bz + Math.sin(a) * r, Math.cos(a), .1, Math.sin(a), k / sides * 2, Math.max(.01, .02 + y * .04), .9); }
  }
  for (let l = 0; l < rings.length - 1; l++) for (let k = 0; k < sides; k++) { const a = l * (sides + 1) + k, b = a + sides + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  for (let l = 0; l < tiers; l++) {
    const f = l / (tiers - 1), yT = 2.6 + f * 7.5 + (hash(l, seed + 3) - .5) * .25, R = ((1 - f) ** .85 * 2.3 + .28) * (.85 + .3 * hash(l, seed + 5)), drop = R * .62 + .5, [bx, bz] = bend(yT), tint = .75 + .5 * hash(l, seed * 7 + 1), base = P.length / 3;
    for (let k = 0; k <= segs; k++) {
      const a = k / segs * 6.2832 + l * .7, kk = k % segs, rj = R * (.62 + .76 * hash(kk, l * 13 + seed)), dj = drop * (.7 + .6 * hash(kk, l * 17 + seed)), ca = Math.cos(a), sa = Math.sin(a);
      v(bx + ca * .04, yT + .25, bz + sa * .04, ca * .5, .85, sa * .5, k / segs * 2 + l * .37, .56, .5 * tint);
      v(bx + ca * rj, yT - dj, bz + sa * rj, ca * .8, .55, sa * .8, k / segs * 2 + l * .37, .985, tint);
    }
    for (let k = 0; k < segs; k++) { const a = base + k * 2; I.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.setIndex(I);
  return g;
}
// En tue med tynne, bøyde strå.
function clump() {
  const P = [], Nn = [], Cc = [], B = [];
  for (let k = 0; k < 11; k++) {
    const a = hash(k, 3) * 6.283, rad = hash(k, 4) * .22, ox = Math.cos(a * 3) * rad, oz = Math.sin(a * 5) * rad, h = .22 + .36 * hash(k, 8), lean = .1 + .22 * hash(k, 5);
    const c = Math.cos(a), s = Math.sin(a), w = .028, sh = .8 + .4 * hash(k, 2);
    const pt = (side, t) => [ox + c * lean * t * t - s * w * side * (1 - t), h * t, oz + s * lean * t * t + c * w * side * (1 - t)];
    for (const [sa, ta, sb, tb, sc, tc] of [[-1, 0, 1, 0, -1, .55], [1, 0, 1, .55, -1, .55], [-1, .55, 1, .55, 0, 1]]) for (const [sd, t] of [[sa, ta], [sb, tb], [sc, tc]]) {
      P.push(...pt(sd, t)); Nn.push(0, 1, 0); B.push(t * t * h); const l = (.55 + .75 * t) * sh; Cc.push(.13 * l, .30 * l, .06 * l);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.setAttribute('bend', new THREE.Float32BufferAttribute(B, 1));
  return g;
}
function boulder() {
  const g = new THREE.SphereGeometry(1, 20, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = .78 + .3 * noise(x * 1.4 + 9, y * 1.4 + z * 1.9) + .12 * noise(x * 4 + 3, z * 4 + y * 3);
    p.setXYZ(i, x * k, y * k * .85, z * k);
  }
  g.computeVertexNormals(); return g;
}

// Avstand til den gamle traktorstien fra mottaket til malmlomma.
const PATH = [[-62, 66], [-46, 46], [-37, 28], [-30, 8]];
function pathDist(x, z) {
  let best = 1e9;
  for (let i = 0; i < PATH.length - 1; i++) {
    const [ax, az] = PATH[i], [bx, bz] = PATH[i + 1], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
const near = (x, z, s, r) => Math.hypot(x - s.x, z - s.z) < r;

export class Nature {
  constructor(scene, terrain, tex) {
    this.t = terrain; this.tex = tex; this.trees = []; this.moving = []; this.felled = 0; this.wind = { value: 0 }; this.turn = 0;
    this.treeAt = new Map(); this.tuftAt = new Int32Array(N * N).fill(-1); this.tufts = [];
    this.plant(scene); this.sow(scene); this.placeRocks(scene); this.placeCrystals(scene); this.makeClods(scene);
  }
  plant(scene) {
    const far = [], map = atlas();
    for (let k = 0; k < 9000 && this.trees.length < 620; k++) {
      const x = (hash(k, 1) * 2 - 1) * (HALF - 5), z = (hash(k, 2) * 2 - 1) * (HALF - 5), y = this.t.sample(x, z);
      if (y < 1.4 || hash(k, 3) > noise(x * .035 + 5, z * .035) * 1.5 - .1) continue;
      if (near(x, z, { x: -64, z: 74 }, 27) || near(x, z, GRAVEL, 12) || near(x, z, POCKET, 21) || near(x, z, VEIN, 13) || pathDist(x, z) < 8) continue;
      if (Math.abs(x - PLOT.x) < 10 && Math.abs(z - PLOT.z) < 10) continue;
      if (this.trees.some(o => Math.hypot(o.x - x, o.z - z) < 2.6)) continue;
      // state: 0 står, 1 faller, 2 ligger, 3 ryddet bort. Et felt tre blir liggende noen sekunder og forsvinner så.
      const tr = { id: this.trees.length, x, z, y, size: .75 + .75 * hash(k, 4), rot: hash(k, 5) * 6.28, state: 0, fall: 0, v: 0, dir: 0 };
      this.trees.push(tr); this.treeAt.set(this.t.index(x, z), tr);
    }
    for (let k = 0; k < 9000 && far.length < 2400; k++) {
      const a = hash(k, 11) * 6.283, r = 120 + 400 * hash(k, 12) ** 1.6, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.max(Math.abs(x), Math.abs(z)) < HALF - 4) continue;
      const y = landHeight(x, z);
      if (y < 1.5 || y > 75 || hash(k, 13) > noise(x * .03, z * .03) * 1.7) continue;
      far.push({ x, z, y: y - .3, size: .8 + .8 * hash(k, 14), rot: hash(k, 15) * 6.28 });
    }
    const leaf = () => new THREE.MeshStandardMaterial({ map, alphaTest: .4, vertexColors: true, roughness: .85, side: THREE.DoubleSide });
    const make = (list, geo, shadow) => {
      const m = new THREE.InstancedMesh(geo, shadow ? this.seeThrough(leaf()) : leaf(), list.length);
      m.castShadow = shadow; m.receiveShadow = shadow; m.frustumCulled = false; scene.add(m);
      list.forEach((t, i) => m.setMatrixAt(i, this.treeMatrix(t))); return m;
    };
    this.treeMesh = make(this.trees, pine(1), true); make(far, pine(2, 7, 7), false);
  }
  // Trær mellom kameraet og maskinen blir gjennomsiktige midt i bildet.
  seeThrough(m) {
    this.focus = { value: 0 }; this.screen = { value: new THREE.Vector2(1, 1) };
    m.onBeforeCompile = s => {
      s.uniforms.uFocus = this.focus; s.uniforms.uScreen = this.screen;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFocus;uniform vec2 uScreen;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          vec2 sc=(gl_FragCoord.xy-.5*uScreen)/uScreen.y;float grain=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.99,78.23)))*43758.5);
          if(vViewPosition.z<uFocus-3.&&length(sc)<.24+.12*grain)discard;`);
    };
    return m;
  }
  treeMatrix(t) {
    Q.setFromAxisAngle(UP, t.rot);
    if (t.state) { const s = Math.sin(t.fall); Q.premultiply(Q2.setFromUnitVectors(UP, AX.set(Math.sin(t.dir) * s, Math.cos(t.fall), Math.cos(t.dir) * s))); }
    const left = t.state === 3 ? 0 : 1 - (t.sink ?? 0);
    return M.compose(V.set(t.x, t.y - (1 - left) * .4, t.z), Q, S.setScalar(t.size * left));
  }
  // Vinkelen fra loddrett når treet ligger langs bakken.
  fallEnd(t) {
    const len = TREE_LEN * t.size, base = this.t.sample(t.x, t.z), top = this.t.sample(clamp(t.x + Math.sin(t.dir) * len, -HALF, HALF), clamp(t.z + Math.cos(t.dir) * len, -HALF, HALF));
    return Math.PI / 2 - Math.asin(clamp((top + .55 * t.size - base) / len, -.9, .9));
  }
  fell(t, dir) {
    if (t.state) return;
    t.state = 1; t.dir = dir; t.v = .4; t.fall = .02; this.moving.push(t); this.felled++; this.onFell?.(t);
  }
  // En maskin skyver på et tre som ligger: rot og topp flyttes hver for seg.
  pushLog(t, c, br, body, h) {
    const len = TREE_LEN * t.size;
    for (const u of [.08, .4, .75]) {
      const sx = Math.sin(t.dir), sz = Math.cos(t.dir), px = t.x + sx * len * u, pz = t.z + sz * len * u;
      const dx = px - c.x, dy = this.t.sample(px, pz) + .25 - c.y, dz = pz - c.z, pen = br + .25 - Math.hypot(dx, dy, dz);
      if (pen <= 0) continue;
      const hd = Math.hypot(dx, dz) || 1, nx = dx / hd, nz = dz / hd, k = pen * .6;
      const bx = t.x + nx * k * (1 - u), bz = t.z + nz * k * (1 - u), tx = t.x + sx * len + nx * k * u, tz = t.z + sz * len + nz * k * u;
      t.dir = Math.atan2(tx - bx, tz - bz);
      t.x = (bx + tx) / 2 - Math.sin(t.dir) * len / 2; t.z = (bz + tz) / 2 - Math.cos(t.dir) * len / 2;
      body.impulse(V.set(-nx, 0, -nz), 5000 * t.size * h, c);
      if (!this.moving.includes(t)) this.moving.push(t);
      t.pushed = true;
    }
  }
  sow(scene) {
    for (let k = 0; k < 40000 && this.tufts.length < 15000; k++) {
      const x = (hash(k, 21) * 2 - 1) * (HALF - 2), z = (hash(k, 22) * 2 - 1) * (HALF - 2), i = this.t.index(x, z);
      if (this.tuftAt[i] >= 0 || this.t.first[i] < 1.2 || !this.t.grass[i] || hash(k, 23) > noise(x * .09, z * .09) * 1.5 + .1) continue;
      this.tuftAt[i] = this.tufts.length;
      this.tufts.push({ x, z, rot: hash(k, 24) * 6.28, size: hash(k, 25) > .93 ? 2.4 + hash(k, 26) : .8 + 1.1 * hash(k, 26) });
    }
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide });
    m.onBeforeCompile = s => {
      s.uniforms.uT = this.wind;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float bend;uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        float ph=instanceMatrix[3].x*.7+instanceMatrix[3].z*.5;
        transformed.x+=(sin(uT*1.7+ph)+sin(uT*3.1+ph*1.3)*.4)*.22*bend;transformed.z+=cos(uT*1.3+ph)*.16*bend;
        #endif`);
    };
    this.tuftMesh = new THREE.InstancedMesh(clump(), m, this.tufts.length);
    this.tuftMesh.frustumCulled = false; this.tuftMesh.receiveShadow = true; scene.add(this.tuftMesh);
    const c = new THREE.Color();
    this.tufts.forEach((f, k) => { const d = noise(f.x * .11 + 3, f.z * .11); this.tuftMesh.setColorAt(k, c.setRGB(.9 + d * .9, .95 + d * .25, .8)); });
    this.tuftAt.forEach((k, i) => { if (k >= 0) this.cellChanged(i, this.t.heightAt(i)); });
  }
  // Kalles for hver rute som er endret: gresset forsvinner og trær uten feste velter.
  cellChanged(i, h) {
    const k = this.tuftAt[i];
    if (k >= 0) {
      const f = this.tufts[k];
      this.tuftMesh.setMatrixAt(k, this.t.grass[i] < .5 ? HIDE : M.compose(V.set(f.x, h - .03, f.z), Q.setFromAxisAngle(UP, f.rot), S.setScalar(f.size)));
      this.tuftMesh.instanceMatrix.needsUpdate = true;
    }
    const t = this.treeAt.get(i);
    if (t && !t.state && Math.abs(h - this.t.first[i]) > .7) this.fell(t, t.rot);
  }
  placeRocks(scene) {
    this.rocks = [];
    for (let k = 0; k < 400 && this.rocks.length < 55; k++) {
      const x = (hash(k, 31) * 2 - 1) * (HALF - 12), z = (hash(k, 32) * 2 - 1) * (HALF - 12), r = .5 + 1 * hash(k, 33) ** 2;
      if (this.t.sample(x, z) < 1.5 || near(x, z, { x: -64, z: 74 }, 26) || pathDist(x, z) < 5 || near(x, z, POCKET, 16) || near(x, z, PLOT, 11)) continue;
      this.rocks.push({ x, z, y: this.t.sample(x, z) + r * .4, r, sink: .4, mass: 2600 * 4.19 * r ** 3 * .6, vx: 0, vy: 0, vz: 0, awake: false,
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(k, k * 2, k * 3)) });
    }
    this.rockMesh = new THREE.InstancedMesh(boulder(), new THREE.MeshStandardMaterial({ map: this.tex.rock, color: 0xa9a7a0, roughness: .92 }), this.rocks.length);
    this.rockMesh.castShadow = this.rockMesh.receiveShadow = true; this.rockMesh.frustumCulled = false; scene.add(this.rockMesh);
    this.drawRocks();
  }
  drawRocks() {
    this.rocks.forEach((r, i) => this.rockMesh.setMatrixAt(i, M.compose(V.set(r.x, r.y, r.z), r.q, S.setScalar(r.r))));
    this.rockMesh.instanceMatrix.needsUpdate = true;
  }
  placeCrystals(scene) {
    const list = [];
    for (const [s, n] of [[POCKET, 14], [VEIN, 46]]) for (let k = 0; k < n; k++) {
      const a = hash(k, 41) * 6.28, r = Math.sqrt(hash(k, 42)) * s.r * .8, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      if (oreAt(x, this.t.sample(x, z), z) > .1) list.push({ i: this.t.index(x, z), x, z, y: this.t.sample(x, z), k });
    }
    this.crystals = list;
    const m = new THREE.MeshPhysicalMaterial({ color: 0x1447c8, emissive: 0x061e6e, emissiveIntensity: .5, roughness: .12, metalness: .1, clearcoat: 1, flatShading: true });
    this.crystalMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(.22, 1.3, 6), m, list.length);
    this.crystalMesh.castShadow = true; this.crystalMesh.frustumCulled = false; scene.add(this.crystalMesh);
    this.drawCrystals();
  }
  drawCrystals() {
    this.crystals.forEach((c, n) => {
      const gone = Math.abs(this.t.heightAt(c.i) - c.y) > .45;
      Q.setFromEuler(new THREE.Euler((hash(c.k, 43) - .5) * 1.1, c.k, (hash(c.k, 44) - .5) * 1.1));
      this.crystalMesh.setMatrixAt(n, gone ? HIDE : M.compose(V.set(c.x, c.y + .3, c.z), Q, S.setScalar(.6 + hash(c.k, 45))));
    });
    this.crystalMesh.instanceMatrix.needsUpdate = true;
  }
  // Småklumper som bare er til pynt når det graves og spinnes.
  makeClods(scene) {
    this.clods = []; this.next = 0;
    this.clodMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.09, 0), new THREE.MeshStandardMaterial({ roughness: 1, map: this.tex.soil }), 300);
    this.clodMesh.castShadow = true; this.clodMesh.frustumCulled = false; scene.add(this.clodMesh);
    const c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < 300; i++) { this.clods.push({ life: 0 }); this.clodMesh.setMatrixAt(i, HIDE); this.clodMesh.setColorAt(i, c); }
  }
  spray(x, y, z, n, mix, spread = 1, vy = 1) {
    const ore = mix?.v ? mix.ore / mix.v : 0, gravel = mix?.v ? mix.gravel / mix.v : 0, c = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const i = this.next = (this.next + 1) % 300, r = () => Math.random() - .5;
      Object.assign(this.clods[i], { x: x + r() * spread, y: y + r() * .4, z: z + r() * spread, vx: r() * 2, vy: Math.random() * vy, vz: r() * 2, life: 1.6, s: .5 + Math.random() * 1.3 });
      const p = Math.random();
      p < ore ? c.setRGB(.03, .16, .62) : p < ore + gravel ? c.setRGB(.45, .45, .44) : c.setRGB(.36, .15, .07).multiplyScalar(.6 + Math.random() * .7);
      this.clodMesh.setColorAt(i, c);
    }
    this.clodMesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    this.wind.value += dt;
    // Ett liggende tre per bilde rettes etter bakken, i tilfelle den er endret under det.
    const lying = this.trees[this.turn = (this.turn + 1) % this.trees.length];
    if (lying.state === 2 && !this.moving.includes(lying)) this.moving.push(lying);
    const LIE = 5, FADE = 1.5;   // sekunder treet ligger, og tiden det bruker på å forsvinne
    if (this.moving.length) {
      this.moving = this.moving.filter(t => {
        const end = this.fallEnd(t); let keep = true;
        if (t.state === 1) {
          t.v += Math.sin(t.fall + .08) * 2.4 * dt; t.fall += t.v * dt;
          if (t.fall >= end) { t.fall = end; if (t.v > .6) this.onLand?.(t); t.v *= -.22; if (Math.abs(t.v) < .25) { t.state = 2; t.v = 0; } }
        } else {
          t.fall += (end - t.fall) * Math.min(1, dt * 6); t.pushed = false;
          t.age = (t.age ?? 0) + dt; t.sink = clamp((t.age - LIE) / FADE, 0, 1);
          if (t.sink >= 1) { t.state = 3; keep = false; }
        }
        t.y += (this.t.sample(t.x, t.z) + (t.state === 2 ? .15 : 0) - t.y) * Math.min(1, dt * 6);
        this.treeMesh.setMatrixAt(t.id, this.treeMatrix(t));
        return keep;
      });
      this.treeMesh.instanceMatrix.needsUpdate = true;
    }
    let rolled = false; const lim = HALF - 6;
    for (const r of this.rocks) {
      if (!r.awake) { if (Math.abs(this.t.sample(r.x, r.z) + r.r * r.sink - r.y) < .12) continue; r.awake = true; }
      rolled = true;
      r.sink += (.72 - r.sink) * Math.min(1, dt * 3);
      r.vy -= 9.81 * dt; r.x = clamp(r.x + r.vx * dt, -lim, lim); r.y += r.vy * dt; r.z = clamp(r.z + r.vz * dt, -lim, lim);
      const h = this.t.sample(r.x, r.z) + r.r * r.sink;
      if (r.y > h) continue;
      this.t.normal(r.x, r.z, AX); const vn = r.vx * AX.x + r.vy * AX.y + r.vz * AX.z;
      r.y = h;
      if (vn < 0) { r.vx -= AX.x * vn * 1.12; r.vy -= AX.y * vn * 1.12; r.vz -= AX.z * vn * 1.12; }
      const sp = Math.hypot(r.vx, r.vz), drag = Math.min(sp, 2.6 * dt);
      if (sp > 1e-4) {
        r.vx -= r.vx / sp * drag; r.vz -= r.vz / sp * drag;
        r.q.premultiply(Q.setFromAxisAngle(V.set(r.vz / sp, 0, -r.vx / sp), sp * dt / r.r));
      }
      if (sp < .1 && AX.y > .955 && Math.abs(r.vy) < .6) { r.awake = false; r.vx = r.vy = r.vz = 0; }
    }
    if (rolled) this.drawRocks();
    for (let i = 0; i < 300; i++) {
      const c = this.clods[i]; if (c.life <= 0) continue;
      c.life -= dt; c.vy -= 9.8 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      const h = this.t.sample(c.x, c.z);
      if (c.y < h) { c.y = h; c.vx *= .5; c.vz *= .5; c.vy = 0; }
      this.clodMesh.setMatrixAt(i, c.life <= 0 ? HIDE : M.compose(V.set(c.x, c.y, c.z), Q.setFromAxisAngle(UP, i), S.setScalar(c.s * Math.min(1, c.life * 2))));
      this.clodMesh.instanceMatrix.needsUpdate = true;
    }
  }
  save() { return { down: this.trees.filter(t => t.state).map(t => [t.id, t.x, t.z, t.dir]), felled: this.felled, rocks: this.rocks.map(r => [r.x, r.z]) }; }
  load(o) {
    for (const [id, x, z, dir] of o.down) {
      const t = this.trees[id]; if (!t) continue;
      Object.assign(t, { x, z, dir, state: 3 }); t.y = this.t.sample(x, z); this.treeMesh.setMatrixAt(id, this.treeMatrix(t));   // felte trær er ryddet bort
    }
    this.felled = o.felled;
    o.rocks.forEach(([x, z], i) => { const r = this.rocks[i]; if (r) Object.assign(r, { x, z, y: this.t.sample(x, z) + r.r * r.sink }); });
    this.treeMesh.instanceMatrix.needsUpdate = true; this.drawRocks();
  }
}
