// Maskinene: modell, styring og arbeid. Lokalt er +z framover, +x til venstre og y regnes fra bakken.
import * as THREE from 'three';
import { HALF, clamp, lerp } from './world.js';
import { newMix } from './terrain.js';
import { Body, stepVehicle, GRAV } from './physics.js';
import { Bed, pebble, vProfile } from './grains.js';
import { loadModel, DumperRig, DozerRig, ExcavatorRig } from './maskinmodeller.js';
import { Masse } from './masse.js';
import { BladeField } from './jord.js';
const ACC = new THREE.Vector3(), UPV = new THREE.Vector3(), QB = new THREE.Quaternion();
import { EXCAVATORS, TRUCKS, DOZERS, LOADERS } from './sizes.js';
export { TRUCKS };
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const mat = (color, roughness, metalness, o) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
// Brukt lakk: ujevn glans, riper ned til grunningen og søle som sitter tettest nederst på maskinen.
// mpos er punktets plass på maskinen i hvilestilling, så mønsteret følger delene når de beveger seg.
const WEAR = `
float wh(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float wn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(wh(i),wh(i+vec3(1,0,0)),f.x),mix(wh(i+vec3(0,1,0)),wh(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(wh(i+vec3(0,0,1)),wh(i+vec3(1,0,1)),f.x),mix(wh(i+vec3(0,1,1)),wh(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
function worn(m, chip, wear, dirt) {
  m.userData.worn = true; m.customProgramCacheKey = () => 'worn';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uChip: { value: new THREE.Color(chip) }, uWear: { value: wear }, uDirt: { value: dirt } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 mpos;varying vec3 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=mpos;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uChip;uniform float uWear,uDirt;varying vec3 vM;' + WEAR)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float w1=wn(vM*1.7)*.6+wn(vM*5.3)*.4,w2=wn(vM*19.)*.6+wn(vM*47.)*.4;
        float chip=smoothstep(.76,.80,wn(vM*vec3(38.,38.,10.)+3.)*.72+w1*.28)*uWear;
        float mud=smoothstep(1.9,.6,vM.y+(w1-.5)*1.1);
        mud=clamp(mud*smoothstep(.42,.78,w1*.5+w2*.5+mud*.15)+smoothstep(.68,.84,w1)*.12,0.,1.)*uDirt;
        diffuseColor.rgb*=.84+.3*w1;
        diffuseColor.rgb=mix(diffuseColor.rgb,uChip,chip);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.25,.125,.065)*(.65+.7*w2),mud);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        roughnessFactor=mix(clamp(roughnessFactor+(w1-.5)*.4-chip*.15,.05,1.),1.,mud);
        metalnessFactor=mix(mix(metalnessFactor,.85,chip),0.,mud);`);
  };
  return m;
}
const YEL = worn(mat(0xe9a20a, .36, .25), 0x54402f, 1, .9), DARK = worn(mat(0x25282c, .55, .45), 0x6f7377, .7, 1), STEEL = worn(mat(0x9a9da0, .32, .9), 0x9a9da0, 0, .85);
const ROD = mat(0xe6e8ea, .1, 1), DRUM = mat(0xa9acae, .45, .55);
const GLASS = mat(0x0b181d, .04, .95, { envMapIntensity: 1.6 }), TYRE = worn(mat(0x111112, .92, 0, { side: THREE.DoubleSide }), 0x111112, 0, 1);
const ORANGE = mat(0xf2671a, .45, .2), AMBER = mat(0xff8a00, .25, 0, { emissive: 0xff6a00, emissiveIntensity: 1.8 }), RED = mat(0xb01208, .3, 0, { emissive: 0xa00c04, emissiveIntensity: .9 });
function paint(w, h, draw, o) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: t, roughness: .55, metalness: .1, ...o });
}
// Gule og svarte varselstriper.
const STRIPE = paint(256, 64, (g, w, h) => {
  g.fillStyle = '#e9a20a'; g.fillRect(0, 0, w, h); g.fillStyle = '#17181a';
  for (let x = -h; x < w + h; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, h); g.lineTo(x + 32 + h, 0); g.lineTo(x + h, 0); g.fill(); }
});
STRIPE.map.wrapS = THREE.RepeatWrapping; STRIPE.map.repeat.x = 2;
const LAMP = mat(0xfff6d8, .3, 0, { emissive: 0xffe9a8, emissiveIntensity: 1.2 });
const H = 1 / 120, Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const C = new THREE.Vector3(), D = new THREE.Vector3(), Pc = new THREE.Vector3(), Vp = new THREE.Vector3(), Vq = new THREE.Vector3(), F = new THREE.Vector3(), T = new THREE.Vector3();
let SOIL = null;
export const useSoilMap = map => { SOIL = map; };

function put(parent, geo, m, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
}
const box = (p, m, w, h, d, x, y, z) => put(p, new RoundedBoxGeometry(w, h, d, 2, Math.min(.06, Math.min(w, h, d) * .3)), m, x, y, z);
// Navn og nummer på siden av maskinen. side er 1 for venstre side og -1 for høyre.
function decal(p, text, w, h, side, x, y, z) {
  const m = paint(512, Math.round(512 * h / w), (g, cw, ch) => {
    g.fillStyle = '#17181a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${ch * .8}px "Barlow Condensed","Arial Narrow",sans-serif`;
    g.fillText(text, cw / 2, ch * .54, cw * .96);
  }, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(side * Math.PI / 2), m); o.position.set(x + side * .012, y, z); o.receiveShadow = true; p.add(o);
}
function beacon(p, x, y, z) { cyl(p, DARK, .075, .05, x, y, z); put(p, new THREE.CylinderGeometry(.055, .07, .13, 14), AMBER, x, y + .09, z); }
// Regner ut mpos for alle lakkerte deler. Deler som alltid står i jorda, merkes med userData.dirty.
function dress(model) {
  model.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3();
  model.traverse(o => {
    if (!o.isMesh || !o.material.userData.worn || o.geometry.attributes.mpos) return;
    let dirty = false; for (let a = o; a && a !== model; a = a.parent) dirty ||= !!a.userData.dirty;
    M.multiplyMatrices(inv, o.matrixWorld);
    const p = o.geometry.attributes.position, out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); out[i * 3] = v.x; out[i * 3 + 1] = dirty ? 0 : v.y; out[i * 3 + 2] = v.z; }
    o.geometry.setAttribute('mpos', new THREE.BufferAttribute(out, 3));
  });
}
const cyl = (p, m, r, l, x, y, z) => put(p, new THREE.CylinderGeometry(r, r, l, 16), m, x, y, z);
const BOARD = new THREE.BoxGeometry(1, 1, 1);   // en planke på én meter hver vei, som strekkes til påbygde karmer
// Sideprofil (z, y) som trekkes ut i bredden. Karosserideler får avrundede hjørner og myke kanter,
// tynne plater (liten bevel) beholder skarpe hjørner.
function prof(p, m, pts, w, x = 0, bevel = .07) {
  const s = new THREE.Shape(), n = pts.length, soft = bevel > .03, rad = soft ? .12 : 0;
  pts.forEach(([z, y], i) => {
    if (!soft) return i ? s.lineTo(z, y) : s.moveTo(z, y);
    const [az, ay] = pts[(i + n - 1) % n], [bz, by] = pts[(i + 1) % n], la = Math.hypot(az - z, ay - y), lb = Math.hypot(bz - z, by - y);
    const ra = Math.min(rad, la * .45) / la, rb = Math.min(rad, lb * .45) / lb, sz = z + (az - z) * ra, sy = y + (ay - y) * ra;
    if (i) s.lineTo(sz, sy); else s.moveTo(sz, sy);
    s.quadraticCurveTo(z, y, z + (bz - z) * rb, y + (by - y) * rb);
  });
  let g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: soft ? 4 : 2, steps: 1, curveSegments: 6 });
  g.translate(0, 0, -(w - bevel * 2) / 2).rotateY(-Math.PI / 2);
  if (soft) g = toCreasedNormals(g, .7);
  return put(p, g, m, x);
}
// Stående plate som er bredere oppe enn nede: halv bredde nede og oppe, høyde og tykkelse. Midtstilt.
function slab(lo, hi, h, d) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([[-lo, -h / 2], [lo, -h / 2], [hi, h / 2], [-hi, h / 2]].map(p => new THREE.Vector2(...p))), { depth: d, bevelEnabled: false });
  return g.translate(0, 0, -d / 2);
}
// Slår sammen enkle former til én, så hvert hjul bare tegnes én gang.
function merge(geos) {
  const g = new THREE.BufferGeometry(), flat = geos.map(o => o.index ? o.toNonIndexed() : o);
  for (const n of ['position', 'normal']) g.setAttribute(n, new THREE.Float32BufferAttribute(flat.flatMap(o => Array.from(o.attributes[n].array)), 3));
  return g;
}
function wheel(p, r, w, x, y, z) {
  const g = new THREE.Group(), spin = new THREE.Group(); g.position.set(x, y, z); g.add(spin); p.add(g);
  const pts = [[r * .58, -w / 2], [r * .9, -w / 2], [r, -w * .36], [r, w * .36], [r * .9, w / 2], [r * .58, w / 2]].map(a => new THREE.Vector2(...a));
  const lugs = Array.from({ length: 18 }, (_, k) => new THREE.BoxGeometry(w * .5, .07, .13).rotateY(k % 2 ? .5 : -.5).translate((k % 2 ? 1 : -1) * w * .2, r, 0).rotateX(k / 18 * 6.283));
  put(spin, merge([new THREE.LatheGeometry(pts, 28).rotateZ(-Math.PI / 2), ...lugs]), TYRE);
  put(spin, new THREE.CylinderGeometry(r * .6, r * .6, w * .7, 20).rotateZ(Math.PI / 2), YEL);
  put(spin, new THREE.CylinderGeometry(r * .22, r * .22, w * .8, 10).rotateZ(Math.PI / 2), DARK);
  put(spin, merge(Array.from({ length: 8 }, (_, k) => new THREE.CylinderGeometry(r * .045, r * .045, w * .76, 6).rotateZ(Math.PI / 2).translate(0, r * .42, 0).rotateX(k / 8 * 6.283))), STEEL);
  spin.userData.dirty = true;
  g.spin = spin; return g;
}
const PAD = new THREE.Matrix4();
function track(p, x, len, r, w) {
  const c = len / 2 - r, pts = [];
  for (let k = 0; k <= 10; k++) { const a = -Math.PI / 2 + k / 10 * Math.PI; pts.push([c + Math.cos(a) * r, r + Math.sin(a) * r]); }
  for (let k = 0; k <= 10; k++) { const a = Math.PI / 2 + k / 10 * Math.PI; pts.push([-c + Math.cos(a) * r, r + Math.sin(a) * r]); }
  prof(p, TYRE, pts, w, x, .02);
  prof(p, DARK, pts.map(([z, y]) => [z * .86, r + (y - r) * .62]), w + .1, x, .02);
  for (let k = -2; k <= 2; k++) put(p, new THREE.CylinderGeometry(r * .42, r * .42, w + .14, 12).rotateZ(Math.PI / 2), STEEL, x, r * .5, k * c * .42);
  for (const s of [-1, 1]) put(p, new THREE.CylinderGeometry(r * .8, r * .8, w + .14, 14).rotateZ(Math.PI / 2), STEEL, x, r, s * c);
  const per = 4 * c + 2 * Math.PI * r, n = Math.round(per / .3), pads = new THREE.InstancedMesh(new THREE.BoxGeometry(w + .06, .07, .19), STEEL, n);
  pads.frustumCulled = false; pads.castShadow = pads.receiveShadow = true; p.add(pads);
  return dist => {
    for (let k = 0; k < n; k++) {
      let s = (((k / n) * per - dist) % per + per) % per, z, y, a;
      if (s < 2 * c) { z = -c + s; y = 0; a = 0; }
      else if ((s -= 2 * c) < Math.PI * r) { a = s / r; z = c + Math.sin(a) * r; y = r - Math.cos(a) * r; a = -a; }
      else if ((s -= Math.PI * r) < 2 * c) { z = c - s; y = 2 * r; a = 0; }
      else { s -= 2 * c; a = s / r; z = -c - Math.sin(a) * r; y = r + Math.cos(a) * r; a = -a; }
      pads.setMatrixAt(k, PAD.makeRotationX(a).setPosition(x, y, z));
    }
    pads.instanceMatrix.needsUpdate = true;
  };
}
// Lasten i skuffa vises som småstein, de samme som faller ut når den tømmes. De nederste vises først, så haugen vokser med lasten.
function heap(p, w, d) {
  const n = Math.round(320 * Math.sqrt(w * d / .25)), m = new THREE.InstancedMesh(pebble(), new THREE.MeshStandardMaterial({ roughness: 1, map: SOIL }), n);
  const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), rnd = i => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };
  const spots = Array.from({ length: n }, (_, i) => { const r = Math.sqrt(rnd(i + 1)), ang = rnd(i + 7) * 6.283; return [Math.cos(ang) * r * w, rnd(i + 13) * (1 - r * r) * .95, Math.sin(ang) * r * d, .07 + rnd(i + 19) * .05]; }).sort((u, v) => u[1] - v[1]);
  spots.forEach(([x, y, z, sz], i) => m.setMatrixAt(i, M4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(i * 1.3, i * 2.1, i * .7)), new THREE.Vector3(sz, sz * .85, sz))));
  m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; p.add(m);
  let key = -1;
  m.show = (mix, cap) => {
    const f = clamp(mix.v / cap, 0, 1); m.count = Math.round(n * f); m.visible = m.count > 0; if (!m.visible) return;
    const o = mix.ore / mix.v, gr = mix.gravel / mix.v, k = Math.round(o * 12) * 100 + Math.round(gr * 12);
    if (k === key) return;
    key = k;   // fargene settes bare på nytt når blandingen har endret seg merkbart, så haugen ikke flimrer
    for (let i = 0; i < n; i++) { const u = rnd(i + 31), b = .6 + rnd(i + 43) * .65; u < o ? c.setRGB(.03, .16, .62) : u < o + gr ? c.setRGB(.5, .5, .48) : c.setRGB(.36, .15, .07); m.setColorAt(i, c.multiplyScalar(b)); }
    m.instanceColor.needsUpdate = true;
  };
  return m;
}
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
// Fartsmodus: toppfarten senkes, men trekkraften er den samme, så treg modus gir finkontroll med full kraft.
/* Ferdige maskinmodeller. De ligger lokalt i mappa modeller/, som ikke følger med i repoet. Finnes fila, brukes modellen.
   Mangler den, bygges maskinen av kode som før. Modellene lastes én gang før maskinene lages, og hver maskin får sin egen kopi av delene. */
