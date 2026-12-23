// Utseende som hentes utenfra: kontaktskygger (N8AO), himmellys og fotoskannede bakketeksturer (Poly Haven, CC0).
// Alt her er valgfritt. Hvis noe ikke lar seg laste, tegnes spillet som før.
import * as THREE from 'three';

const PH = 'https://dl.polyhaven.org/file/ph-assets/';
const HDRI = PH + 'HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr';
const GROUND = { Soil: 'red_laterite_soil_stones', Grass: 'leafy_grass', Rock: 'rock_face_03', Grav: 'gravel_floor_02' };
const quiet = what => e => { console.warn(`Blåfjell: ${what} ble ikke lastet.`, e); return null; };

// Tegner bildet via et mellomlager, så skygger i kroker og under maskiner kan legges på etterpå.
export async function makePost(renderer, scene, camera) {
  const mods = await Promise.all([
    import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/OutputPass.js'),
    import('three/addons/postprocessing/SMAAPass.js'), import('n8ao'),
  ]).catch(quiet('Kontaktskygger'));
  if (!mods) return null;
  const [{ EffectComposer }, { OutputPass }, { SMAAPass }, { N8AOPass }] = mods;
  const composer = new EffectComposer(renderer), ao = new N8AOPass(scene, camera, 2, 2);
  Object.assign(ao.configuration, { aoRadius: 1.6, distanceFalloff: 1, intensity: 2.6, halfRes: true, depthAwareUpsampling: true, gammaCorrection: false, color: new THREE.Color(0x1a1410) });
  ao.setQualityMode('Medium');
  composer.addPass(ao); composer.addPass(new SMAAPass(2, 2)); composer.addPass(new OutputPass());
  return {
    ao,
    resize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); },
    render() { composer.render(); },
  };
}

// Ekte himmel som lyskilde for refleksjoner og skyggesider. Sola i bildet dreies til spillets sol og dempes,
// siden sollyset allerede kommer fra en egen lampe som kaster skygge.
export async function loadSkyLight(scene, sunDir) {
  const tex = await import('three/addons/loaders/RGBELoader.js')
    .then(m => new m.RGBELoader().setDataType(THREE.FloatType).loadAsync(HDRI)).catch(quiet('Himmellyset'));
  if (!tex) return false;
  const { data, width: w, height: h } = tex.image; let best = 0, bx = 0;
  for (let i = 0, n = w * h; i < n; i++) { const l = data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]; if (l > best) { best = l; bx = i % w; } }
  const want = Math.round((Math.atan2(sunDir.z, sunDir.x) / (Math.PI * 2) + .5) * w), shift = ((bx - want) % w + w) % w, row = new Float32Array(w * 4);
  for (let y = 0; y < h; y++) {
    const o = y * w * 4; row.set(data.subarray(o, o + w * 4));
    for (let x = 0; x < w; x++) { const s = ((x + shift) % w) * 4, d = o + x * 4; for (let c = 0; c < 3; c++) data[d + c] = Math.min(row[s + c], 12); }
  }
  tex.mapping = THREE.EquirectangularReflectionMapping; tex.needsUpdate = true;
  scene.environment = tex;
  return true;
}

// Bytter bakkens støyteksturer med fotoskannede. Materialet bygges om når alle bildene er på plass.
export async function loadGround(material, uniforms, aniso) {
  const loader = new THREE.TextureLoader().setCrossOrigin('anonymous');
  const get = async (slug, map, srgb) => {
    const t = await loader.loadAsync(`${PH}Textures/jpg/1k/${slug}/${slug}_${map}_1k.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const jobs = [];
  for (const k in GROUND) {
    jobs.push(get(GROUND[k], 'diff', true).then(t => { uniforms[`t${k}A`].value = t; }));
    if (k !== 'Rock') jobs.push(get(GROUND[k], 'nor_gl', false).then(t => { uniforms[`t${k}N`].value = t; }));
  }
  const ok = await Promise.all(jobs).then(() => true, quiet('Bakketeksturene'));
  if (!ok) return false;
  material.defines = { ...material.defines, PHOTO: 1 }; material.needsUpdate = true;
  return true;
}
