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
  // burst > 0 kaster klumpene utover og opp med omtrent den farten, som ved en sprengning.
  emit(mix, vol, pos, vel, spread = .3, pv = .02, burst = 0) {
    vol = Math.min(vol, mix.v);
    if (vol < 1e-5) return;
    const k = Math.max(1, Math.round(vol / pv)), each = vol / k, part = { v: 0, ore: 0, gravel: 0 }, rnd = () => Math.random() - .5;
    for (let j = 0; j < k; j++) {
      part.v = part.ore = part.gravel = 0; pour(mix, part, each);
      const i = this.free();
      if (i < 0) { this.w.land(pos.x, pos.z, part.v, part.ore, part.gravel); continue; }
      this.p.set([pos.x + rnd() * spread, pos.y + rnd() * spread * .5, pos.z + rnd() * spread], i * 3);
      if (burst) { const a = Math.random() * 6.283, s = burst * (.25 + .75 * Math.random()), up = .35 + Math.random() * .9; this.v.set([Math.cos(a) * s, s * up, Math.sin(a) * s], i * 3); }
      else this.v.set([vel.x + rnd() * .9, vel.y + rnd() * .6, vel.z + rnd() * .9], i * 3);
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
        if (Math.random() < .2) w.dust(x, y + .2, z, .8 + Math.cbrt(m[a]) * 3);
      }
      if (done) { life[i] = 0; this.mesh.setMatrixAt(i, HIDE); continue; }
      const r = Math.cbrt(m[a] * .24);
      this.mesh.setMatrixAt(i, M.compose(V.set(x, y, z), Q.setFromEuler(E.set(i + life[i] * 4, i * 1.7, life[i] * 3)), S.setScalar(r)));
    }
    if (any || this.was) this.mesh.instanceMatrix.needsUpdate = true;
    this.was = any;
  }
}

// Partikler for støv, røyk, ild og gnister. Hver partikkel har egen farge, fart og levetid.
// add = 1 gir glødende partikler som legges oppå bildet, ellers dekker de som røyk.
export class Dust {
  constructor(scene) {
    const n = this.n = 1500; this.next = 0; this.light = { value: 1 }; this.d = Array.from({ length: n }, () => ({ life: 0 }));
    const g = this.geo = new THREE.BufferGeometry(), attr = (name, size) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage));
    attr('position', 3); attr('aSize', 1); attr('aColor', 4); attr('aSeed', 2);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uScale: { value: 800 }, uLight: this.light },
      vertexShader: `attribute float aSize;attribute vec4 aColor;attribute vec2 aSeed;uniform float uScale;varying vec4 vC;varying vec2 vS;
        void main(){vC=aColor;vS=aSeed;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=min(aSize*uScale/-mv.z,1000.);gl_Position=projectionMatrix*mv;}`,
      // Kanten bukter seg litt ulikt for hver partikkel, så skyene ikke ser ut som runde skiver. uLight demper røyk og støv om natta.
      fragmentShader: `varying vec4 vC;varying vec2 vS;uniform float uLight;
        void main(){vec2 p=gl_PointCoord*2.-1.;float a=atan(p.y,p.x),d=length(p)*(1.+.16*sin(a*3.+vS.x*6.3)+.1*sin(a*7.-vS.x*11.));
        float al=smoothstep(1.,.2,d)*vC.a;if(al<.004)discard;
        gl_FragColor=vec4(vC.rgb*mix(uLight,1.,vS.y)*al,al*(1.-vS.y));
        #include <colorspace_fragment>
      }` });
    const pts = new THREE.Points(g, this.mat); pts.frustumCulled = false; pts.renderOrder = 2; scene.add(pts);
  }
  // rate er hvor fort partikkelen dør (1 = ett sekund), grow hvor mye den vokser, drag luftmotstand og grav tyngdekraft.
  emit(o) {
    const d = this.d[this.next = (this.next + 1) % this.n];
    Object.assign(d, { vx: 0, vy: .5, vz: 0, size: 1, grow: 2.6, rate: .55, r: .62, g: .47, b: .36, a: .3, add: 0, grav: 0, drag: 0, life: 1, seed: Math.random() }, o);
  }
  puff(x, y, z, size = 1) { this.emit({ x, y, z, size, vx: (Math.random() - .5) * .8, vz: (Math.random() - .5) * .8 }); }
  update(dt) {
    const { position, aSize, aColor, aSeed } = this.geo.attributes, P = position.array, Sz = aSize.array, C = aColor.array, Se = aSeed.array;
    this.d.forEach((d, i) => {
      if (d.life <= 0) { if (C[i * 4 + 3]) C[i * 4 + 3] = 0; return; }
      d.life -= dt * d.rate; const k = Math.max(0, 1 - d.drag * dt);
      d.vx *= k; d.vz *= k; d.vy = d.vy * k - d.grav * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      P[i * 3] = d.x; P[i * 3 + 1] = d.y; P[i * 3 + 2] = d.z; Sz[i] = d.size * (1 + (1 - d.life) * d.grow);
      C[i * 4] = d.r; C[i * 4 + 1] = d.g; C[i * 4 + 2] = d.b; C[i * 4 + 3] = Math.max(0, d.life) * d.a * Math.min(1, (1 - d.life) * 10 + .25);
      Se[i * 2] = d.seed; Se[i * 2 + 1] = d.add;
    });
    position.needsUpdate = aSize.needsUpdate = aColor.needsUpdate = aSeed.needsUpdate = true;
  }
}