const READY = {};
export async function loadMachineModels() {
  if (new URLSearchParams(globalThis.location?.search).has('kodebygd')) return [];   // ?kodebygd i adressen gir de kodebygde maskinene, for sammenligning
  await Promise.all([['dumper', 'modeller/cat_745c.glb'], ['dozer', 'modeller/dozer_d5k2.glb'], ['dozer1', 'modeller/dozer_d9l.glb'], ['dozer2', 'modeller/dozer_d11.glb'], ['excavator', 'modeller/grave_395.glb']].map(async ([key, url]) => { try { READY[key] = await loadModel(url); } catch { /* fila finnes ikke her */ } }));
  for (const key of ['dozer', 'dozer1', 'dozer2']) if (READY[key]) {
    // Spillet modellen kommer fra, maler noen flater i etterkant. Her får de farge én gang: beltesko av stål og gult tak.
    const steel = mat(0x2a2c2f, .62, .7);
    READY[key].scene.traverse(o => {
      if (/^hose_segment/.test(o.name)) o.visible = false;   // en mal som kildespillet kopierer til slanger, ikke en del av maskinen
      if (!o.isMesh) return;
      if (/^track_/.test(o.name) || /^track_/.test(o.parent?.name ?? '')) o.material = steel;
      else if (o.material.name === 'materiale6') { o.material.vertexColors = false; o.material.color.setRGB(.8, .33, .02); o.material.needsUpdate = true; }
    });
  }
  if (READY.excavator) {
    // Smådeler kaster ikke skygge. Det sparer mange tegnekall uten at det synes.
    const g = READY.excavator; g.scene.updateWorldMatrix(true, true);
    g.scene.traverse(o => { if (o.isMesh && /^(cab_|wiper|cat_shoe|cat_wheel)/.test(o.name + '|' + (o.parent?.name ?? ''))) o.castShadow = false; });
    // Tennene: punktet på skuffa lengst fra festet, målt i festets egne mål (framover, opp). Skuffas midte brukes til å legge massen i den.
    const inv = g.parts.coupler.matrixWorld.clone().invert(), p = g.parts.bucket.geometry.attributes.position, m = g.parts.bucket.matrixWorld.clone().premultiply(inv); let far = 0; const tooth = [0, 0], mid = [0, 0];
    for (let i = 0; i < p.count; i++) { T.fromBufferAttribute(p, i).applyMatrix4(m); mid[0] += T.z / p.count; mid[1] += T.y / p.count; const d = Math.hypot(T.z, T.y); if (d > far) { far = d; tooth[0] = T.z; tooth[1] = T.y; } }
    g.tooth = tooth; g.mid = mid;
  }
  return Object.keys(READY);
}
function instance(key) {
  const src = READY[key]; if (!src) return null;
  const scene = src.scene.clone(true), parts = {}; scene.traverse(o => { parts[o.name] = o; });
  return { scene, parts, rig: src.rig, src };
}
// Dumpermodellen er en større maskin enn dumperen i spillet. Med denne skalaen og forskyvningen står for- og bakakselen der fysikken har dem.
const DUMPER_FIT = { scale: .8, z: 1.5, axles: [[2.574, 1.12], [-.958, 1.04], [-2.77, 1.04]], r: .778, bedAt: [0, 1.2984, -2.988] };
// Kassa på modellen, i dumperens egne mål: tallene fra modellens innstillinger ganger skalaen.
const DUMPER_BED = vProfile({ fh: .256, rh: 1.096, fy: .192, ky: 1.06, ry: 1.28, zf: 3.4, zc: .64, zl: -.928, rise: .48, lean: .511 });
// Bulldosermodellen har smalere sporvidde enn bulldoseren i spillet. Med denne skalaen står beltene der fysikken har dem, og midten av beltene i maskinens midte.
// pivot og edge er leddet til skyvearmen og eggen på skjæret i modellens egne mål (framover, opp). bz er eggen foran maskinens midte, blade skjærbredden.
const DOZER_FIT = { scale: 1.32, y: .12, z: .652, bz: 3.7, pivot: [.116, .503], edge: [2.306, .145], blade: 2.89, cab: [0, 3.05, -.6], rear: -2.28 };   // y løfter modellen så beltekammene står på bakken
// Hver størrelse har sin egen modell: D5K2 på den minste, D9L på den mellomste og D11 på den største. Mangler en fil, brukes D5K2.
// cav er hvor dypt skjæret buer bak eggen, top hvor høyt det er, begge i maskinens mål før størrelsen ganges inn. ownRipper: modellen har river selv.
// dy retter høyden: så mye lå eggen på modellen over der skjæret faktisk kutter, målt i spillet.
Object.assign(DOZER_FIT, { key: 'dozer', x: 0, cav: .435, top: 1.2, canAngle: true, dy: .28 });
const DOZER_FITS = [DOZER_FIT,
  { key: 'dozer1', scale: .872, x: 0, y: .064, z: -.032, pivot: [-.852, .88], edge: [4.33, .413], blade: 4.47, rear: -4.3, cav: .75, top: 1.65, ownRipper: true, dy: -.06 },
  { key: 'dozer2', scale: .795, x: .017, y: .044, z: -.05, pivot: [-1.048, .961], edge: [5.1, .055], blade: 6.77, rear: -2.6, cav: .9, top: 2.5, dy: -.44 }];
for (const F of DOZER_FITS) { F.bz ??= +(F.edge[0] * F.scale + F.z).toFixed(3); F.R = Math.hypot(F.edge[0] - F.pivot[0], F.edge[1] - F.pivot[1]); F.a0 = Math.atan2(F.edge[1] - F.pivot[1], F.edge[0] - F.pivot[0]); }
// Måler skjæret på modellen, slik at jorda møter akkurat det stålet du ser: hvor eggen er, og hvor langt fram stålet står i 5 × 8 punkter fra midten og ut, og fra eggen og opp.
// Alt er i maskinens mål før størrelsen ganges inn. Skjæret krympes like mye i alle retninger til bredden spillet bruker.
const BLADES = new Map(), FRONT = 5200, CUT = 3.2e4;      // motstand: newton per kubikkmeter jord foran skjæret, og per kvadratmeter jord som skjæres
function measureBlade(rig, F, model, key, width) {
  const u = width / (F.blade * F.scale), blade = rig.p.d5_blade; blade.scale.setScalar(u); if (BLADES.has(key)) return BLADES.get(key);
  rig.update({}); model.updateWorldMatrix(true, true); const inv = model.matrixWorld.clone().invert(), list = [], ray = new THREE.Raycaster(), dir = new THREE.Vector3(0, 0, -1).transformDirection(model.matrixWorld), v = new THREE.Vector3(), box = new THREE.Box3(), hw = width / 2;
  blade.traverse(o => { if (o.isMesh) { list.push(o); const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv)); } });
  const hit = (x, y) => { ray.set(v.set(x + F.x, y, 12).applyMatrix4(model.matrixWorld), dir); const h = ray.intersectObjects(list, false)[0]; return h ? h.point.applyMatrix4(inv).z : null; }, pv = rig.p.d5_frame.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
  let ey = box.min.y, ez = null; for (; ey < box.max.y; ey += .01) { ez = hit(.13 * hw, ey); if (ez !== null && ez > box.max.z - 1.2 * F.scale) break; ez = null; }
  const top = box.max.y - ey - .04, f = new Float32Array(40);
  for (let c = 0; c < 5; c++) { let last = null; const x = Math.max(.04, Math.min(.94, c / 4)) * hw, col = []; for (let r = 0; r < 8; r++) col.push(hit(x, ey + .02 + (top - .02) * r / 7)); if (c) for (let r = 1; r < 8; r++) if (col[r] === null) col[r] = f[r * 5 + c - 1] + ez;      // hjørnene som er skåret av, følger punktet innenfor
    for (let r = 7; r >= 0; r--) if (col[r] !== null) last = col[r]; for (let r = 0; r < 8; r++) { if (col[r] !== null) last = col[r]; f[r * 5 + c] = last - ez; } }
  const M = { u, f, top, py: pv.y, pz: pv.z, R: Math.hypot(ez - pv.z, ey - pv.y), a0: Math.atan2(ey - pv.y, ez - pv.z), cav: Math.max(.05, -Math.min(...f)) }; BLADES.set(key, M); return M;
}
const dozerFit = size => { const F = DOZER_FITS[size] ?? DOZER_FIT; return READY[F.key] ? F : DOZER_FIT; };
// Gravemaskinmodellen (Cat 395). Med denne skalaen står beltene der fysikken har dem. Overvogna dreier om maskinens midte.
const EXC_FIT = { scale: .817, y: .06 };
const PAINT = mat(new THREE.Color().setRGB(.8, .33, .02), .55, .25);   // samme gule som modellene har i punktene
// Tallene på en maskin som gjesten trenger for å tegne den og vise den i instrumentene.
const NET = ['steer', 'tilt', 'blade', 'bladeA', 'rip', 'lift', 'open', 'phase', 'bore', 'cap', 'bladeW', 'fuel', 'tank', 'gear', 'cond', 'effort', 'slip', 'work', 'pushed'];
export const GEARS = [['Treg', .35], ['Middels', .65], ['Rask', 1]];

