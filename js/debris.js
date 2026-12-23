// Partikler for støv, røyk, ild og gnister. Klumpene av løs masse ligger i grains.js.
import * as THREE from 'three';

// Hver partikkel har egen farge, fart og levetid.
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
