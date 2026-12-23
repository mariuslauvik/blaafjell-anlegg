// Løsmasse i lufta: hver klump bærer et ekte volum og blir liggende der den lander.
import * as THREE from 'three';
import { HALF } from './world.js';
import { pour } from './terrain.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0), COL = new THREE.Color();

export class Debris {
  constructor(world, map) {
    const n = this.n = 2600; this.w = world; this.next = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.m = new Float32Array(n * 3); this.life = new Float32Array(n);
    this.mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ map, roughness: 1 }), n);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false; world.scene.add(this.mesh);
    for (let i = 0; i < n; i++) { this.mesh.setMatrixAt(i, HIDE); this.mesh.setColorAt(i, COL.set(1, 1, 1)); }
  }
  free() {
    for (let k = 0; k < this.n; k++) { const i = (this.next + k) % this.n; if (this.life[i] <= 0) { this.next = i + 1; return i; } }
    return -1;
  }
  // Slipper vol m³ fra mix som klumper på omtrent pv m³ hver.
  emit(mix, vol, pos, vel, spread = .3, pv = .02) {
    vol = Math.min(vol, mix.v);
    if (vol < 1e-5) return;
    const k = Math.max(1, Math.round(vol / pv)), each = vol / k, part = { v: 0, ore: 0, gravel: 0 }, rnd = () => Math.random() - .5;
    for (let j = 0; j < k; j++) {
      part.v = part.ore = part.gravel = 0; pour(mix, part, each);
      const i = this.free();
      if (i < 0) { this.w.land(pos.x, pos.z, part.v, part.ore, part.gravel); continue; }
      this.p.set([pos.x + rnd() * spread, pos.y + rnd() * spread * .5, pos.z + rnd() * spread], i * 3);
      this.v.set([vel.x + rnd() * .9, vel.y + rnd() * .6, vel.z + rnd() * .9], i * 3);
      this.m.set([part.v, part.ore, part.gravel], i * 3); this.life[i] = 8;
      const c = Math.random(), o = part.ore / part.v, g = part.gravel / part.v, b = .65 + Math.random() * .6;
      c < o ? COL.setRGB(.03, .16, .62) : c < o + g ? COL.setRGB(.5, .5, .48) : COL.setRGB(.36, .15, .07);
      this.mesh.setColorAt(i, COL.multiplyScalar(b));
    }
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    const { p, v, m, life, w } = this, t = w.t, bed = w.truck.bed, lim = HALF - 1; let any = false;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) continue;
      any = true;
      const a = i * 3; life[i] -= dt; v[a + 1] -= 9.81 * dt;
      const x = p[a] += v[a] * dt, y = p[a + 1] += v[a + 1] * dt, z = p[a + 2] += v[a + 2] * dt;
      let done = bed.catch(x, y, z, m[a], m[a + 1], m[a + 2]);
      if (!done && (Math.abs(x) > lim || Math.abs(z) > lim)) done = true;
      if (!done && (y <= t.sample(x, z) + .03 || life[i] <= 0)) {
        w.land(x, z, m[a], m[a + 1], m[a + 2]); done = true;
        if (Math.random() < .08) w.dust(x, y + .2, z, .8);
      }
      if (done) { life[i] = 0; this.mesh.setMatrixAt(i, HIDE); continue; }
      const r = Math.cbrt(m[a] * .24);
      this.mesh.setMatrixAt(i, M.compose(V.set(x, y, z), Q.setFromEuler(E.set(i + life[i] * 4, i * 1.7, life[i] * 3)), S.setScalar(r)));
    }
    if (any || this.was) this.mesh.instanceMatrix.needsUpdate = true;
    this.was = any;
  }
}

// Støv som stiger og tynnes ut.
export class Dust {
  constructor(scene) {
    const n = this.n = 260; this.next = 0; this.d = Array.from({ length: n }, () => ({ life: 0 }));
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n), 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uScale: { value: 800 } },
      vertexShader: 'attribute float aSize,aAlpha;uniform float uScale;varying float vA;void main(){vA=aAlpha;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=aSize*uScale/-mv.z;gl_Position=projectionMatrix*mv;}',
      fragmentShader: `varying float vA;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(.62,.47,.36,smoothstep(1.,.15,d)*vA);
        #include <colorspace_fragment>
      }` });
    const pts = new THREE.Points(g, this.mat); pts.frustumCulled = false; scene.add(pts);
  }
  puff(x, y, z, size = 1) {
    const d = this.d[this.next = (this.next + 1) % this.n];
    Object.assign(d, { x, y, z, size, life: 1, vx: (Math.random() - .5) * .8, vz: (Math.random() - .5) * .8 });
  }
  update(dt) {
    const P = this.geo.attributes.position.array, Sz = this.geo.attributes.aSize.array, Al = this.geo.attributes.aAlpha.array;
    this.d.forEach((d, i) => {
      if (d.life <= 0) { Al[i] = 0; return; }
      d.life -= dt * .55; d.x += d.vx * dt; d.z += d.vz * dt; d.y += dt * .5;
      P[i * 3] = d.x; P[i * 3 + 1] = d.y; P[i * 3 + 2] = d.z;
      Sz[i] = d.size * (1.2 + (1 - d.life) * 2.6); Al[i] = Math.max(0, d.life) * .3;
    });
    for (const a of Object.values(this.geo.attributes)) a.needsUpdate = true;
  }
}