class Machine {
  // o: mass (kg), box (bredde, høyde, lengde), comH (tyngdepunktets høyde), clear (bakkeklaring), top (takhøyde)
  constructor(world, o) {
    Object.assign(this, { w: world, comH: o.comH, baseMass: o.mass, wheels: [], hull: [], balls: [], load: newMix(), steer: 0, dist: 0, slip: 0, effort: 0, ram: .12, gear: 2, fuel: 100, tank: 100, cond: 1,
      hullK: 49 * o.mass, hullC: 7 * o.mass, nearTrees: [], nearRocks: [], px: 0, pz: 0 });
    this.body = new Body(o.mass, ...o.box);
    this.root = new THREE.Group(); world.scene.add(this.root);
    this.model = new THREE.Group(); this.model.position.y = -o.comH; this.root.add(this.model);
    const [bw, , bl] = o.box;
    for (const x of [-bw / 2, bw / 2]) for (const z of [-bl / 2, bl / 2])
      this.hull.push(new THREE.Vector3(x, o.clear - o.comH, z), new THREE.Vector3(x * .8, o.top - o.comH, z * .6));
  }
  get x() { return this.body.pos.x; } get z() { return this.body.pos.z; } get y() { return this.body.pos.y - this.comH; }
  get fwd() { return this.body.dir(Z, F); }
  get yaw() { const f = this.fwd; return Math.atan2(f.x, f.z); }
  get speed() { return this.body.vel.dot(this.fwd); }
  get slope() { const f = this.fwd; return f.y / Math.hypot(f.x, f.z); }
  // Hvor mye av trekkraften som er i bruk akkurat nå, fra 0 til 1.
  get strain() { let used = 0, all = 0; for (const w of this.wheels) if (w.N) { used += Math.abs(w.jf) / H; all += w.fmax; } return all ? Math.min(1, used / all) : 0; }
  // Lasten maskinen bærer eller skyver, i kilo.
  // Malm er tyngre enn jord: 2 600 mot 1 700 kilo per kubikkmeter løs masse.
  get payload() { const v = this.bed ? this.bed.volume : this.pushed > 0 ? this.pushed : this.load.v, ore = this.bed ? this.bed.oreVolume : this.pushed > 0 ? 0 : this.load.ore; return v * 1700 + ore * 900; }
  // Tom tank gir krypefart. En maskin under 40 % tilstand mister gradvis kraft, og på null kryper den.
  get pace() { return GEARS[this.gear][1] * (this.fuel > 0 ? 1 : .3) * (this.cond <= 0 ? .3 : this.cond < .4 ? .55 + .45 * this.cond / .4 : 1); }
  // o: n (antall hjul), freq og zeta (fjæring), rest (fjærvei), fmax (N), vmax (m/s), muF/muL (grep langs og på tvers)
  addWheel(x, z, r, o) {
    const share = this.baseMass / o.n, k = share * (2 * Math.PI * o.freq) ** 2, sag = share * GRAV / k;
    const w = { at: new THREE.Vector3(x, r + o.rest - sag - this.comH, z), r, rest: o.rest, min: .04, len: o.rest - sag, k, maxN: share * GRAV * (o.maxK ?? 4), c: 2 * o.zeta * Math.sqrt(k * share),
      steers: !!o.steers, steer: 0, thr: 0, fmax: o.fmax, vmax: o.vmax, muF: o.muF ?? 1, muL: o.muL ?? 1, brake: 1, rr: .03, grip: .7, N: 0, jf: 0, jl: 0, vf: 0,
      P: new THREE.Vector3(), n: new THREE.Vector3(0, 1, 0), side: Math.sign(x) };
    this.wheels.push(w); return w;
  }
  // Bakerste bærepunkt på hver side legger igjen beltesporet.
  addTracks(halfW, zs, o) { for (const s of [1, -1]) zs.forEach((z, k) => { const w = this.addWheel(s * halfW, z, .3, { ...o, n: zs.length * 2 }); w.servo = true; if (!k) { w.mark = o.mark ?? .62; w.kind = 1; } }); }
  ball(x, y, z, r) { this.balls.push({ c: new THREE.Vector3(x, y - this.comH, z), r }); }
  driveTracks(inp, mix = 1) {
    this.steer = inp.steer;
    // I bratt utforbakke holder føreren igjen, så maskinen kryper over kanten i stedet for å stupe.
    const down = -this.fwd.y * Math.sign(inp.thr), ease = clamp(1 - (down - .3) * 2.2, .3, 1);
    // Ved rygging snus svingen, så A og D flytter maskinen samme vei på skjermen som når den kjører framover (som en bil).
    const steer = inp.thr < -.1 ? -inp.steer : inp.steer;
    // Under kjøring stopper det indre beltet helt, slik en doser svinger med brems på den ene siden. Stående går beltene hver sin vei.
    // Beltene må skli sidelengs for å dreie, så sidegrepet slippes bare mens det svinges. Ellers står de fast sidelengs.
    for (const w of this.wheels) {
      w.thr = clamp(inp.thr - w.side * steer * (Math.abs(inp.thr) > .1 ? mix : .5), -1, 1) * ease * this.pace;
      w.muL = inp.steer ? Math.min(w.muL0 ??= w.muL, .4) : (w.muL0 ??= w.muL);
    }
  }
  // Setter maskinen rett ned på bakken, i ro.
  place(x, z, yaw) { if (!this.dressed) { this.dressed = true; dress(this.model); }
    const b = this.body; b.quat.setFromAxisAngle(Y, yaw); b.inv.copy(b.quat).invert(); b.vel.set(0, 0, 0); b.ang.set(0, 0, 0);
    let top = -1e9;
    for (const w of this.wheels) { b.dir(w.at, C); top = Math.max(top, this.w.t.sample(x + C.x, z + C.z)); w.len = w.rest; w.gy = null; w.gv = 0; }
    b.pos.set(x, top + this.comH + .05, z); this.px = x; this.pz = z; this.pose();
  }
  pose() { this.root.position.copy(this.body.pos); this.root.quaternion.copy(this.body.quat); this.root.updateMatrixWorld(true); }
  point(lx, ly, lz, out) { return this.body.toWorld(out.set(lx, ly - this.comH, lz), out); }
  at(lx, lz) { this.point(lx, 0, lz, T); return [T.x, T.z]; }
  local(x, z) { const dx = x - this.x, dz = z - this.z, a = this.yaw, s = Math.sin(a), c = Math.cos(a); return [dx * c - dz * s, dx * s + dz * c]; }
  step(dt, inp) {
    const nat = this.w.nature, x = this.x, z = this.z;
    this.nearTrees = nat.trees.filter(t => Math.abs(t.x - x) < 16 && Math.abs(t.z - z) < 16);
    this.nearRocks = nat.rocks.filter(r => Math.abs(r.x - x) < 8 && Math.abs(r.z - z) < 8);
    this.control(dt, inp);
    if (inp.active) this.fuel = Math.max(0, this.fuel - dt * (.012 + .16 * this.effort + (this.work > .001 ? .06 : 0)) * (this.thirst ?? 1));   // liter diesel
    // Slitasje: rundt 40 timer hardt arbeid fra ny til utslitt, og 40 % saktere med maskinhall.
    if (inp.active) this.cond = Math.max(0, this.cond - dt * (this.effort * .7 + (this.work > .001 || this.pushed > 0 ? .3 : 0)) / 144000 * (this.w.progress?.has('hall') ? .6 : 1));
    const n = Math.max(1, Math.round(dt / H)), h = dt / n;
    for (let k = 0; k < n; k++) { stepVehicle(this, h, this.w.t); this.forces?.(h); this.collide(h); }
    // Kartkanten og dypt vann stopper maskinen.
    const b = this.body, lim = HALF - 9;
    if (Math.abs(b.pos.x) > lim || Math.abs(b.pos.z) > lim || this.w.t.sample(b.pos.x, b.pos.z) < -1.3) { b.pos.x = this.px; b.pos.z = this.pz; b.vel.x *= -.2; b.vel.z *= -.2; }
    this.px = b.pos.x; this.pz = b.pos.z;
    this.pose(); this.ground(dt, inp); this.after(dt, inp);
  }
  // Det hjul og belter gjør med bakken, og det bakken gjør med dem.
  ground(dt, inp) {
    const t = this.w.t; let spin = 0, down = 0;
    for (const w of this.wheels) {
      if (!w.N) continue;
      down++;
      const i = t.index(w.P.x, w.P.z), soft = Math.min(1, t.loose[i] * 3) * (1 - t.pack[i]), moving = Math.abs(w.vf) > .15;
      // Rullemotstand etter underlag: pakket vei ruller lett, gress og upakket jord holder igjen, og løs masse aller mest.
      w.grip = t.grip(w.P.x, w.P.z); w.rr = (t.grass[i] > .5 ? .09 : lerp(.075, .02, t.pack[i])) + .22 * soft * (w.float ?? 1);
      if (w.mark) this.w.marks?.stamp(w, w.slipping ? .85 : .4 + .3 * soft);
      t.press(i, dt * w.N * (w.spread ?? 1) / 3e4 * (moving || w.slipping ? 1 : .6));
      if (moving) t.wear(i, w.N * (w.spread ?? 1), dt * Math.abs(w.vf) * 1.2);   // vekten presser bakken også når maskinen står stille
      if (w.slipping && Math.abs(w.thr) > .3) { spin++; if (Math.random() < .25) this.w.nature.spray(w.P.x, w.P.y + .15, w.P.z, 1, null, .4, 3); }
      if (moving && t.grass[i] < .5 && t.pack[i] < .95 && Math.random() < Math.abs(w.vf) * dt * .5) this.w.dust(w.P.x, w.P.y + .3, w.P.z, 1 + Math.abs(w.vf) * .15);
    }
    const stuck = spin >= this.wheels.length / 2 && Math.abs(this.speed) < .5 && Math.abs(inp.thr) > .3;
    this.slip = stuck ? this.slip + dt : Math.max(0, this.slip - dt * 2);
    if (this.slip > 1.2 && inp.active) this.w.say(this.slope * Math.sign(inp.thr) > .2 ? 'For bratt! Slak ut bakken eller legg veien i sving.' : 'Hjulene spinner. Pakk massen eller legg grus.');
    if (!down && this.body.dir(Y, C).y < .3 && inp.active) this.w.say('Maskinen har veltet. Trykk R for å rette den opp.');
    this.dist += this.speed * dt; this.effort = Math.max(Math.abs(inp.thr), Math.abs(inp.steer) * .6);
  }
  collide(h) {
    const b = this.body, nat = this.w.nature;
    for (const ball of this.balls) {
      b.toWorld(ball.c, C);
      for (const o of this.w.machines) {
        if (o === this) continue;
        for (const ob of o.balls) {
          o.body.toWorld(ob.c, D); D.subVectors(C, D); const d = D.length(), pen = ball.r + ob.r - d;
          if (pen <= 0 || d < 1e-3) continue;
          D.multiplyScalar(1 / d); Pc.copy(C).addScaledVector(D, -ball.r);
          const vn = b.velAt(Pc, Vp).sub(o.body.velAt(Pc, Vq)).dot(D), m = Math.min(b.mass, o.body.mass), j = Math.max(0, 40 * m * pen - 4 * m * vn) * h;
          b.impulse(D, j, Pc); o.body.impulse(D, -j, Pc);
        }
      }
      for (const o of this.w.obstacles) this.cylinder(o.x, o.z, o.r, ball.r, h, 1e12);
      for (const t of this.nearTrees) {
        if (t.state === 2) nat.pushLog(t, C, ball.r, b, h);
        else if (t.state === 0 && C.y - ball.r < t.y + 5 && this.cylinder(t.x, t.z, .24 * t.size, ball.r * .9, h, 1.6e5 * t.size * t.size / this.ram)) nat.fell(t, Math.atan2(-D.x, -D.z));
      }
      for (const r of this.nearRocks) {
        D.set(C.x - r.x, C.y - r.y, C.z - r.z); const d = D.length(), pen = ball.r + r.r - d;
        if (pen <= 0 || d < 1e-3) continue;
        D.multiplyScalar(1 / d); Pc.copy(C).addScaledVector(D, -ball.r); b.velAt(Pc, Vp);
        const vn = (Vp.x - r.vx) * D.x + (Vp.y - r.vy) * D.y + (Vp.z - r.vz) * D.z;
        if (vn < 0) { const j = -1.1 * vn / (1 / b.effMass(Pc, D) + 1 / r.mass); b.impulse(D, j, Pc); r.vx -= D.x * j / r.mass; r.vy -= D.y * j / r.mass; r.vz -= D.z * j / r.mass; }
        r.x -= D.x * pen * .5; r.z -= D.z * pen * .5; r.awake = true;
      }
    }
  }
  // Bare beltemaskinene (ram 3) er tunge nok foran til å felle trær; hjulmaskiner stopper mot stammen.
  // Støt mot en loddrett stamme eller vegg. Returnerer true hvis kraften er større enn den tåler.
  cylinder(x, z, cr, br, h, strength) {
    D.set(C.x - x, 0, C.z - z); const d = D.length(), pen = br + cr - d;
    if (pen <= 0 || d < 1e-3) return false;
    D.multiplyScalar(1 / d); Pc.copy(C).addScaledVector(D, -br);
    const b = this.body, f = Math.max(0, 40 * b.mass * pen - 6 * b.mass * b.velAt(Pc, Vp).dot(D));
    b.impulse(D, Math.min(f, strength) * h, Pc);
    return f > strength;
  }
  after() {}
  /* Flerspiller. Verten sender tilstanden til hver maskin, og gjesten stiller sin kopi etter den uten å regne fysikk selv. */
  netState() {
    const b = this.body, r = v => Math.round(v * 1000) / 1000, s = { u: this.uid, p: b.pos.toArray().map(r), q: b.quat.toArray().map(r), v: b.vel.toArray().map(r), n: {}, d: this.digging ? 1 : 0, g: this.grade ? 1 : 0,
      l: [r(this.load.v), r(this.load.ore), r(this.load.gravel)], w: this.wheels.map(w => r(w.len ?? w.rest)) };
    for (const k of NET) if (typeof this[k] === 'number') s.n[k] = r(this[k]);
    if (this.tip) s.t = this.tip.toArray().map(r);
    if (this.side) s.s = this.side.map(r);
    if (this.bed) s.b = [r(this.bed.volume), r(this.bed.oreVolume), r(this.bed.gravelVolume)];
    return s;
  }
  netApply(s) {
    const first = !this.net; this.net = s; this.netAge = 0; Object.assign(this, s.n); this.digging = !!s.d;
    if (s.t) { (this.tipTo ??= new THREE.Vector3()).fromArray(s.t); this.tip ??= this.tipTo.clone(); }
    if (s.s) this.side = s.s;
    this.load.v = s.l[0]; this.load.ore = s.l[1]; this.load.gravel = s.l[2];
    if (this.bed && s.b) { this.bed.volume = s.b[0]; this.bed.oreVolume = s.b[1]; this.bed.gravelVolume = s.b[2]; }
    if (this.toggleGrade) this.grade = s.g ? this.grade ?? { x: s.p[0], z: s.p[2], y: s.p[1], yaw: 0, s: 0 } : null;
    (this.netP ??= new THREE.Vector3()).fromArray(s.p); (this.netQ ??= new THREE.Quaternion()).fromArray(s.q);
    if (first || this.body.pos.distanceToSquared(this.netP) > 25) { this.body.pos.copy(this.netP); this.body.quat.copy(this.netQ); }   // første gang, eller et hopp: flytt rett dit
  }
  // Mellom meldingene fra verten glir maskinen videre med farten den hadde, så bevegelsen blir jevn.
  netStep(dt) {
    const s = this.net; if (!s) return;
    const b = this.body, k = 1 - Math.exp(-dt * 12);
    if ((this.netAge += dt) < .25) { this.netP.x += s.v[0] * dt; this.netP.y += s.v[1] * dt; this.netP.z += s.v[2] * dt; }   // uten nye meldinger står maskinen stille
    b.pos.lerp(this.netP, k); b.quat.slerp(this.netQ, k).normalize(); b.inv.copy(b.quat).invert(); b.vel.fromArray(s.v);
    if (this.tipTo) this.tip.lerp(this.tipTo, k);
    const sp = this.speed; this.wheels.forEach((w, i) => { w.vf = sp; w.len = s.w[i] ?? w.len; });
    this.pose(); this.after(dt);
  }
  save() { return { p: this.body.pos.toArray(), q: this.body.quat.toArray(), key: this.key, uid: this.uid, load: { ...this.load }, gear: this.gear, fuel: this.fuel, cond: this.cond }; }
  restore(o) {
    const b = this.body; b.pos.fromArray(o.p); b.quat.fromArray(o.q).normalize(); b.inv.copy(b.quat).invert(); b.vel.set(0, 0, 0); b.ang.set(0, 0, 0);
    Object.assign(this.load, o.load); this.gear = o.gear ?? 2; this.fuel = o.fuel ?? this.tank; this.cond = o.cond ?? 1; this.px = b.pos.x; this.pz = b.pos.z; this.pose();
  }
}

export class Excavator extends Machine {
  // size velger størrelsen fra EXCAVATORS. Modellen tegnes i grunnstørrelsen og forstørres, mens fysikken og arbeidet får de virkelige målene.
  constructor(w, x, z, yaw, size = 1) {
    const { k, mass, cap, type } = EXCAVATORS[size], heavy = mass / 21000;
    super(w, { mass, box: [2.9 * k, 2.6 * k, 4.6 * k], comH: 1.1 * k, clear: .5 * k, top: 3.3 * k });
    Object.assign(this, { name: 'Gravemaskin ' + type, key: 'excavator', size, k, baseCap: cap, thirst: heavy ** .8, ram: 3, cap, hyd: 1, phase: 0, digging: false, tip: null, open: 0, swing: 0, work: 0, tipVel: new THREE.Vector3() });
    this.addTracks(1.25 * k, [-1.65, -.55, .55, 1.65].map(z => z * k), { freq: 3.5, zeta: .8, rest: .22 * k, fmax: 37e3 * heavy, vmax: 3 / Math.max(1, k) ** .6, muF: 1.15, muL: 1.4, mark: .62 * k });
    this.ball(0, 1.4 * k, 1 * k, 1.7 * k); this.ball(0, 1.4 * k, -1.3 * k, 1.7 * k);
    const r = this.model;
    this.rollTracks = [track(r, 1.25, 4.6, .46, .62), track(r, -1.25, 4.6, .46, .62)];
    box(r, DARK, 2, .5, 2.6, 0, .75, 0); put(r, new THREE.CylinderGeometry(.85, .95, .35, 24), DARK, 0, 1.1, 0);
    const h = this.house = new THREE.Group(); h.position.y = 1.25; r.add(h);
    box(h, DARK, 2.7, .22, 3.8, 0, .1, -.55);
    prof(h, YEL, [[-2.75, .2], [-2.95, .6], [-2.75, 1.45], [-.5, 1.4], [-.4, .2]], 2.7);
    prof(h, DARK, [[-2.98, .25], [-3.05, .7], [-2.9, 1.0], [-2.7, .25]], 2.74);
    box(h, YEL, .85, .75, 1.7, -.92, .58, .45); box(h, DARK, 1.6, .08, 1.3, -.3, 1.5, -1.7);
    cyl(h, STEEL, .08, .8, -.9, 1.85, -2.1); box(h, DARK, .9, .5, .05, -.6, .85, -2.99);
    for (const s of [-1.3, 1.3]) { cyl(h, DARK, .025, .9, s, 1.9, -1.6); cyl(h, DARK, .025, .9, s, 1.9, -.6); box(h, DARK, .05, .05, 1.05, s, 2.35, -1.1); }
    prof(h, YEL, [[-.35, .2], [-.35, 2.1], [.75, 2.1], [1.3, 1.15], [1.3, .2]], .98, .83);
    prof(h, GLASS, [[-.2, .95], [-.2, 1.95], [.72, 1.95], [1.17, 1.15], [1.17, .95]], 1.03, .83, .01);
    prof(h, GLASS, [[.8, 2.0], [1.34, 1.12], [1.34, .5], [1.28, .5], [1.28, 1.1], [.74, 2.0]], .82, .83, .01);
    box(h, LAMP, .18, .12, .06, .55, 2.2, .72); box(h, LAMP, .18, .12, .06, 1.1, 2.2, .72);
    beacon(h, .83, 2.2, -.05); box(h, STRIPE, 2.2, .2, .08, 0, .5, -3.1);
    for (const s of [-1, 1]) { decal(h, 'BLÅFJELL ' + type.replace(' t', '0'), 1.7, .42, s, s * 1.35, .85, -1.65); box(h, RED, .2, .1, .05, s * 1.05, .95, -3.1); }
    for (const z of [-2.3, -1.9, -1.5]) box(h, DARK, .5, .03, .12, -.75, 1.48, z);
    this.cabin = { obj: h, pos: [.83, 1.72, .45] };
    const b = this.boom = new THREE.Group(); b.position.set(-.05, .55, .95); h.add(b);
    prof(b, YEL, [[-.15, -.22], [1.9, .62], [5.45, -.16], [5.6, .1], [5.45, .24], [2.3, 1.2], [1.6, 1.15], [-.2, .2]], .42);
    for (const s of [-1, 1]) this.rod(b, .3 * s, [.5, -.55], [2.1, .55]);
    this.rod(b, 0, [2.2, 1.35], [4.9, .62]);
    const st = this.stick = new THREE.Group(); st.position.z = 5.5; b.add(st);
    prof(st, YEL, [[-.75, .1], [-.1, .42], [.5, .34], [3.3, .12], [3.4, -.12], [.3, -.22], [-.2, -.2]], .34);
    this.rod(st, 0, [.3, .5], [2.6, .32]);
    const bk = this.bucket = new THREE.Group(); bk.position.z = 3.3; st.add(bk); bk.userData.dirty = true;
    const side = [[0, .16], [.95, -.05], [1.3, -.42], [.9, -.95], [.45, -1.02], [.05, -.55], [-.15, 0]];
    for (const s of [-1, 1]) prof(bk, DARK, side, .07, .6 * s, .01);
    // Skallet går fra festet ved stikka, rundt ryggen og fram til skjæret. Åpningen vender mot maskinen.
    prof(bk, DARK, [[-.15, 0], [0, .16], [.95, -.05], [1.3, -.42], [.9, -.95], [.45, -1.02], [.45, -.95], [.86, -.88], [1.2, -.42], [.9, -.12], [.02, .08], [-.09, -.02]], 1.2, 0, .01);
    prof(bk, STEEL, [[.38, -1.05], [.56, -1.0], [.56, -.93], [.4, -.96]], 1.28, 0, .01);
    for (const s of [-1, 1]) prof(bk, YEL, [[-.28, -.1], [-.12, .24], [.5, .2], [.72, .02], [.3, -.02]], .09, .24 * s, .01);
    put(bk, new THREE.CylinderGeometry(.075, .075, .7, 12).rotateZ(Math.PI / 2), STEEL);
    put(bk, new THREE.CylinderGeometry(.06, .06, .62, 12).rotateZ(Math.PI / 2), STEEL, 0, .1, .42);
    for (let i = -2; i <= 2; i++) prof(bk, STEEL, [[.5, -1.02], [.15, -1.16], [.5, -.93]], .11, i * .27, .005);
    this.fill = heap(bk, .5, .5); this.fill.position.set(0, -.3, .85); this.fill.rotation.x = -2.1;   // haugen buler ut av åpningen
    const got = instance('excavator'); if (got) this.useModel(new ExcavatorRig(got), got.src);
    r.scale.setScalar(k);
    this.place(x, z, yaw);
  }
  // Skuffa som fysisk beholder: modellens skuffe blir kollisjonsskall, og det som graves, blir klumper inne i den.
  makeScoop() {
    const p = this.rig.p, s = EXC_FIT.scale * this.k, g = p.bucket.geometry, pos = g.attributes.position; p.coupler.updateWorldMatrix(true, true);
    const m = new THREE.Matrix4().copy(p.coupler.matrixWorld).invert().multiply(p.bucket.matrixWorld), verts = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { T.fromBufferAttribute(pos, i).applyMatrix4(m); verts[i * 3] = T.x * s; verts[i * 3 + 1] = T.y * s; verts[i * 3 + 2] = T.z * s; }
    this.scoop = this.w.grains.attachScoop(p.coupler, verts, Uint32Array.from(g.index.array), { x: 1, z0: .85, z1: 3.1, y0: -1.5, y1: 2.1 });
    this.intake = { v: this.load.v, ore: this.load.ore, gravel: this.load.gravel }; this.was = { ore: this.load.ore, gravel: this.load.gravel }; this.fill.visible = false;
  }
  // Det som er gravd, legges inn som klumper oppå det som alt ligger i skuffa, noen få per bilde. Lasten telles fra klumpene som faktisk ligger der.
  scoopStep() {
    const s = this.scoop, q = this.intake, each = this.cap / 130, f = clamp(s.volume / this.cap, 0, 1); s.open = this.att > -.25;
    for (let n = 0; n < 3 && q.v > (this.digging ? each : 1e-4); n++) {
      // Den siste tredelen legges midt i skuffa og lenger ut, så lasten får en topp over kanten. De klumpene ligger løst og kan drysse av.
      const top = f > .62, v = Math.min(each, q.v), k = v / q.v, u = top ? .3 + Math.random() * .4 : Math.random(), d = top ? .48 + (f - .62) * .7 + Math.random() * .1 : .22 + .42 * f + Math.random() * .1;
      // Bakplata i skuffa går fra (1.15, .85) til (2.15, -.15) i leddets mål. Klumpen legges et stykke ut fra den, lenger ut jo fullere skuffa er.
      const it = this.w.grains.spawnIn(s, (Math.random() - .5) * (top ? .7 : 1.2), .85 - u + d * .707, 1.15 + u + d * .707, v, q.ore * k, q.gravel * k); if (!it) break;
      it.top = top;
      q.ore -= q.ore * k; q.gravel -= q.gravel * k; q.v -= v;
    }
    const L = this.load; L.v = s.volume + q.v; L.ore = s.oreVolume + q.ore; L.gravel = s.gravelVolume + q.gravel; this.was.ore = L.ore; this.was.gravel = L.gravel;
  }
  // Setter inn den ferdige modellen og skjuler de kodebygde delene.
  useModel(rig, src) {
    const m = this.model, F = EXC_FIT, p = rig.p; for (const c of m.children) c.visible = false;
    this.rig = rig; rig.scene.scale.setScalar(F.scale); rig.scene.position.y = F.y; m.add(rig.scene); rig.scene.updateWorldMatrix(true, true);
    this.toothL = Math.hypot(...src.tooth) * F.scale; this.toothA = Math.atan2(src.tooth[1], src.tooth[0]);
    const seat = p.cab_seat_sprung.getWorldPosition(new THREE.Vector3()); p.house.worldToLocal(seat); this.cabin = { obj: p.house, pos: [seat.x, seat.y + .95, seat.z + .15] };
    // Massen i skuffa: haugen flyttes over i modellens skuffe.
    // Skuffa på modellen åpner seg mellom tennene og leppa øverst. Haugen legges inne i skallet med toppen ut mot åpningen, målt på modellen.
    this.fill = heap(p.coupler, .5, .5); this.fill.position.set(0, -.09, 1.35); this.fill.rotation.x = 1.245; this.fill.scale.set(1.4, 1, 1.7);
  }
  rod(p, x, [z1, y1], [z2, y2]) {
    const g = new THREE.Group(), l = Math.hypot(z2 - z1, y2 - y1); g.position.set(x, y1, z1); g.rotation.x = -Math.atan2(y2 - y1, z2 - z1); p.add(g);
    put(g, new THREE.CylinderGeometry(.09, .09, l * .6, 12).rotateX(Math.PI / 2), DARK, 0, 0, l * .3);
    put(g, new THREE.CylinderGeometry(.05, .05, l * .5, 10).rotateX(Math.PI / 2), ROD, 0, 0, l * .75);
  }
  control(dt, inp) {
    this.driveTracks(inp);
    const t = this.w.t, K = this.k;   // rekkevidde, gravedybde og løftehøyde følger størrelsen
    if (!this.tip) { this.tip = new THREE.Vector3(); this.point(0, 2 * K, 6.5 * K, this.tip); }
    const px = this.tip.x, py = this.tip.y, pz = this.tip.z;
    // Målpunktet holdes innenfor armens rekkevidde.
    let [gx, gz] = inp.active && inp.aim ? [inp.aim.x, inp.aim.z] : this.at(...(this.rest ?? [0, 6.5 * K]));
    const dx = gx - this.x, dz = gz - this.z, d = Math.hypot(dx, dz) || 1, full = this.load.v >= this.cap * .985, truck = this.w.trucks.find(q => q.holds(gx, gz)), over = !!truck;   // dumperen skuffa henger over, om noen
    // Føreren styrer selv: musa svinger og setter rekkevidden, Shift og Ctrl løfter og senker, og venstre museknapp lukker skuffa så lenge den holdes.
    // Skuffa graver når den lukkes eller dras mens tennene står i bakken. Slippes knappen, åpner den seg og massen renner ut.
    const grip = !!(inp.active && inp.dig), canDig = !full && !over; this.phase = 0;
    if (this.rig && !this.scoop && this.w.grains) this.makeScoop();
    const reach = clamp(d, 3.6 * K, 9.4 * K);
    gx = this.x + dx / d * reach; gz = this.z + dz / d * reach;
    if (inp.active) this.rest = this.local(gx, gz);
    const ground = t.sample(gx, gz);
    // Shift løfter armen og Ctrl senker den (E og Q gjør det samme). Høyden måles fra bakken maskinen står på, og skuffa holder seg klar av terrenget.
    this.hRel = clamp((this.hRel ?? 1.7 * K) + (inp.active ? inp.lift ?? 0 : 0) * 2 * this.hyd * dt, Math.min(this.hRel ?? 0, this.tip.y - this.y - .6 * K), 6 * K);
    const gy = Math.max(this.y + this.hRel, over ? truck.rimY + 1.5 * K : -99);
    // Skuffevinkelen går med jevn fart mot lukket eller åpen. Ingen fører i maskinen: den blir stående.
    const att0 = this.att ?? -1.15; this.attT = grip ? -1.15 : inp.active ? .95 : att0;
    this.att = att0 + clamp(this.attT - att0, -1.3 * this.hyd * dt, .9 * this.hyd * dt);   // åpner roligere enn den lukker, så lasten sklir ut i stedet for å kastes
    // Skuffa flyttes slik hydraulikken gjør det: overvogna svinger, armen går ut og inn, og skuffa går opp og ned, hver med sin fart.
    // Farten bygger seg opp og bremses ned, så armen ikke rykker. Større maskiner svinger saktere.
    const k = 1 - Math.exp(-dt * 7), ease = 1 - Math.exp(-dt * 5), slow = Math.max(1, K) ** .5;
    const a0 = Math.atan2(this.tip.x - this.x, this.tip.z - this.z), r0 = Math.hypot(this.tip.x - this.x, this.tip.z - this.z) || 1;
    // Mens skuffa tømmes, går sving og arm rolig, slik en fører gjør det. Ellers kastes lasten bortover i stedet for å falle ned.
    const pour = inp.active && !inp.dig && this.load.v > .02 ? .25 : 1;
    this.swingV = lerp(this.swingV ?? 0, clamp(turn(a0, Math.atan2(gx - this.x, gz - this.z)) * 3.5, -1.15, 1.15) * this.hyd / slow * pour, pour < 1 ? 1 - Math.exp(-dt * 12) : ease);
    this.armV = lerp(this.armV ?? 0, clamp((reach - r0) * 3.5, -2.6, 2.6) * this.hyd * pour, pour < 1 ? 1 - Math.exp(-dt * 12) : ease);
    const a1 = a0 + this.swingV * dt, r1 = clamp(r0 + this.armV * dt, 3.4 * K, 9.6 * K);
    this.tip.x = this.x + Math.sin(a1) * r1; this.tip.z = this.z + Math.cos(a1) * r1;
    this.liftV = lerp(this.liftV ?? 0, clamp((gy - this.tip.y) * 4, -3.2, 3.2) * this.hyd, 1 - Math.exp(-dt * 8)); this.tip.y += this.liftV * dt;
    // Skuffa går ikke gjennom fast bakke. Den biter seg ned et tak om gangen, og kommer dypere etter hvert som massen tas ut. En full skuffe biter ikke.
    const under = t.sample(this.tip.x, this.tip.z), floor = canDig ? under - .4 * K : under + .15;
    if (this.tip.y < floor) { this.tip.y = Math.min(floor, this.tip.y + Math.max(floor - this.tip.y, 0) * Math.min(1, dt * 6) + .5 * dt); this.liftV = Math.max(this.liftV, 0); }
    this.tipVel.set(this.tip.x - px, this.tip.y - py, this.tip.z - pz).multiplyScalar(1 / dt);
    this.work = 0;
    // Skuffa tar masse når tennene er nede i bakken og den lukkes eller dras gjennom massen. Står den stille, tar den ingenting.
    const move = clamp((Math.hypot(this.tipVel.x, this.tipVel.z) + Math.abs(this.att - att0) / dt * 1.4) / 1.2, 0, 1);
    this.digging = !!(inp.active && canDig && this.tip.y < under - .03 && this.att < .9 && move > .02);
    if (this.digging) {
      const before = this.load.v, budget = this.cap * dt / 1.25 * this.hyd * move;
      t.each(this.tip.x, this.tip.z, .35 + .6 * K + this.cap * .1, (i, dist) => {
        const room = Math.min(this.cap - this.load.v, budget - (this.load.v - before)); if (room <= 0) return;
        const cut = t.heightAt(i) - this.tip.y - dist * .25;
        if (cut > 0) t.take(i, Math.min(cut, dt * (2 + this.cap * .5) * this.hyd, room / .5625), this.load);
      });
      this.work = this.load.v - before; this.w.stats.dug += this.work;
      if (this.scoop) { const q = this.intake; q.v += this.work; q.ore += this.load.ore - this.was.ore; q.gravel += this.load.gravel - this.was.gravel; }
      if (this.work > .001 && Math.random() < .6) this.w.nature.spray(this.tip.x, this.tip.y + .5, this.tip.z, 3, this.load, 1.1, 3);
      if (this.work > .001) { const i = t.index(this.tip.x, this.tip.z); this.w.fx?.dig(this.tip, this.tipVel, t.loose[i] < .03 && t.soil[i] <= t.rock[i], this.load.v ? this.load.ore / this.load.v : 0); }
    }
    if (inp.active) {
      for (const tr of this.nearTrees) if (!tr.state && Math.hypot(tr.x - this.tip.x, tr.z - this.tip.z) < 1 && this.tip.y < tr.y + 5) this.w.nature.fell(tr, Math.atan2(dx, dz));
      for (const r of this.nearRocks) {
        const ex = r.x - this.tip.x, ez = r.z - this.tip.z, q = Math.hypot(ex, ez);
        if (q < r.r + .7 && Math.abs(this.tip.y - r.y) < r.r + .8) { r.vx += (ex / (q || 1) * 6 + this.tipVel.x) * dt * 3; r.vz += (ez / (q || 1) * 6 + this.tipVel.z) * dt * 3; r.awake = true; }
      }
    }
    // Massen renner ut når skuffa er åpnet forbi vannrett og ikke står nede i bakken, fortere jo mer den er åpnet.
    const out = this.digging || this.tip.y < under - .03 ? 0 : clamp((this.att - .35) / .5, 0, 1); this.open = clamp((this.att + 1.15) / 2.3, 0, 1);
    if (this.scoop) return this.scoopStep();
    if (out > 0 && this.load.v > 0) this.w.pour(this.load, dt * this.cap * .9 * out, T.copy(this.tip).setY(this.tip.y + .1), this.tipVel, .5, .02);
  }
  after(dt) {
    const p = this.model.worldToLocal(T.copy(this.tip)), L1 = 5.5, L2 = 3.3;
    this.swing += turn(this.swing, Math.atan2(p.x, p.z)) * (1 - Math.exp(-dt * 14));
    this.house.rotation.y = this.swing;
    const r = Math.hypot(p.x, p.z) - .85, y = p.y - .75, d = clamp(Math.hypot(r, y), 2.5, L1 + L2 - .05), base = Math.atan2(y, r);
    const a = base + Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    const b = Math.atan2(Math.sin(base) * d - L1 * Math.sin(a), Math.cos(base) * d - L1 * Math.cos(a));
    this.boom.rotation.x = -a; this.stick.rotation.x = -(b - a);
    if (this.attT == null) { const att = lerp(-1.15, 1.15, this.open); this.att = lerp(this.att ?? att, att, 1 - Math.exp(-dt * 5)); }   // hos en gjest i flerspiller følger skuffa det verten sender
    this.bucket.rotation.x = b - this.att;
    if (!this.scoop) this.fill.show(this.load, this.cap);
    this.side = this.side ?? [0, 0];
    this.wheels.forEach(w => { this.side[w.side > 0 ? 0 : 1] += w.vf * dt / 4; });
    this.rollTracks.forEach((f, i) => f(this.side[i]));
    if (this.rig) this.poseRig(p);
  }
  // Stiller modellen så tennene står i gravepunktet. psi er hvor tennene peker: 0 rett ned, pluss inn mot maskinen (krøllet), minus ut og fram (tømming).
  poseRig(p) {
    const rig = this.rig, s = EXC_FIT.scale, R = Math.PI / 180, psi = .17 - this.att * 1.08, L = this.toothL, hp = rig.p.house.position;
    // Skuffeleddet står en skuffelengde rett over gravepunktet og blir stående der når skuffa krølles eller åpnes. Skuffa dreier om leddet, slik en ekte skuffe gjør.
    // (Før dreide den om tennene. Da flyttet hele armen seg et par meter hver gang skuffa åpnet, og lasten ble slengt av gårde.)
    let z = Math.hypot(p.x, p.z) / s - hp.z, y = (p.y - EXC_FIT.y + L) / s - hp.y;
    const dz = z - rig.foot.z, dy = y - rig.foot.y, d = Math.hypot(dz, dy) || 1, c = clamp(d, rig.boomLen - rig.stickLen + .15, rig.boomLen + rig.stickLen - .1);
    z = rig.foot.z + dz / d * c; y = rig.foot.y + dy / d * c;
    const a = rig.reach(z, y) ?? { boom: 20, stick: 105 }, boom = clamp(a.boom, -45, 65), stick = clamp(a.stick, 35, 165);
    // Skuffevinkelen som gir tennene retningen psi, når bom og stikke står som de gjør.
    const want = Math.atan2(-Math.cos(psi), -Math.sin(psi)); let bucket = (this.toothA - want) / R + boom - (180 - stick); bucket = ((bucket + 180) % 360 + 360) % 360 - 180;
    rig.update({ swing: this.swing, boom, stick, bucket: clamp(bucket, -40, 120), left: this.side[0] / s, right: this.side[1] / s });
  }
}

export class Truck extends Machine {
  // Rammestyrt dumper: drift på alle seks hjul, brede lavtrykksdekk og et ledd midt på som styrer.
  // size velger størrelsen fra TRUCKS. Modellen tegnes i grunnstørrelsen og forstørres, mens fysikken får de virkelige målene.
  constructor(w, x, z, yaw, size = 0) {
    const { k, capK, heavy, type, mass } = TRUCKS[size];
    super(w, { mass, box: [2.6 * k, 2.4 * k, 7.6 * k], comH: 1.0 * k, clear: .7 * k, top: 3.4 * k });
    Object.assign(this, { name: 'Dumper ' + type, key: 'truck', size, k, capK, heavy, thirst: heavy ** .8, cap: 10, tilt: 0, fmaxAll: 8.08 * mass, vtop: 9.5, gravelQueue: 0 });
    // Myk fjæring med lang vandring: en tom dumper skal gynge over humper, ikke sprette. Bæreevnen er høy, så full last ikke legger understellet i bakken.
    // Finnes den ferdige modellen, står akslene der modellen har dem. Ellers som på den kodebygde.
    const got = instance('dumper'), rig = got && new DumperRig(got);
    const o = { n: 6, freq: 1.7, zeta: .6, rest: .4 * k, fmax: 17500, vmax: 13, muL: 1.15, maxK: 10 }, m = this.model, R = rig ? DUMPER_FIT.r : .76, HINGE = 1.2;
    const f = this.frontG = new THREE.Group(); f.position.z = HINGE; m.add(f);
    this.vis = [];
    for (const [i, [z, hx]] of (rig ? DUMPER_FIT.axles : [[2.55, 1.15], [-1.35, 1.15], [-2.75, 1.15]]).entries()) for (const s of [1, -1]) {
      const steers = !i, wh = this.addWheel(s * hx * k, z * k, R * k, { ...o, steers }); wh.mark = .6 * k; wh.float = .45; wh.prog = 1.5;   // brede dekk synker lite i løs masse
      this.vis.push([wh, steers ? wheel(f, R, .6, s * hx, R, z - HINGE) : wheel(m, R, .6, s * hx, R, z)]);
    }
    this.ball(0, 1.8 * k, 2.9 * k, 1.5 * k); this.ball(0, 1.7 * k, 0, 1.45 * k); this.ball(0, 1.7 * k, -2.6 * k, 1.45 * k);
    // Bakvogn: ramme, boggi, ledd og tippsylindre.
    box(m, DARK, 1.0, .34, 5.1, 0, 1.2, -1.45); put(m, new THREE.CylinderGeometry(.3, .3, .8, 18), STEEL, 0, 1.25, HINGE);
    for (const s of [-1, 1]) {
      box(m, DARK, .16, .3, 2.2, s * .62, .9, -2.05); put(m, new THREE.CylinderGeometry(.07, .07, 1.3, 10).rotateX(Math.PI / 2), ROD, s * .45, 1.3, HINGE - .1);
      put(m, new THREE.CylinderGeometry(.09, .09, .9, 12).rotateX(1.25), DARK, s * .62, 1.3, .05);
      box(m, RED, .22, .16, .06, s * 1.1, 1.12, -4.02); box(m, DARK, .62, .5, .04, s * 1.15, .95, -3.62); box(m, YEL, .66, .08, 3.0, s * 1.15, 1.6, -2.05);
    }
    box(m, STRIPE, 1.9, .2, .08, 0, 1.12, -4.02);
    // Forvogn: lang, skrå panser foran hytta, slik en leddumper har. Hele forvogna dreier om leddet.
    box(f, DARK, 1.0, .34, 3.3, 0, 1.2, 1.6);
    prof(f, YEL, [[1.05, 1.45], [1.05, 2.5], [2.25, 2.36], [3.25, 1.92], [3.32, 1.45]], 1.7);
    prof(f, DARK, [[1.1, 2.52], [2.25, 2.38], [3.2, 1.96], [3.24, 2.04], [2.27, 2.46], [1.1, 2.6]], 1.36, 0, .01);
    box(f, DARK, 1.4, .42, .06, 0, 1.74, 3.36); for (let i = 0; i < 3; i++) box(f, STEEL, 1.2, .035, .04, 0, 1.62 + i * .12, 3.4);
    box(f, YEL, 2.5, .28, .36, 0, 1.22, 3.3); box(f, DARK, 1.5, .16, .1, 0, 1.22, 3.5);
    // Hytta står midt på, med rekkverk og gangbane på begge sider.
    prof(f, YEL, [[-.2, 1.45], [-.2, 3.25], [.9, 3.25], [1.18, 2.5], [1.18, 1.45]], 1.5);
    prof(f, GLASS, [[.88, 3.2], [1.15, 2.5], [1.2, 2.52], [.93, 3.22]], 1.3, 0, .01);
    box(f, GLASS, 1.54, .6, .75, 0, 2.82, .42); box(f, GLASS, 1.2, .6, .04, 0, 2.82, -.21); box(f, DARK, 1.62, .07, 1.25, 0, 3.32, .38);
    beacon(f, -.5, 3.36, 0); cyl(f, DARK, .08, 1.0, .88, 2.75, .05);   // eksosrøret står ved siden av hytta, foran kassa
    for (const s of [-1, 1]) {
      box(f, LAMP, .26, .14, .06, s * .5, 3.13, .97); box(f, LAMP, .26, .16, .06, s * .9, 1.6, 3.47); box(f, AMBER, .12, .12, .06, s * 1.15, 1.6, 3.45);
      box(f, YEL, .66, .1, 2.0, s * 1.15, 1.68, 1.35); prof(f, YEL, [[2.3, 1.73], [2.3, 1.63], [2.75, 1.25], [2.85, 1.3]], .66, s * 1.15, .01);
      box(f, DARK, .5, .06, 1.3, s * 1.02, 1.76, .45);
      for (const z of [-.15, .5, 1.1]) cyl(f, ORANGE, .03, .9, s * 1.25, 2.24, z);
      box(f, ORANGE, .05, .05, 1.3, s * 1.25, 2.7, .47); box(f, ORANGE, .05, .05, 1.3, s * 1.25, 2.3, .47);
      box(f, DARK, .08, .34, .2, s * .86, 2.85, 1.25); decal(f, 'BLÅFJELL ' + type, 1.3, .26, s, s * .85, 2.02, 2.05);
    }
    this.cabin = { obj: f, pos: [0, 2.85, .62] };
    // Kassa er traulformet: skrå sider, høy frontvegg og en skjerm som går fram over hytta. Hengslet bakerst.
    const b = this.bedG = new THREE.Group(); b.position.set(0, 1.57, -3.75); m.add(b);
    box(b, YEL, 2.72, .1, 4.72, 0, -.05, 2.3);
    for (const z of [.6, 1.7, 2.8, 3.9]) box(b, DARK, 2.5, .14, .12, 0, -.16, z);
    put(b, slab(1.31, 1.66, 1.95, .1), YEL, 0, .975, 4.66); box(b, YEL, 3.2, .09, 1.15, 0, 1.97, 5.18).rotation.x = -.1; box(b, DARK, 3.24, .12, .12, 0, 2.02, 5.74);
    const wl = this.walls = new THREE.Group(); b.add(wl);
    for (const s of [-1, 1]) {
      const lean = o => { o.rotation.z = -s * .3; return o; };
      lean(box(wl, YEL, .1, 1.08, 4.72, s * 1.46, .5, 2.3)); lean(box(wl, DARK, .14, .1, 4.76, s * 1.62, 1.0, 2.3));
      for (const z of [.5, 1.6, 2.7, 3.8]) lean(box(wl, DARK, .06, 1.02, .12, s * 1.53, .5, z));
      decal(wl, 'BLÅFJELL', 1.7, .36, s, s * 1.535, .55, 2.9); lean(wl.children.at(-1));
    }
    this.gate = new THREE.Group(); b.add(this.gate); this.flap = put(this.gate, slab(1.31, 1.61, 1, .08), YEL, 0, -.5, 0);
    const frame = rig ? this.useModel(rig) : b;
    this.bed = new Bed(frame); this.bed.wd *= k; this.bed.ln *= k; this.bed.k = k; if (rig) this.bed.v = DUMPER_BED;
    if (!rig) w.grains.attachBed(frame, this.bed, () => this.tilt > .1);   // modelldumperen holder lasten selv, uten klumper i kassa
    this.setCap(10 * capK);
    m.scale.setScalar(k);
    this.place(x, z, yaw);
  }
  // Setter inn den ferdige modellen og skjuler de kodebygde delene. Kassa i fysikken får en egen ramme i modellens hengsel.
  useModel(rig) {
    const m = this.model, F = DUMPER_FIT, v = DUMPER_BED; for (const c of m.children) c.visible = false;
    this.rig = rig; this.spin = [0, 0, 0, 0, 0, 0]; rig.scene.scale.setScalar(F.scale); rig.scene.position.z = F.z; m.add(rig.scene);
    this.cabin = { obj: rig.p.front, pos: [0, 3.4, 1.75] };
    const g = this.bedG = new THREE.Group(); g.position.set(...F.bedAt); m.add(g);
    // Lasten er en flate som ligger på stålet i kassa. Formen leses fra modellen, så det som holder massen, er det du ser.
    this.masse = new Masse(rig.p.bed, { gate: rig.p.tailgate, skip: [rig.p.tip_barrel_l, rig.p.tip_barrel_r] });
    this.w.grains.bins.push(this); this.acc = new THREE.Vector3(); this.velWas = new THREE.Vector3(); this.mt = 0;
    return g;
  }
  // Større plan betyr høyere karmer.
  setCap(cap) {
    if (this.rig) {
      // Modellens kasse har fast form. Den tar det den rommer strøken, pluss toppen som blir liggende.
      this.bed.ext = 0; this.bed.wallH = this.bed.v.ry * this.k; this.cap = Math.round(this.masse.capacity * (DUMPER_FIT.scale * this.k) ** 3 * 1.4 * 10) / 10;
      return;
    }
    const h = this.bed.wallH = cap / (this.bed.wd * this.bed.ln); this.cap = cap; this.w.grains.resizeBed(this.bed);
    const v = h / this.k;   // karmene tegnes i modellens egne mål
    this.walls.scale.y = v; this.gate.position.set(0, v, -.06); this.flap.scale.y = v; this.flap.position.y = -v / 2;
  }
  // En klump som har nådd toppen av lasten eller stålet i kassa, går inn i lasten. Volumet regnes om til kassas egne mål.
  catch(p, it) {
    if (this.rolled) return false;
    const ms = this.masse, s = DUMPER_FIT.scale * this.k; C.set(p.x, p.y, p.z); this.rig.p.bed.worldToLocal(C);
    const i = ms.index(C.x, C.z); if (i < 0 || ms.floor[i] < -900) return false;
    if (C.y - it.r / s > ms.floor[i] + ms.h[i] + .03 || C.y < ms.floor[i] - .4) return false;
    const k = s ** 3, dirt = it.v - it.ore - it.gravel;
    if (dirt > 1e-6) ms.add(C.x, C.z, dirt / k, 'jord'); if (it.gravel > 1e-6) ms.add(C.x, C.z, it.gravel / k, 'grus'); if (it.ore > 1e-6) ms.add(C.x, C.z, it.ore / k, 'malm');
    return true;
  }
  // Lasten raser og siger etter hvordan kassa står og beveger seg. Det som renner over kanten eller ut bak, blir klumper som faller mot bakken.
  loadStep(dt) {
    const ms = this.masse, bed = this.rig.p.bed, s = DUMPER_FIT.scale * this.k, s3 = s ** 3, b = this.body;
    ACC.copy(b.vel).sub(this.velWas).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 9.81); this.velWas.copy(b.vel); this.acc.lerp(ACC, .2);
    UPV.set(0, 1, 0).addScaledVector(this.acc, 1 / 9.81).applyQuaternion(bed.getWorldQuaternion(QB).invert());
    this.rolled = this.tilt < .1 && UPV.y < .25; if (this.rolled) ms.empty();   // veltet: alt renner ut
    const out = []; this.mt = Math.min(this.mt + dt, .05);
    while (this.mt >= 1 / 60) { this.mt -= 1 / 60; out.push(...ms.step(1 / 60, UPV, this.tilt > .1)); }
    if (out.length) {
      // Det som falt av, samles i opptil fire klumpstrømmer etter hvilken side det gikk ut på.
      const mid = ms.z0 + ms.nz * .04, parts = {};
      for (const o of out) { const q = parts[(o.x > 0) + 2 * (o.z > mid)] ??= { x: 0, z: 0, v: 0, ore: 0, gravel: 0 }; q.x += o.x * o.v; q.z += o.z * o.v; q.v += o.v; if (o.kind === 'malm') q.ore += o.v; if (o.kind === 'grus') q.gravel += o.v; }
      for (const q of Object.values(parts)) { C.set(q.x / q.v, this.rolled ? 1 : this.tilt > .1 ? .45 : 1.7, q.z / q.v); bed.localToWorld(C); const v = q.v * s3; this.w.pour({ v, ore: q.ore * s3, gravel: q.gravel * s3 }, v, C, b.vel, .35, .03); }
    }
    if (ms.dirty) { const [, grus, malm] = ms.volumes(); this.bed.volume = ms.volume * s3; this.bed.oreVolume = malm * s3; this.bed.gravelVolume = grus * s3; }
    if ((this.odd = !this.odd)) ms.draw();
  }
  // Legger en gitt mengde rett i kassa, for eksempel fra en lagring: langs midten, og så får den rase til ro.
  fillLoad(o) {
    const ms = this.masse, s3 = (DUMPER_FIT.scale * this.k) ** 3, v = DUMPER_BED, n = 14; ms.clear();
    if (o?.v > .01) {
      const ore = o.ore ?? 0, gravel = o.gravel ?? 0, dirt = Math.max(0, o.v - ore - gravel);
      for (let i = 0; i < n; i++) { const z = (v.zc + (v.zf - v.zc - .5) * (i + .5) / n) / DUMPER_FIT.scale; for (const [kind, vol] of [['jord', dirt], ['grus', gravel], ['malm', ore]]) if (vol > 1e-6) ms.add(0, z, vol / n / s3, kind, .5); }
      UPV.set(0, 1, 0); for (let i = 0; i < 240; i++) ms.step(1 / 60, UPV, false);
    }
    const [, grus, malm] = ms.volumes(); this.bed.volume = ms.volume * s3; this.bed.oreVolume = malm * s3; this.bed.gravelVolume = grus * s3; ms.dirty = true;
  }
  get rimY() { return this.rig ? this.y + DUMPER_FIT.bedAt[1] * this.k + this.bed.wallH : this.y + 1.65 * this.k + this.bed.wallH; }
  holds(x, z) {
    const [lx, lz] = this.local(x, z), k = this.k, v = this.bed.v;
    if (v) { const at = DUMPER_FIT.bedAt[2]; return Math.abs(lx) < v.rh * k && lz > (at + v.zl) * k && lz < (at + v.zf) * k; }
    return Math.abs(lx) < 1.25 * k && lz > -3.75 * k && lz < .85 * k;
  }
  control(dt, inp) {
    this.steer = lerp(this.steer, inp.steer * .6 / (1 + Math.abs(this.speed) * .12), 1 - Math.exp(-dt * 5));
    // Sperret drivverk: kraften går til de hjulene som har last, ikke til dem som henger i lufta.
    // Lavgir: trekkraften øker med lasten, men ikke like mye som vekten. Full dumper drar tyngre, og sterkere motor i verkstedet merkes.
    const pull = this.fmaxAll * (this.body.mass / this.baseMass) ** .45, power = this.fmaxAll * 1.43;   // 150 kW på den minste, mer med størrelse og motoroppgradering
    let sum = 0; for (const w of this.wheels) sum += w.N;
    for (const w of this.wheels) { w.thr = inp.thr; w.fmax = sum > 1 ? pull * w.N / sum : pull / 6; w.pmax = sum > 1 ? power * w.N / sum : power / 6; w.vmax = this.vtop * (inp.thr < 0 ? .4 : 1) * this.pace; if (w.steers) w.steer = this.steer; }
    this.tilt = clamp(this.tilt + (inp.active && inp.dump ? .55 : -.8) * dt, 0, 1.02);
    if (this.gravelQueue > 0) {       // grus renner ned fra siloen
      const v = Math.min(this.gravelQueue, dt * 4); this.gravelQueue -= v;
      this.point((Math.random() - .5) * 1.4 * this.k, 6 * this.k, (-1.4 + (Math.random() - .5) * 2.6) * this.k, C); this.w.pour({ v, ore: 0, gravel: v }, v, C, this.body.vel, .5, .04);
    }
    this.body.setMass(this.baseMass + this.payload);
  }
  after(dt) {
    // Lasten er fysiske klumper som ligger i kassa. Når den tippes, sklir de ut av seg selv.
    this.bedG.rotation.x = -this.tilt; this.gate.rotation.x = this.tilt * 1.05; this.bedG.updateMatrixWorld(true);
    if (this.rig) {   // den ferdige modellen stilles etter det fysikken har regnet ut: styring, tipp, hjulenes fjæring og rulling
      const s = DUMPER_FIT.scale * this.k;
      this.wheels.forEach((w, i) => { this.spin[i] += (w.slipping && !w.braking ? w.thr * 9 : w.vf / w.r) * dt; this.rig.wheels[i].position.y = (w.at.y + this.comH - w.len) / s; });
      this.rig.update({ steer: this.steer, tilt: this.tilt / this.rig.maxTilt, spin: this.spin }); this.loadStep(dt); return;
    }
    this.frontG.rotation.y = this.steer;   // forvogna svinger om leddet og tar framhjulene med seg
    for (const [w, g] of this.vis) { g.position.y = (w.at.y + this.comH - w.len) / this.k; g.spin.rotation.x += (w.slipping && !w.braking ? w.thr * 9 : w.vf / w.r) * dt; }
  }
  save() { return { ...super.save(), bed: this.bed.save() }; }
  restore(o) { super.restore(o); if (this.masse) this.fillLoad(o.bed); else this.w.grains.fillBed(this.bed, o.bed); }
}

export class Dozer extends Machine {
  // size velger størrelsen fra DOZERS. Den største har river bak.
  constructor(w, x, z, yaw, size = 1) {
    const { k, mass, blade, cap, type, ripper, heavy } = DOZERS[size], pull = mass / 17000, fit = dozerFit(size), got = instance(fit.key), rig = got && new DozerRig(got), bz = rig ? fit.bz : 2.85;   // modellen har skjæret lenger fram
    super(w, { mass, box: [2.7 * k, 2.6 * k, 4.4 * k], comH: .9 * k, clear: .5 * k, top: 3 * k });
    Object.assign(this, { name: 'Bulldoser ' + type, key: 'dozer', size, k, heavy, pull, thirst: heavy ** .8, baseBlade: blade, ram: 3, bz: bz * k, blade: .5 * k, minBlade: -.55 * k, maxBlade: 1.3 * k, bladeA: 0, bladeW: blade, cap, grade: null, pushed: 0, bladeF: 0, relief: 0, rip: 0 });
    this.addTracks(1.15 * k, [-1.6, -.55, .55, 1.6].map(z => z * k), { freq: 1.6, zeta: .85, rest: .4 * k, fmax: 34e3 * pull, vmax: 3.2, muF: 1.9, muL: 1.6, mark: 0 });   // høye beltekammer: mye grep. Ingen tegnede spor: de hang i lufta når jorda under ble flyttet
    for (const w of this.wheels) { w.pad = [.85 * k, .24 * k]; w.spread = heavy / pull; w.slow = pull > 1 ? .16 : .13; }     // brede belter fordeler vekten, så en tyngre maskin lager ikke dypere spor
    this.ball(0, 1.4 * k, .6 * k, 1.6 * k); this.ball(0, 1.4 * k, -1.2 * k, 1.6 * k);
    for (const s of [-1.3, 0, 1.3]) this.ball(s * k, .9 * k, (bz - .1) * k, .85 * k);
    const r = this.model;
    this.rollTracks = [track(r, 1.15, 4.4, .55, .62), track(r, -1.15, 4.4, .55, .62)];
    prof(r, YEL, [[-1.9, .6], [-1.9, 1.75], [.1, 1.75], [2.0, 1.6], [2.1, .7]], 1.6);
    prof(r, DARK, [[2.05, .7], [1.98, 1.55], [2.14, 1.55], [2.2, .7]], 1.4);
    prof(r, YEL, [[-1.5, 1.7], [-1.5, 2.95], [.1, 2.95], [.35, 1.7]], 1.6);
    prof(r, GLASS, [[-1.3, 1.95], [-1.3, 2.8], [.05, 2.8], [.2, 1.95]], 1.66, 0, .01); prof(r, GLASS, [[.1, 2.85], [.36, 1.8], [.4, 1.8], [.16, 2.85]], 1.35, 0, .01);
    cyl(r, STEEL, .07, .9, .5, 2.15, 1.1);
    for (const s of [-1, 1]) { box(r, LAMP, .2, .14, .06, s * .55, 3.05, .1); prof(r, STEEL, [[-2.6, 1.1], [-2.0, 1.1], [-2.0, .9], [-2.45, .9], [-2.6, .1], [-2.75, .15]], .14, s * .5, .01); }
    this.cabin = { obj: r, pos: [0, 2.5, -.4] };
    beacon(r, 0, 3.05, -1.0);
    for (const s of [-1, 1]) decal(r, 'BLÅFJELL ' + type, 1.5, .34, s, s * .8, 1.45, -.85);
    // River: en bjelke med tre tenner bak på maskinen. Den senkes ned i bakken og løsner fast grunn.
    if (ripper) { const g = this.ripG = new THREE.Group(); g.position.set(0, 1.35, -2.5); r.add(g); g.userData.dirty = true; box(g, DARK, 2.3, .3, .34, 0, 0, 0); for (const s of [-.85, 0, .85]) { box(g, STEEL, .12, 1.05, .28, s, -.5, -.1); box(g, DARK, .2, .22, .5, s, .05, .3); } }
    const b = this.bladeG = new THREE.Group(); r.add(b); b.userData.dirty = true;
    // Selve skjæret dreier om sin egen midte, så det kan vinkles og legge massen ut til siden.
    const bp = this.bladeP = new THREE.Group(); bp.position.z = 2.7; b.add(bp);
    this.bladeM = prof(bp, YEL, [[2.75, 0], [2.5, .35], [2.45, .8], [2.65, 1.25], [2.78, 1.25], [2.58, .8], [2.62, .4], [2.88, 0]], 1, 0, .01);
    this.edge = prof(bp, STEEL, [[2.78, -.06], [2.68, .16], [2.74, .18], [2.94, -.06]], 1, 0, .005);
    this.bladeM.position.z = this.edge.position.z = -2.7;
    for (const s of [-1, 1]) { prof(b, DARK, [[-.2, .42], [-.2, .62], [2.6, .5], [2.6, .28]], .18, s * 1.62, .01); put(b, new THREE.CylinderGeometry(.06, .06, 1.5, 10).rotateX(1.1), ROD, s * .7, 1.1, 1.9); }
    this.guide = new THREE.Mesh(new THREE.PlaneGeometry(4, 26).rotateX(-Math.PI / 2).translate(0, 0, 13), new THREE.MeshBasicMaterial({ color: 0x3aa0ff, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }));
    this.guide.rotation.order = 'YXZ'; this.guide.visible = false; w.scene.add(this.guide);
    this.fit = fit; if (rig) this.useModel(rig);
    r.scale.setScalar(k);
    this.place(x, z, yaw);
  }
  // Setter inn den ferdige modellen og skjuler de kodebygde delene. Riveren beholdes, og flyttes til modellens bakende.
  useModel(rig) {
    const m = this.model, F = this.fit; for (const c of m.children) if (c !== this.ripG) c.visible = false;
    this.rig = rig; rig.scene.scale.setScalar(F.scale); rig.scene.position.set(F.x, F.y, F.z); m.add(rig.scene); this.meas = measureBlade(rig, F, m, F.key + this.k, this.baseBlade / this.k);
    // Førerplassen: målt for D5K2, ellers rett over setet i modellen.
    let at = F.cab; if (!at) { rig.scene.updateWorldMatrix(true, true); const p = rig.p.cab_seat.getWorldPosition(new THREE.Vector3()); m.worldToLocal(p); at = [p.x, p.y + .95, p.z + .1]; }
    const cab = new THREE.Group(); cab.position.set(...at); m.add(cab); this.cabin = { obj: cab, pos: [0, 0, 0] };
    if (this.ripG) { this.ripG.position.z = F.rear - .22; if (F.ownRipper) this.ripG.visible = false; }
  }
  toggleGrade() { this.grade = this.grade ? null : { x: this.x, z: this.z, y: this.y, yaw: this.yaw, s: 0 }; }
  planeY(x, z) { const g = this.grade; return g.y + g.s * ((x - g.x) * Math.sin(g.yaw) + (z - g.z) * Math.cos(g.yaw)); }
  // Maskin og jord går alltid i takt. Henger skjermkortet etter med jorda, venter maskinen heller enn å kjøre fra den.
  step(dt, inp) { if (this.field?.k?.late >= 4 && Math.abs(this.speed) > .05 && (this.held = (this.held ?? 0) + dt) < 3) return; this.held = 0; super.step(dt, inp); }
  // En tung maskin bruker tid på å komme i gang og på å stoppe. D5 er oppe i fart på en tredel av et sekund, D11 på trekvart.
  control(dt, inp) {
    this.driven = inp.active; const r = 2.2 / Math.sqrt(this.heavy) * dt; this.thrS = clamp(inp.thr, (this.thrS ?? 0) - r * 1.6, (this.thrS ?? 0) + r); if (Math.abs(this.thrS) < .06 && !inp.thr) this.thrS = 0;
    if (this.field?.wait) { this.thrS = 0; this.body.vel.x *= .8; this.body.vel.z *= .8; }
    // Tung kropp og lange belter: den vipper rolig over kanter i stedet for å danse.
    const w = this.body.ang, dk = Math.exp(-dt * (this.pull > 1 ? 3 : 2.6)); w.x *= dk; w.z *= dk;
    // Motoren har en viss effekt: jo tyngre last, jo saktere går det. Beltene har et visst grep: blir motstanden større enn det, står maskinen og spinner til skjæret løftes.
    // Grensa ligger godt over et fullt skjær som samtidig skjærer så dypt det rekker: det skal maskinen klare, om enn tungt. Opp til en tredel av grensa merkes ikke.
    // Derfra går det tyngre og tyngre. Ved grensa kryper maskinen framover mens jorda velter over skjæret. Først ved tre ganger grensa, en ren vegg, står den, og da slipper jorda taket igjen etter et øyeblikk.
    // En tung maskin med lite skjær har krefter til overs, så grensa økes med vekta.
    const top = (this.meas?.top ?? 1.2) * this.k + .12, geo = FRONT * this.bladeW * top * top / 1.2 + CUT * this.bladeW * 1.4 * -this.minBlade, full = geo * clamp(Math.sqrt(this.baseMass * 9.81 * .65 / geo), 1.25, 1.6) * 1.25, u = (this.loadF ?? 0) / full, x = clamp((u - .35) / .65, 0, 1), crawl = u > 3 ? 0 : Math.max(.05, .12 * clamp((1.8 - u) / .5, 0, 1)), slow = this.thrS > 0 ? Math.max(1 - x * x, crawl) : 1; this.lug = 1 - slow; this.stall = this.thrS > .3 && slow < .2; this.fullF = full;
    this.driveTracks({ ...inp, thr: this.thrS * slow }); this.work(dt, inp);
  }
  // Alt skjæret gjør: løft, vinkel, autonivå og skyving av masse.
  work(dt, inp) {
    const g = this.grade, yaw = this.yaw;
    // Skjæret holder høyden sin selv om nesa på maskinen vipper. Ellers graver det seg ned når nesa dupper, maskinen kjører ned i sitt eget hull, og bunnen blir et vaskebrett.
    // even er hvor mye skjæret er flyttet for å veie opp for vippingen nå. Slakere endringer, som en bakke, følger det med på.
    const sl = this.slope; this.slopeF = Math.abs((this.slopeF ?? sl) - sl) > .5 ? sl : lerp(this.slopeF ?? sl, sl, 1 - Math.exp(-dt * Math.max(.3, Math.abs(this.speed)) / (4 * (this.k ?? 1)))); this.blade -= this.even ?? 0;
    this.even = clamp((this.slopeF - sl) * this.bz, -.4 * (this.k ?? 1), .4 * (this.k ?? 1));
    // Skjæret går aldri dypere i fast grunn enn det er laget for. Uten dette graver maskinen seg stadig dypere når skjæret står helt nede, og blir stående og slite.
    // over er hvor fort skjæret må opp for å holde den dybden.
    const fd = this.field?.deep ?? 0, dmax = -(this.minBlade ?? -.55), over = this.speed > -.05 && fd > dmax ? Math.min(1.5, (fd - dmax) * 6) : 0;
    if (inp.active) {
      this.angleV = lerp(this.angleV ?? 0, (inp.angle ?? 0) * .4, 1 - Math.exp(-dt * 7)); this.bladeA = this.rig && !this.fit.canAngle ? 0 : clamp(this.bladeA + this.angleV * dt, -.44, .44);   // opptil 25 grader til hver side, rundt 23 grader i sekundet
      if (g) { if (!g.lock) g.s = clamp(g.s + inp.lift * dt * .12, -.4, .4); if (Math.abs(this.speed) < .1 && Math.abs(inp.steer) > .1) Object.assign(g, { x: this.x, z: this.z, y: this.planeY(this.x, this.z), yaw }); }
      else { this.liftV = lerp(this.liftV ?? 0, inp.lift * .6, 1 - Math.exp(-dt * 7)); if (inp.lift) this.floated = 0;
        // Det skjæret er løftet for å holde dybden, senkes igjen så snart bakken tillater det. Føreren får tilbake høyden han satte.
        const up = (this.stall && inp.lift >= 0 ? dt * .12 : 0) + over * dt, down = !up && !inp.lift && fd < dmax * .8 ? Math.min(this.floated ?? 0, dt * .5) : 0; this.floated = Math.max(0, (this.floated ?? 0) + up - down);
        this.blade = clamp(this.blade + this.liftV * dt + up - down, this.minBlade ?? -.55, this.maxBlade ?? 1.3); }   // 60 cm i sekundet, med myk start og stopp
    }
    if (g) { this.point(0, 0, this.bz, C); // Står maskinen fast i for dypt kutt, løftes skjæret litt til den får tak igjen.
      this.relief = clamp(this.relief + (over > 0 ? over * dt : this.stall ? dt * .3 : (this.lug ?? 0) < .5 && fd < dmax * .85 ? -dt * .15 : 0), 0, 1.5);      // skjæret holder linja. Bare når maskinen står helt fast, letter det litt, slik en fører ville gjort
     
      this.blade = lerp(this.blade, clamp((this.planeY(C.x, C.z) - C.y) / Math.max(.5, this.body.dir(Y, D).y), ((this.pull ?? 0) > 1 ? this.minBlade : -.35) + this.even, 1.4) + this.relief - this.even, 1 - Math.exp(-dt * 18)); }   // D5 tar aldri mer enn 35 cm per tur. D9 og D11 tar så dypt som skjæret rekker
    this.blade += this.even;
    // Med autonivå krenger skjæret motsatt av maskinen, så eggen følger linja også når det ene beltet står høyere.
    this.bladeT = lerp(this.bladeT ?? 0, g ? clamp(g.s * Math.sin(g.yaw - yaw) - this.body.dir(C.set(1, 0, 0), C).y, -.17, .17) : 0, 1 - Math.exp(-dt * 12));
    this.guide.visible = !!g && inp.active;
    if (g) { this.guide.position.set(this.x, this.planeY(this.x, this.z) + .08, this.z); this.guide.rotation.set(-Math.atan(g.s * Math.cos(yaw - g.yaw)), yaw, 0); this.guide.scale.x = this.bladeW / 4; }
    this.arm?.(); this.pushed = 0; const was = this.bladeF; this.bladeF = 0;
    this.plow(dt, this.speed > .05 || (was > 0 && inp.thr > .3));
    if (this.ripG) this.ripWork(dt, inp);
  }
  // Skyvearmene dreier om leddet sitt. Vinkelen som setter eggen i riktig høyde, avgjør også hvor langt fram den står, og hvor mye skjæret heller.
  arm() { const M = this.meas; if (!M) return; this.lean = Math.asin(clamp((this.blade / this.k - M.py) / M.R, -.95, .95)) - M.a0; this.bz = (M.pz + M.R * Math.cos(M.a0 + this.lean)) * this.k; }
  steel() { const M = this.meas; if (!M) return null; const F = this.faceNow ??= new Float32Array(40), s = Math.tan(this.lean), k = this.k; for (let i = 0; i < 40; i++) F[i] = (M.f[i] - s * M.top * (i / 5 | 0) / 7) * k; return F; }
  // Riveren holdes nede med mellomrom. Mens maskinen kjører framover, løsner tennene opptil 45 cm fast grunn i en stripe bak den.
  // Massen blir liggende, men er løs etterpå, så skjæret eller en hjullaster tar den i ett tak. Fjell går også, bare tregere.
  ripWork(dt, inp) {
    this.rip = lerp(this.rip, inp.active && inp.dump ? 1 : 0, 1 - Math.exp(-dt * 4)); this.ripped = 0;
    if (this.rip < .8 || this.speed < .15) return;
    const t = this.w.t, [x, z] = this.at(0, -2.7 * this.k);
    t.each(x, z, 1.5, i => { this.ripped += t.loosen(i, dt * .6, .45); });
    this.bladeF += 4e4 + this.ripped / dt * 3e4;   // tennene holder igjen
    if (this.ripped > 0 && Math.random() < .35) this.w.dust(x + (Math.random() - .5) * 2, t.sample(x, z) + .3, z + (Math.random() - .5) * 2, 1.5);
  }
  // Skjæret kutter alt over eggen og legger massen rett foran, så haugen bygger seg opp i selve terrenget.
  plow(dt, cutting) {
    const t = this.w.t, e = this.point(0, this.blade, this.bz, new THREE.Vector3()), left = this.body.dir(C.set(1, 0, 0), C).y + (this.bladeT ?? 0);
    // Skjæret arbeider i et fint felt: det kutter fast grunn, skyver massen foran seg og etterlater en jevn renne. Formen blir liggende når maskinen drar videre.
    const f = this.field ??= new BladeField(t, this.w.scene, this.w.detail);
    // Vinklet skjær: positiv vinkel har venstre ende bakerst, og massen glir da mot venstre og ut forbi enden.
    const yaw = this.yaw + this.bladeA;
    // Beltene: der de ligger, hvor brede de er, og hvor mye løs jord som blir igjen under dem.
    const K = this.k ?? 1, M = this.yaw, tracks = this.pull ? { nx: Math.sin(M), nz: Math.cos(M), rx: Math.cos(M), rz: -Math.sin(M), len: 2.95 * K, half: .36 * K, keep: this.pull > 1 ? .05 : .09, rate: this.pull > 1 ? 400 : 30, belts: [...[1, -1].map(s => { const p = this.at(s * 1.15 * K, 0); return { x: p[0], z: p[1] }; }), { x: this.x, z: this.z, belly: true, half: .8 * K, keep: .3 * K, out: 1.51 * K }] } : null;      // det siste er buken mellom beltene: jord som har gått over skjæret, skyves ut til sidene
    f.step(dt, { tracks, len: 7.4 * K, x: e.x, y: e.y, z: e.z, nx: Math.sin(yaw), nz: Math.cos(yaw), rx: Math.cos(yaw), rz: -Math.sin(yaw), hw: this.bladeW / 2, top: (this.meas?.top ?? 1.2) * (this.k ?? 1), face: this.steel?.(), left, speed: Math.max(0, this.speed), act: clamp(this.speed / 1.4, 0, 1), cut: cutting, back: this.speed < -.05, v: this.speed, power: this.pull ?? 1, cap: this.cap, R: (this.meas?.cav ?? .12) * (this.k ?? 1) });
    f.draw();
    if (f.cutNow > 0) { this.w.stats.dug += f.cutNow * .15; if (Math.random() < .05) { const p = this.at((Math.random() - .5) * this.bladeW, this.bz + .75); this.w.dust(p[0], e.y + 1, p[1], 1); } }
    this.pushed = f.front; this.pushing = f.front > .05 && this.speed > .15;
    // Motstanden: haugen som dras langs bakken, og jorda som skjæres løs. Den kan bli stor, men aldri større enn at maskinen kommer seg fram.
    // Haugen veier rundt 1,6 tonn per kubikkmeter og dras langs bakken. Skjæringen koster mer jo dypere og bredere den er.
    // Står maskinen fast, slipper ikke skjæret taket i bakken: motstanden blir stående til skjæret løftes eller føreren slipper gassen.
    // Motstanden: jorda som skjæres løs, og all løs jord som ligger i veien foran skjæret.
    // Skjæret er laget for en viss dybde, og så dypt går det uten ekstra motstand. Bare dypere enn det blir det fort mye tyngre.
    const dm = -(this.minBlade ?? -.5), cutF = f.deep * this.bladeW * CUT * (1 + 3 * Math.max(0, f.deep / dm - 1) ** 2);
    if (this.stall) { this.stallT = (this.stallT ?? 0) + dt; if (this.stallT > 1.2 && !this.stallSaid && this.driven) { this.stallSaid = true; this.w.say('Tungt. Skjæret letter litt av seg selv, så maskinen kommer videre.'); } } else { this.stallT = 0; if ((this.lug ?? 0) < .3) this.stallSaid = false; }
    if (f.front > .02 || cutF > 0) { const F = f.front * FRONT + cutF; this.loadF = lerp(this.loadF ?? 0, F, 1 - Math.exp(-dt * 3)); this.bladeF = this.pull ? Math.min(this.loadF, this.pull * 34e3 * 8 * .45) * (1 - (this.lug ?? 0)) ** 2 : Math.min(9e4, f.front * 5e3 + f.deep * 8e4); } else this.loadF = (this.loadF ?? 0) * Math.exp(-dt * 3);
  }
  // Massen foran skjæret holder igjen.
  forces(h) {
    const v = this.speed;
    if (this.bladeF <= 0 || v < .02) return;
    this.point(0, .6, this.bz, C); this.body.dir(Z, D);
    this.body.impulse(D, -Math.min(this.bladeF * h, v * this.body.effMass(C, D)), C);
  }
  after(dt) {
    // Skjæret tegnes i modellens egne mål.
    this.bladeG.position.y = this.blade / this.k; this.bladeP.rotation.y = this.bladeA; this.bladeM.scale.x = this.edge.scale.x = this.bladeW / this.k;
    if (this.ripG) this.ripG.position.y = lerp(1.35, .72, this.rip);
    this.side = this.side ?? [0, 0];
    this.wheels.forEach(w => { this.side[w.side > 0 ? 0 : 1] += w.vf * dt / 4; });
    this.rollTracks.forEach((f, i) => f(this.side[i]));
    if (this.rig) {
      // Modellen stilles etter fysikken: beltene etter hvor langt de har gått, og skyvearmen etter høyden på eggen.
      const F = this.fit, s = F.scale * this.k; this.arm(); const lift = this.lean * 57.2958;
      this.rig.p.d5_blade.scale.y = this.bladeW / (F.blade * s);
      this.rig.update({ left: -this.side[0] / s, right: -this.side[1] / s, lift, angle: F.canAngle ? this.bladeA * 57.2958 : 0, tilt: (this.bladeT ?? 0) * 57.2958 });
    }
  }
}

export class Roller extends Machine {
  constructor(w, x, z, yaw) {
    super(w, { mass: 9000, box: [2.3, 2.4, 4.6], comH: 1, clear: .45, top: 2.9 });
    Object.assign(this, { name: 'Vals', key: 'roller' });
    const o = { n: 4, freq: 3, zeta: .7, rest: .2, fmax: 14e3, vmax: 3.6, muL: 1.3 }, r = this.model;
    this.front = [this.addWheel(.8, 1.8, .78, { ...o, steers: true }), this.addWheel(-.8, 1.8, .78, { ...o, steers: true })];
    this.rear = [1, -1].map(s => [this.addWheel(s * .95, -1.3, .72, o), wheel(r, .72, .5, s * .95, .72, -1.3)]);
    this.ball(0, 1.3, .9, 1.4); this.ball(0, 1.3, -1, 1.4);
    for (const [w] of this.rear) w.mark = .5;
    this.yoke = new THREE.Group(); this.yoke.position.set(0, .78, 1.8); r.add(this.yoke);
    this.drum = put(this.yoke, new THREE.CylinderGeometry(.78, .78, 2.2, 32).rotateZ(Math.PI / 2), DRUM);
    for (const s of [-1, 1]) box(this.yoke, YEL, .14, .4, 2.1, s * 1.22, .1, -.5);
    prof(r, YEL, [[-2.1, .8], [-2.1, 1.65], [-.4, 1.75], [.6, 1.3], [.6, .8]], 1.7);
    prof(r, YEL, [[-.9, 1.6], [-.9, 2.9], [.5, 2.9], [.6, 1.6]], 1.5); prof(r, GLASS, [[-.75, 1.85], [-.75, 2.75], [.38, 2.75], [.45, 1.85]], 1.56, 0, .01);
    this.cabin = { obj: r, pos: [0, 2.45, -.1] };
    beacon(r, 0, 3.0, -.2); box(r, STRIPE, 1.5, .18, .08, 0, 1.05, -2.2);
    for (const s of [-1, 1]) decal(r, 'BLÅFJELL V9', .95, .2, s, s * .75, 1.74, -.2);
    this.place(x, z, yaw);
  }
  control(dt, inp) {
    this.steer = lerp(this.steer, inp.steer * .5, 1 - Math.exp(-dt * 4));
    for (const w of this.wheels) { w.thr = inp.thr; w.vmax = 3.6 * this.pace; if (w.steers) w.steer = this.steer; }
    if (Math.abs(this.speed) > .1) { const p = this.at(0, 1.8); this.w.t.each(p[0], p[1], 1.4, i => this.w.t.press(i, dt * 2.2)); }
  }
  after(dt) {
    this.yoke.rotation.y = this.steer; this.yoke.position.y = this.front[0].at.y + this.comH - this.front[0].len;
    this.drum.rotation.x += this.front[0].vf / .78 * dt;
    for (const [w, g] of this.rear) { g.position.y = w.at.y + this.comH - w.len; g.spin.rotation.x += w.vf / w.r * dt; }
  }
}

// Hjullaster: rammestyrt, med en bred skuff foran som fyller seg når den kjøres inn i løs masse, og tømmer over karmen på dumperen.
export class Loader extends Machine {
  // size velger størrelsen fra LOADERS.
  constructor(w, x, z, yaw, size = 0) {
    const { k, mass, cap, type } = LOADERS[size], heavy = mass / 16000;
    super(w, { mass, box: [2.7 * k, 2.6 * k, 6.2 * k], comH: 1.05 * k, clear: .6 * k, top: 3.4 * k });
    Object.assign(this, { name: 'Hjullaster ' + type, key: 'loader', size, k, heavy, thirst: heavy ** .8, baseCap: cap, cap, lift: .15, open: 0, vtop: 7, work: 0 });
    const o = { n: 4, freq: 1.6, zeta: .65, rest: .45 * k, fmax: 30e3 * heavy, vmax: 7, muL: 1.15, maxK: 8 }, m = this.model, R = .82, HINGE = .2;
    const f = this.frontG = new THREE.Group(); f.position.z = HINGE; m.add(f);
    this.vis = [];
    for (const [z, steers] of [[1.6, true], [-1.6, false]]) for (const s of [1, -1]) {
      const wh = this.addWheel(s * 1.12 * k, z * k, R * k, { ...o, steers }); wh.mark = .62 * k; wh.float = .5; wh.prog = 1.5;
      this.vis.push([wh, steers ? wheel(f, R, .62, s * 1.12, R, z - HINGE) : wheel(m, R, .62, s * 1.12, R, z)]);
    }
    this.ball(0, 1.7 * k, 1.5 * k, 1.4 * k); this.ball(0, 1.7 * k, -1.4 * k, 1.45 * k);
    // Bakvogn: motor, hytte og motvekt.
    box(m, DARK, 1.1, .4, 3.4, 0, 1.2, -1.45); put(m, new THREE.CylinderGeometry(.3, .3, .8, 18), STEEL, 0, 1.25, HINGE);
    prof(m, YEL, [[-3.2, 1.4], [-3.25, 2.2], [-2.9, 2.5], [-1.0, 2.55], [-.9, 1.4]], 2.1);
    prof(m, DARK, [[-3.3, 1.2], [-3.38, 1.9], [-3.2, 2.15], [-3.1, 1.2]], 2.2); box(m, STRIPE, 1.8, .18, .08, 0, 1.45, -3.42);
    prof(m, YEL, [[-1.0, 1.5], [-1.0, 3.35], [.15, 3.35], [.45, 2.55], [.45, 1.5]], 1.5);
    prof(m, GLASS, [[.13, 3.3], [.42, 2.55], [.47, 2.57], [.18, 3.32]], 1.3, 0, .01);
    box(m, GLASS, 1.54, .62, .8, 0, 2.85, -.35); box(m, GLASS, 1.2, .6, .04, 0, 2.85, -1.01); box(m, DARK, 1.62, .07, 1.3, 0, 3.42, -.3);
    beacon(m, -.5, 3.46, -.6); cyl(m, DARK, .09, 1.1, .6, 3.0, -1.9);
    for (const s of [-1, 1]) {
      box(m, YEL, .66, .1, 2.0, s * 1.12, 1.74, -1.6); box(m, RED, .2, .14, .06, s * .9, 1.75, -3.4); box(m, LAMP, .24, .14, .06, s * .5, 3.2, .22);
      decal(m, 'BLÅFJELL ' + type, 1.5, .3, s, s * 1.055, 2.0, -2.0);
      for (const z of [-1.0, -.3]) cyl(m, ORANGE, .03, .8, s * 1.0, 2.1, z);
    }
    this.cabin = { obj: m, pos: [0, 2.9, -.3] };
    // Forvogn: framaksel, løftearmer og skuff. Armene dreier om et punkt høyt på forvogna.
    box(f, DARK, 1.2, .5, 2.3, 0, 1.25, 1.3); prof(f, YEL, [[.3, 1.4], [.3, 2.3], [1.0, 2.45], [1.9, 1.9], [1.9, 1.4]], 1.3);
    for (const s of [-1, 1]) box(f, YEL, .66, .1, 2.0, s * 1.12, 1.74, 1.4);
    const arm = this.arm = new THREE.Group(); arm.position.set(0, 2.25, .9); f.add(arm);
    for (const s of [-1, 1]) { prof(arm, YEL, [[-.15, -.16], [1.5, .12], [2.75, -.2], [2.85, 0], [2.75, .2], [1.5, .46], [-.15, .16]], .2, s * .78); put(arm, new THREE.CylinderGeometry(.08, .08, 1.5, 10).rotateX(1.15), ROD, s * .5, -.25, .9); }
    put(arm, new THREE.CylinderGeometry(.07, .07, 1.7, 10).rotateZ(Math.PI / 2), STEEL, 0, 0, 2.75);
    const bk = this.bucket = new THREE.Group(); bk.position.set(0, 0, 2.75); arm.add(bk); bk.userData.dirty = true;
    const side = [[-.1, .55], [.25, .6], [.5, .2], [1.25, -.52], [1.2, -.6], [.1, -.62], [-.28, -.3]];
    for (const s of [-1, 1]) prof(bk, DARK, side, .08, s * 1.4, .01);
    prof(bk, YEL, [[.25, .6], [-.1, .55], [-.28, -.3], [.1, -.62], [1.2, -.6], [1.2, -.53], [.14, -.54], [-.19, -.28], [-.03, .48], [.25, .53]], 2.8, 0, .01);
    prof(bk, STEEL, [[1.12, -.62], [1.36, -.6], [1.36, -.55], [1.12, -.53]], 2.86, 0, .01);
    for (let i = -4; i <= 4; i++) prof(bk, STEEL, [[1.3, -.62], [1.62, -.6], [1.3, -.5]], .1, i * .32, .005);
    this.fill = heap(bk, 1.25, .55); this.fill.position.set(0, -.5, .55);
    m.scale.setScalar(k);
    this.place(x, z, yaw);
  }
  control(dt, inp) {
    this.steer = lerp(this.steer, inp.steer * .62 / (1 + Math.abs(this.speed) * .1), 1 - Math.exp(-dt * 5));
    const K = this.k, pull = 4 * 30e3 * this.heavy * (this.body.mass / this.baseMass) ** .45; let sum = 0; for (const w of this.wheels) sum += w.N;
    for (const w of this.wheels) { w.thr = inp.thr; w.fmax = sum > 1 ? pull * w.N / sum : pull / 4; w.vmax = this.vtop * (inp.thr < 0 ? .6 : 1) * this.pace; if (w.steers) w.steer = this.steer; }
    if (inp.active) this.lift = clamp(this.lift + inp.lift * dt * .55, 0, 1);
    const t = this.w.t, edgeY = lerp(-.25, 4.9, this.lift) * K; this.work = 0;
    // Skuffa fyller seg når den står lavt og maskinen kjører framover inn i massen. Løs masse går rett inn, fast grunn skrapes sakte.
    if (this.lift < .2 && this.speed > .15 && this.load.v < this.cap) {
      const e = this.point(0, edgeY, 4.35 * K, C), before = this.load.v;
      t.each(e.x, e.z, 2.1 * K, (i, d, x, z) => {
        const [lx, lz] = this.local(x, z), room = this.cap - this.load.v;
        if (Math.abs(lx) > 1.4 * K || lz < 3.7 * K || lz > 4.9 * K || room <= 0) return;
        const cut = t.heightAt(i) - e.y;
        if (cut > .01) t.take(i, Math.min(cut, t.loose[i] + dt * .5, room / .5625), this.load);
      });
      this.work = this.load.v - before; this.w.stats.dug += this.work;   // alt hjullasteren tar opp, teller som gravd
      if (this.work > .002 && Math.random() < .5) { this.w.nature.spray(e.x, e.y + .6, e.z, 2, this.load, 1.2, 2); this.w.dust(e.x, e.y + .6, e.z, 1.6); }
    }
    const dump = inp.active && inp.dump && this.load.v > 0;
    this.open = lerp(this.open, dump ? 1 : 0, 1 - Math.exp(-dt * 7));
    if (dump && this.open > .5) { this.point(0, edgeY + .1, 4.5 * K, C); this.w.pour(this.load, dt * this.cap * 1.1, C, this.body.vel, 1.1, .03); }
    this.body.setMass(this.baseMass + this.payload);
  }
  after(dt) {
    this.frontG.rotation.y = this.steer;
    // Armene løfter, og skuffa holdes vannrett til den tømmes.
    const a = lerp(.62, -.86, this.lift); this.arm.rotation.x = a;
    this.bucket.rotation.x = -a + lerp(this.lift < .2 ? 0 : -.35, 1.15, this.open);
    this.fill.show(this.load, this.cap);
    for (const [w, g] of this.vis) { g.position.y = (w.at.y + this.comH - w.len) / this.k; g.spin.rotation.x += (w.slipping && !w.braking ? w.thr * 9 : w.vf / w.r) * dt; }
  }
}

// Veihøvel: lang ramme med skjæret under midten. Den tar tynne lag og jevner ut, og er raskere enn bulldoseren på vei.
export class Grader extends Machine {
  constructor(w, x, z, yaw) {
    super(w, { mass: 15000, box: [2.5, 2.6, 8.6], comH: 1.0, clear: .55, top: 3.3 });
    Object.assign(this, { name: 'Veihøvel', key: 'grader', ram: 2, bz: .9, minBlade: -.18, blade: .35, bladeA: 0, bladeW: 3.7, cap: 2.2, grade: null, pushed: 0, bladeF: 0, relief: 0, vtop: 6 });
    const o = { n: 6, freq: 3, zeta: .65, rest: .3, fmax: 17e3, vmax: 6, muL: 1.2, maxK: 8 }, m = this.model, R = .62; this.vis = [];
    for (const [z, steers] of [[3.5, true], [-1.9, false], [-3.1, false]]) for (const s of [1, -1]) { const wh = this.addWheel(s * 1.1, z, R, { ...o, steers }); wh.mark = .45; this.vis.push([wh, wheel(m, R, .45, s * 1.1, R, z)]); }
    this.ball(0, 1.6, 3, 1.3); this.ball(0, 1.7, .2, 1.3); this.ball(0, 1.7, -2.6, 1.45);
    prof(m, YEL, [[-1.2, 1.55], [-1.2, 2.0], [3.2, 1.75], [3.9, 1.2], [3.9, .95], [3.1, 1.4]], .5);
    box(m, DARK, 2.2, .22, .3, 0, .95, 3.5); box(m, DARK, .9, .34, 2.4, 0, 1.0, -2.5);
    prof(m, YEL, [[-4.0, 1.05], [-4.05, 2.1], [-3.7, 2.3], [-1.6, 2.3], [-1.5, 1.05]], 2.1); prof(m, DARK, [[-4.1, .95], [-4.16, 1.7], [-4.0, 1.9], [-3.95, .95]], 2.14); box(m, STRIPE, 1.7, .18, .08, 0, 1.2, -4.2);
    prof(m, YEL, [[-1.6, 1.5], [-1.6, 3.3], [-.35, 3.3], [0, 2.5], [0, 1.5]], 1.5); prof(m, GLASS, [[-.37, 3.25], [-.03, 2.5], [.02, 2.52], [-.32, 3.27]], 1.3, 0, .01);
    box(m, GLASS, 1.54, .62, .85, 0, 2.85, -.95); box(m, DARK, 1.62, .07, 1.4, 0, 3.37, -.85); beacon(m, -.5, 3.4, -1.1); cyl(m, DARK, .08, 1.0, .65, 2.8, -2.6);
    for (const s of [-1, 1]) { box(m, LAMP, .24, .14, .06, s * .5, 3.15, -.18); box(m, RED, .2, .14, .06, s * .85, 1.5, -4.2); decal(m, 'BLÅFJELL G12', 1.5, .3, s, s * 1.055, 1.75, -2.8); }
    this.cabin = { obj: m, pos: [0, 2.85, -.8] };
    const b = this.bladeG = new THREE.Group(); m.add(b); b.userData.dirty = true;
    put(b, new THREE.TorusGeometry(.95, .07, 8, 26).rotateX(Math.PI / 2), DARK, 0, .85, .9);
    for (const s of [-1, 1]) put(b, new THREE.CylinderGeometry(.05, .05, 1.0, 10), ROD, s * .7, 1.2, .9);
    const bp = this.bladeP = new THREE.Group(); bp.position.z = .9; b.add(bp);
    this.bladeM = prof(bp, YEL, [[.05, 0], [-.14, .28], [-.12, .62], [.02, .62], [0, .3], [.16, 0]], 1, 0, .01); this.edge = prof(bp, STEEL, [[.06, -.05], [-.02, .12], [.04, .13], [.2, -.05]], 1, 0, .005);
    this.guide = new THREE.Mesh(new THREE.PlaneGeometry(4, 26).rotateX(-Math.PI / 2).translate(0, 0, 13), new THREE.MeshBasicMaterial({ color: 0x3aa0ff, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }));
    this.guide.rotation.order = 'YXZ'; this.guide.visible = false; w.scene.add(this.guide);
    this.place(x, z, yaw);
  }
  control(dt, inp) {
    this.steer = lerp(this.steer, inp.steer * .55 / (1 + Math.abs(this.speed) * .1), 1 - Math.exp(-dt * 5));
    for (const w of this.wheels) { w.thr = inp.thr; w.vmax = this.vtop * (inp.thr < 0 ? .6 : 1) * this.pace; if (w.steers) w.steer = this.steer; }
    this.work(dt, inp);
  }
  after(dt) {
    this.bladeG.position.y = this.blade; this.bladeP.rotation.y = this.bladeA; this.bladeM.scale.x = this.edge.scale.x = this.bladeW;
    for (const [w, g] of this.vis) { g.position.y = w.at.y + this.comH - w.len; g.rotation.y = w.steer; g.spin.rotation.x += (w.slipping && !w.braking ? w.thr * 9 : w.vf / w.r) * dt; }
  }
}
for (const k of ['toggleGrade', 'planeY', 'work', 'plow', 'forces']) Grader.prototype[k] = Dozer.prototype[k];

// Borerigg: borer et hull og lader det. En boret ladning sitter dypere og sprenger et større krater enn dynamitt lagt på bakken.
export class Drill extends Machine {
  constructor(w, x, z, yaw) {
    super(w, { mass: 9000, box: [2.3, 2.6, 4.2], comH: .9, clear: .45, top: 3 });
    Object.assign(this, { name: 'Borerigg', key: 'drill', ram: 2, bore: 0, work: 0, vtop: 2.6 });
    this.addTracks(.95, [-1.4, -.45, .45, 1.4], { freq: 3.5, zeta: .8, rest: .2, fmax: 20e3, vmax: 2.6, muF: 1.3, muL: 1.2 });
    this.ball(0, 1.3, .6, 1.3); this.ball(0, 1.3, -.9, 1.3);
    const r = this.model; this.rollTracks = [track(r, .95, 3.8, .42, .5), track(r, -.95, 3.8, .42, .5)];
    box(r, DARK, 1.5, .4, 3.0, 0, .75, 0); prof(r, YEL, [[-1.8, .95], [-1.8, 1.85], [.3, 1.85], [.7, .95]], 1.5);
    prof(r, YEL, [[-1.3, 1.8], [-1.3, 2.9], [-.3, 2.9], [-.05, 2.2], [-.05, 1.8]], 1.1, -.2); box(r, GLASS, 1.14, .55, .7, -.2, 2.5, -.75); beacon(r, -.2, 2.97, -.9);
    for (const s of [-1, 1]) decal(r, 'BLÅFJELL B4', 1.2, .26, s, s * .755, 1.42, -.75);
    const mast = new THREE.Group(); mast.position.set(0, .55, 2.25); r.add(mast);
    box(mast, DARK, .3, 6.4, .3, 0, 3.2, 0); box(r, DARK, .16, .16, 2.0, 0, 2.2, 1.3).rotation.x = -.55;
    this.rod = put(mast, new THREE.CylinderGeometry(.06, .06, 5.4, 10), ROD, 0, 3.0, .25); this.head = box(mast, YEL, .5, .5, .5, 0, 5.8, .25);
    this.cabin = { obj: r, pos: [-.2, 2.45, -.6] };
    this.place(x, z, yaw);
  }
  control(dt, inp) {
    this.driveTracks(inp);
    const hold = inp.active && inp.dump, still = Math.abs(this.speed) < .15;
    if (hold && still && this.bore < 1) {
      // Boringen tar rundt tre sekunder. Når den er nede, lades hullet.
      this.bore = Math.min(1, this.bore + dt / 2.8); this.work = .01; const [x, z] = this.at(0, 2.5);
      if (Math.random() < .5) this.w.dust(x, this.y + .3, z, 1.3);
      if (this.bore >= 1) this.w.charge?.(x, z, true);
    } else { this.work = 0; if (!hold) this.bore = Math.max(0, this.bore - dt * 1.4); }
  }
  after(dt) {
    this.head.position.y = 5.8 - this.bore * 4.7; this.rod.position.y = 3.0 - this.bore * 2.6; if (this.work) this.rod.rotation.y += dt * 22;
    this.side = this.side ?? [0, 0]; this.wheels.forEach(w => { this.side[w.side > 0 ? 0 : 1] += w.vf * dt / 4; }); this.rollTracks.forEach((f, i) => f(this.side[i]));
  }
}
