import * as THREE from 'three';
import { N, CELL, HALF, DEPOT, GRAVEL, POCKET, VEIN, LEDGE, PLOT, clamp, lerp } from './world.js';
import { Terrain } from './terrain.js';
import { makeTextures } from './textures.js';
import { Debris, Dust } from './debris.js';
import { Landscape, makeSky } from './landscape.js';
import { Nature } from './nature.js';
import { Excavator, Truck, Dozer, Roller, useSoilMap, GEARS } from './machines.js';
import { buildSite, SHED } from './site.js';
import { Progress, UPGRADES, MISSIONS, PLOT_PAY, plotShare, saleValue } from './progress.js';
import { Sound } from './sound.js';
import { saveGame, loadGame, clearGame } from './storage.js';
import { makePost, loadSkyLight, loadGround } from './looks.js';
import { Marks } from './marks.js';

const $ = s => document.querySelector(s);
const kr = n => Math.round(n).toLocaleString('nb-NO') + ' kr';
const m3 = n => n.toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const canvas = $('#view');

/* ---------- Scene ---------- */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let detail = Math.min(devicePixelRatio, 1.5);      // senkes automatisk hvis maskinen sliter
renderer.setPixelRatio(detail); renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .92;
const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xaecbdc, 130, 900);
const camera = new THREE.PerspectiveCamera(55, 1, .3, 3200);
const sunDir = new THREE.Vector3(-.55, .62, .5).normalize();
const sun = new THREE.DirectionalLight(0xffe2b8, 3.4);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0012; sun.shadow.normalBias = .12;
Object.assign(sun.shadow.camera, { left: -58, right: 58, top: 58, bottom: -58, near: 1, far: 260 });
scene.add(sun, sun.target, new THREE.HemisphereLight(0xbfdcf5, 0x8a6a50, .35));

/* ---------- Verden ---------- */
const tex = makeTextures(renderer.capabilities.getMaxAnisotropy()); useSoilMap(tex.soil);
const terrain = new Terrain(), land = new Landscape(scene, terrain, tex), nature = new Nature(scene, terrain, tex);
const sky = makeSky(scene, sunDir), site = buildSite(scene, terrain), sound = new Sound();
// Himmelen lyser også opp og speiler seg i lakk, glass og vann.
{ const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(); s.add(sky); scene.environment = pm.fromScene(s, 0, 1, 4000).texture; scene.add(sky); pm.dispose(); }
scene.environmentIntensity = .8;
// Kontaktskygger, ekte himmellys og fotoskannet bakke hentes utenfra. Uten nett tegnes spillet som før.
const hemi = scene.children.find(o => o.isHemisphereLight), post = await makePost(renderer, scene, camera);
loadSkyLight(scene, sunDir).then(ok => { if (ok) { scene.environmentIntensity = .85; hemi.intensity = .15; } });
loadGround(land.material, land.material.photo, renderer.capabilities.getMaxAnisotropy());
const progress = new Progress();
const TIMBER = 90, said = { text: '', left: 0 };
let sale = 0, saleIdle = 0, active, dirtySave = false;
const world = {
  t: terrain, scene, nature, machines: [], stats: { dug: 0, ore: 0, earned: 0 },
  obstacles: [{ x: SHED.x, z: SHED.z, r: SHED.r }, { x: GRAVEL.x, z: GRAVEL.z + 5, r: 5 }],
  say(text) { if (said.text === text && said.left > 0) return; said.text = text; said.left = 3.2; $('#msg').textContent = text; $('#msg').classList.add('on'); },
  pour: (mix, vol, pos, vel, spread, pv) => debris.emit(mix, vol, pos, vel, spread, pv),
  dust: (x, y, z, size) => dust.puff(x, y, z, size),
  // En klump har truffet bakken: mottaket kjøper den, ellers blir den en del av terrenget.
  land(x, z, v, ore, gravel) {
    if (Math.hypot(x - DEPOT.x, z - DEPOT.z) < DEPOT.r) {
      const pay = saleValue({ v, ore, gravel }); progress.money += pay; world.stats.earned += pay; world.stats.ore += ore; sale += pay; saleIdle = 0;
    } else { const i = terrain.index(x, z); if (!terrain.locked(i)) terrain.add(i, v / (CELL * CELL), ore / v, gravel / v); }
  },
};
const debris = new Debris(world, tex.soil), dust = new Dust(scene), trails = world.marks = new Marks(scene, terrain);
nature.onFell = () => { progress.money += TIMBER; };
nature.onLand = t => { feel.hit(.5 * Math.min(1, 40 / (10 + Math.hypot(t.x - active.x, t.z - active.z)))); for (let k = 0; k < 6; k++) dust.puff(t.x + Math.sin(t.dir) * k * 1.5 * t.size, t.y + .5, t.z + Math.cos(t.dir) * k * 1.5 * t.size, 2); };

world.excavator = new Excavator(world, POCKET.x - 8, POCKET.z + 4, 2);
world.truck = new Truck(world, POCKET.x - 15.5, POCKET.z - .5, -.74);
world.dozer = new Dozer(world, POCKET.x - 1, POCKET.z + 15, 2.6);
world.machines.push(world.excavator, world.truck, world.dozer);
active = world.excavator;

function applyUpgrades() {
  world.excavator.cap = progress.value('bucket'); world.excavator.bucket.scale.setScalar(1 + progress.level.bucket * .16);
  world.truck.setCap(progress.value('bed'));
  world.truck.fmaxAll = 105e3 * progress.value('engine') / 100; world.truck.vtop = 9.5 * (1 + progress.level.engine * .12);
  world.dozer.bladeW = progress.value('blade');
  if (progress.level.roller && !world.roller) { world.roller = new Roller(world, -58, 60, 2.4); world.machines.push(world.roller); drawFleet(); }
}

/* ---------- Styring ---------- */
const keys = new Set(), mouse = { x: 0, y: 0, left: false, right: false, seen: false };
const cam = { yaw: 2.6, pitch: .5, dist: 19, pos: new THREE.Vector3(), look: new THREE.Vector3(), touched: 9 };
const down = (...k) => k.some(c => keys.has(c));
function select(i) {
  const m = world.machines[i]; if (!m || m === active) return;
  active = m; cam.touched = 9; drawFleet(); drawKeys();
}
addEventListener('keydown', e => {
  if (document.body.classList.contains('intro') || e.metaKey || e.ctrlKey) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (/^Digit[1-4]$/.test(e.code)) select(+e.code[5] - 1);
  if (e.code === 'Tab') select((world.machines.indexOf(active) + 1) % world.machines.length);
  if (e.code === 'KeyB') toggleShop();
  if (e.code === 'Escape') toggleShop(false);
  if (e.code === 'KeyM') world.say(sound.toggle() ? 'Lyden er av.' : 'Lyden er på.');
  if (e.code === 'KeyG' && active === world.dozer) { world.dozer.toggleGrade(); world.say(world.dozer.grade ? 'Autonivå på. Q og E endrer stigningen.' : 'Autonivå av.'); }
  if (e.code === 'KeyF') fillGravel();
  if (e.code === 'KeyV') { active.gear = (active.gear + 1) % GEARS.length; world.say(`Fart: ${GEARS[active.gear][0].toLowerCase()}`); drawKeys(); dirtySave = true; }
  if (e.code === 'KeyR') { active.place(active.x, active.z, active.yaw); world.say('Maskinen er rettet opp.'); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouse.left = mouse.right = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  canvas.focus(); canvas.setPointerCapture(e.pointerId);
  if (e.button === 0) mouse.left = true; else mouse.right = true;
});
addEventListener('pointerup', e => { if (e.button === 0) mouse.left = false; else mouse.right = false; });
canvas.addEventListener('pointermove', e => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true;
  if (mouse.right || (mouse.left && active !== world.excavator)) { cam.yaw -= e.movementX * .005; cam.pitch = clamp(cam.pitch + e.movementY * .004, .08, 1.35); cam.touched = 0; }
});
canvas.addEventListener('wheel', e => {
  e.preventDefault(); cam.dist = clamp(cam.dist * Math.exp(e.deltaY * .0012), 8, 60);
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { cam.yaw += e.deltaX * .003; cam.touched = 0; }
}, { passive: false });

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), aim = new THREE.Vector3();
function findAim() {
  ndc.set(mouse.x / innerWidth * 2 - 1, 1 - mouse.y / innerHeight * 2); ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  for (let s = 2, step = .4; s < 90; s += step) {
    const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s;
    if (y < terrain.sample(x, z) || (y < world.truck.rimY && world.truck.holds(x, z))) return aim.set(x, y, z);
  }
  return aim.set(o.x + d.x * 40, 0, o.z + d.z * 40);
}
const IDLE = { thr: 0, steer: 0, lift: 0, active: false };
function readInput() {
  return {
    active: true, dig: mouse.left, dump: down('Space'), aim: mouse.seen ? findAim() : null,
    thr: down('KeyW') - down('KeyS'), steer: down('KeyA') - down('KeyD'), lift: down('KeyE') - down('KeyQ'), angle: down('KeyZ') - down('KeyC'),
  };
}
function fillGravel() {
  const t = world.truck, room = t.cap - t.bed.volume - t.gravelQueue, cost = Math.round(room * 120);
  if (Math.hypot(t.x - GRAVEL.x, t.z - GRAVEL.z) > GRAVEL.r + 7) return world.say('Kjør dumperen til gruslageret for å fylle grus.');
  if (room < .1) return world.say('Dumperen er full.');
  if (cost > progress.money) return world.say('Du har ikke råd til et lass grus.');
  progress.money -= cost; t.gravelQueue += room; world.say(`Fyller ${m3(room)} m³ grus for ${kr(cost)}.`);
}

/* ---------- Kjørefølelse ---------- */
// Støt og tungt arbeid rister kameraet og gir dunk. hyd er hvor fort hydraulikken går akkurat nå.
const feel = {
  trauma: 0, rumble: 0, hyd: 0, of: null, vel: new THREE.Vector3(), tilt: 0, blade: 0, bladeA: 0,
  hit(k) { if (k > .12) { this.trauma = Math.max(this.trauma, Math.min(1, k)); sound.thump(Math.min(1, k)); } },
  update(dt) {
    const m = active, v = m.body.vel, e = world.excavator, t = world.truck, d = world.dozer;
    // Et brått hopp i farten er et støt: en landing, en stein eller en kollisjon.
    if (this.of === m && v.lengthSq() > 1e-4) this.hit((this.vel.distanceTo(v) - 9.81 * dt - .55) / 3.5);
    this.of = m; this.vel.copy(v);
    const hyd = m === e ? tmp.copy(e.tipVel).sub(v).length() / 5 : m === t ? Math.abs(t.tilt - this.tilt) / dt / .7 : m === d ? Math.abs(d.blade - this.blade) / dt / .8 + Math.abs(d.bladeA - this.bladeA) / dt / .5 : 0;
    this.hyd += (clamp(hyd, 0, 1) - this.hyd) * (1 - Math.exp(-dt * 10)); this.tilt = t.tilt; this.blade = d.blade; this.bladeA = d.bladeA;
    const rumble = (m.work > .001 ? .5 : 0) + (m === d && d.pushed > 0 ? .5 : 0) + m.effort * .12;
    this.rumble += (rumble - this.rumble) * (1 - Math.exp(-dt * 6));
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    sound.update(dt, { key: m.key, effort: m.effort, speed: m.speed, top: m.vtop ?? 3.4, tracked: m === e || m === d, hyd: this.hyd, slip: clamp(m.slip, 0, 1),
      work: m.work > .001 || (m === d && d.pushed > 0) || (t.tilt > .5 && t.bed.volume > .2), reverse: m.speed < -.25 && m.effort > .2 });
  },
  // Legges på kameraet etter at det har funnet plassen sin, så selve kamerabanen ikke forstyrres.
  shake() {
    const a = this.trauma * this.trauma * .32 + this.rumble * .022;
    camera.position.x += a * Math.sin(time * 47); camera.position.y += a * Math.sin(time * 61 + 1); camera.rotation.z += a * .03 * Math.sin(time * 53 + 2);
    const fov = 55 + 6 * clamp(Math.abs(active.speed) / 9, 0, 1);
    if (Math.abs(fov - camera.fov) > .02) { camera.fov += (fov - camera.fov) * .08; camera.updateProjectionMatrix(); }
  },
};

/* ---------- Kamera ---------- */
const tmp = new THREE.Vector3(), camHome = new THREE.Vector3();
function moveCamera(dt, snap) {
  if (down('ArrowLeft')) { cam.yaw += dt * 1.8; cam.touched = 0; } if (down('ArrowRight')) { cam.yaw -= dt * 1.8; cam.touched = 0; }
  if (down('ArrowUp')) cam.pitch = clamp(cam.pitch + dt, .08, 1.35); if (down('ArrowDown')) cam.pitch = clamp(cam.pitch - dt, .08, 1.35);
  cam.touched += dt;
  if (active !== world.excavator && cam.touched > 2 && Math.abs(active.speed) > .6) {
    cam.yaw += Math.atan2(Math.sin(active.yaw - cam.yaw), Math.cos(active.yaw - cam.yaw)) * (1 - Math.exp(-dt * 1.6));
  }
  const k = snap ? 1 : 1 - Math.exp(-dt * 7), c = Math.cos(cam.pitch);
  cam.look.lerp(tmp.set(active.x, active.y + 2.2, active.z), k);
  const x = cam.look.x - Math.sin(cam.yaw) * c * cam.dist, z = cam.look.z - Math.cos(cam.yaw) * c * cam.dist;
  const y = Math.max(cam.look.y + Math.sin(cam.pitch) * cam.dist, terrain.sample(clamp(x, -HALF, HALF), clamp(z, -HALF, HALF)) + 1.2);
  cam.pos.set(x, y, z); camera.position.lerp(cam.pos, snap ? 1 : 1 - Math.exp(-dt * 12)); camera.lookAt(cam.look);
}
function introCamera(time) {
  const a = 2.55 + Math.sin(time * .05) * .22, e = world.excavator;
  camera.position.set(e.x - Math.sin(a) * 17, e.y + 5.2, e.z - Math.cos(a) * 17);
  camera.lookAt(e.x - 3, e.y + 5.4, e.z - 4); cam.look.set(e.x, e.y, e.z);
}

/* ---------- Skjermtekst ---------- */
function drawFleet() {
  $('#fleet').innerHTML = world.machines.map((m, i) => `<button data-i="${i}" aria-pressed="${m === active}"><kbd>${i + 1}</kbd> ${m.name}</button>`).join('');
}
$('#fleet').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { select(+b.dataset.i); canvas.focus(); } });
const HELP = {
  excavator: [['W A S D', 'kjør'], ['Mus', 'sikt'], ['Venstre museknapp', 'grav'], ['Mellomrom', 'tøm skuffa']],
  truck: [['W A S D', 'kjør'], ['Mellomrom', 'tipp'], ['F', 'fyll grus ved lageret']],
  dozer: [['W A S D', 'kjør'], ['Q E', 'skjær ned og opp'], ['Z C', 'vinkle skjæret'], ['G', 'autonivå']],
  roller: [['W A S D', 'kjør og pakk veien']],
};
const COMMON = [['Høyre museknapp', 'drei kamera'], ['Hjul', 'zoom'], ['R', 'rett opp'], ['M', 'lyd']];
function drawKeys() { $('#keys').innerHTML = [...HELP[active.key], ['V', `fart: ${GEARS[active.gear][0].toLowerCase()}`], ...COMMON].map(([k, t]) => `<kbd>${k}</kbd> ${t}`).join(' &nbsp; '); }
const text = (s, v) => { const e = $(s); if (e.textContent !== v) e.textContent = v; };
function drawHud() {
  text('#money', kr(progress.money));
  const m = progress.mission(), bar = $('#mission .bar i');
  if (m) {
    const v = Math.min(m.goal, m.get(world));
    text('#mission h2', m.title); text('#mission p', m.text); bar.style.width = v / m.goal * 100 + '%';
    text('#mission small', (m.unit ? `${m.unit === 'trær' ? v : m3(v)} av ${m.goal.toLocaleString('nb-NO')} ${m.unit}. ` : '') + `Betaler ${kr(m.pay)}`);
  } else { text('#mission h2', 'Blåfjell er i drift'); text('#mission p', 'Alle oppdrag er løst. Bygg videre så lenge du vil.'); bar.style.width = '100%'; text('#mission small', `Levert ${m3(world.stats.ore)} m³ malm`); }
  const bed = world.truck.bed, d = world.dozer, has = active.key === 'excavator' || active.key === 'truck';
  const v = active === world.truck ? bed.volume : active.load.v, ore = active === world.truck ? bed.oreVolume : active.load.ore;
  $('#load .bar').hidden = !has;
  if (has) { $('#load i').style.width = Math.min(100, v / active.cap * 100) + '%'; $('#load b').style.width = Math.min(100, ore / active.cap * 100) + '%'; text('#load span', `${m3(v)} av ${m3(active.cap)} m³, ${m3(ore)} malm`); }
  else if (active === d) text('#load span', (d.grade ? `Autonivå, stigning ${Math.round(d.grade.s * 100)} %` : `Skjær ${Math.round(d.blade * 100)} cm over beltene`) + (Math.abs(d.bladeA) > .02 ? `, vinklet ${Math.round(Math.abs(d.bladeA) * 57.3)}° mot ${d.bladeA > 0 ? 'venstre' : 'høyre'}` : ''));
  else text('#load span', 'Kjør over løs masse til den er hard');
}
function drawShop() {
  $('#shop ul').innerHTML = UPGRADES.map(u => {
    const l = progress.level[u.id], cost = u.cost[l], now = u.unit ? `${u.levels[l]} ${u.unit}` : l ? 'Kjøpt' : 'Ikke kjøpt';
    return `<li><div><b>${u.name}</b><small>${cost && u.unit ? `${now} til ${u.levels[l + 1]} ${u.unit}` : now}</small></div>` +
      (cost ? `<button data-id="${u.id}" ${cost > progress.money ? 'disabled' : ''}>${kr(cost)}</button>` : '<small>Fullt utbygd</small>') + '</li>';
  }).join('');
}
function toggleShop(on = $('#shop').hidden) { $('#shop').hidden = !on; if (on) drawShop(); else canvas.focus(); }
$('#shopBtn').onclick = () => toggleShop(); $('#shopClose').onclick = () => toggleShop(false);
$('#shop ul').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !progress.buy(b.dataset.id)) return;
  applyUpgrades(); drawShop(); sound.chime(); world.say(b.dataset.id === 'roller' ? 'Valsen står klar nede ved mottaket.' : 'Montert og klar.');
});

/* Merker i verden */
const PLACES = {
  pocket: { ...POCKET, name: 'Malmlomme' }, depot: { ...DEPOT, name: 'Mottak' }, ledge: { ...LEDGE, name: 'Platået' },
  vein: { ...VEIN, name: 'Hovedåren' }, plot: { ...PLOT, name: 'Hustomt' }, truck: { name: 'Dumper' },
};
const marks = {};
for (const k in PLACES) { marks[k] = document.createElement('div'); $('#marks').append(marks[k]); }
function drawMarks() {
  const goal = progress.mission()?.mark;
  for (const k in PLACES) {
    const el = marks[k], p = k === 'truck' ? world.truck : PLACES[k], show = k === goal || (k === 'plot' && !progress.plotDone && Math.hypot(active.x - p.x, active.z - p.z) < 45);
    const d = Math.hypot(active.x - p.x, active.z - p.z);
    tmp.set(p.x, terrain.sample(p.x, p.z) + 6, p.z).project(camera);
    el.hidden = !show || tmp.z > 1 || Math.abs(tmp.x) > 1; if (el.hidden) continue;
    const name = k === 'plot' ? `Hustomt ${Math.round(plotNow * 100)} % i nivå, betaler ${kr(PLOT_PAY)} ved 92 %` : `${PLACES[k].name} ${Math.round(d)} m`;
    if (el.textContent !== name) el.textContent = name;
    const half = el.offsetWidth / 2, x = clamp((tmp.x + 1) / 2 * innerWidth, half + 8, innerWidth - half - 8), top = x - half < 420 || x + half > innerWidth - 190 ? 240 : 50;
    el.style.transform = `translate(${x}px,${clamp((1 - tmp.y) / 2 * innerHeight, top, Math.max(top, innerHeight - 230))}px) translate(-50%,-100%)`;
  }
}
/* Kart */
const mapCtx = $('#map').getContext('2d'), MAP = 170, mapImg = mapCtx.createImageData(MAP, MAP);
function drawMap() {
  const d = mapImg.data;
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
    const i = Math.min(N - 2, Math.round(y / MAP * (N - 1))) * N + Math.min(N - 2, Math.round(x / MAP * (N - 1))), h = terrain.heightAt(i), o = (y * MAP + x) * 4;
    const s = clamp(.8 + (h - terrain.heightAt(i + 1)) * .35 - (h - terrain.heightAt(i + N)) * .35 + h * .008, .35, 1.4);
    const c = h < 0 ? [52, 128, 150] : terrain.loose[i] > .05 && terrain.gravel[i] > .4 ? [150, 150, 145] : terrain.grass[i] > .5 ? [74, 128, 48] : [172, 98, 56];
    d[o] = c[0] * s; d[o + 1] = c[1] * s; d[o + 2] = c[2] * s; d[o + 3] = 255;
  }
  mapCtx.putImageData(mapImg, 0, 0);
  const dot = (p, col, r) => { mapCtx.fillStyle = col; mapCtx.beginPath(); mapCtx.arc((p.x + HALF) / HALF / 2 * MAP, (p.z + HALF) / HALF / 2 * MAP, r, 0, 7); mapCtx.fill(); };
  for (const p of [POCKET, VEIN]) dot(p, '#2f7bff', 5); dot(DEPOT, '#fff', 4);
  for (const m of world.machines) dot(m, m === active ? '#ffe04a' : '#2a1408', m === active ? 4 : 3);
}

/* ---------- Lagring ---------- */
function snapshot() {
  return { version: 2, terrain: terrain.save(), nature: nature.save(), stats: { ...world.stats }, machines: world.machines.map(m => m.save()),
    progress: { money: progress.money, step: progress.step, plotDone: progress.plotDone, level: { ...progress.level } } };
}
const store = () => { if (dirtySave) { dirtySave = false; return saveGame(snapshot()); } };
function restore(o) {
  Object.assign(progress, o.progress); Object.assign(world.stats, o.stats); applyUpgrades();
  terrain.load(o.terrain); nature.load(o.nature); land.update((i, h) => nature.cellChanged(i, h)); nature.drawCrystals();
  o.machines.forEach((m, i) => world.machines[i]?.restore(m));
}
addEventListener('pagehide', store); document.addEventListener('visibilitychange', () => { if (document.hidden) store(); });
window.claude?.hot?.snapshot?.(() => { store(); return {}; });

/* ---------- Spill-løkka ---------- */
let plotNow = plotShare(terrain, site.level), slow = 0, saveIn = 15, time = 0;
function step(dt) {
  const inp = readInput();
  for (const m of world.machines) m.step(dt, m === active ? inp : IDLE);
  debris.update(dt); dust.update(dt);
  terrain.relax(); nature.update(dt); land.update((i, h) => nature.cellChanged(i, h));
  saleIdle += dt;
  if (sale > 1 && saleIdle > .4) { world.say(`Solgt for ${kr(sale)}`); sound.chime(); sale = 0; }
  const done = progress.check(world);
  if (done) { world.say(`${done.title}: fullført, +${kr(done.pay)}`); sound.chime(); }
  if (said.left > 0 && (said.left -= dt) <= 0) $('#msg').classList.remove('on');
  feel.update(dt);
  if ((slow += dt) > .7) {
    slow = 0; drawMap(); nature.drawCrystals(); if (!$('#shop').hidden) drawShop();
    plotNow = plotShare(terrain, site.level);
    if (!progress.plotDone && plotNow >= .92) { progress.plotDone = true; progress.money += PLOT_PAY; world.say(`Hustomten er godkjent, +${kr(PLOT_PAY)}`); sound.chime(); }
  }
  dirtySave = true;
  if ((saveIn -= dt) < 0) { saveIn = 15; store(); }
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false); post?.resize(innerWidth, innerHeight, detail); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
let frames = 0, spent = 0, tick = 0;
function adapt(ms) {
  if (ms > 250) return;                             // fanen var skjult
  frames++; spent += ms;
  if (frames < 60) return;
  if (spent / frames > 24 && detail > .75) { detail = Math.max(.75, detail * .8); renderer.setPixelRatio(detail); resize(); }
  frames = spent = 0;
}
let last = 0, playing = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (last) adapt(now - last);
  const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; time += dt;
  if (playing) { step(dt); moveCamera(dt); camHome.copy(camera.position); feel.shake(); drawHud(); drawMarks(); render(); camera.position.copy(camHome); return; } else introCamera(time);
  render();
}
function render() {
  sky.position.copy(camera.position); sky.material.uniforms.time.value = time; trails.time.value = time; land.waterT.value = time; dust.mat.uniforms.uScale.value = renderer.domElement.height * .9;
  const c = playing ? cam.look : tmp.set(world.excavator.x, world.excavator.y, world.excavator.z);
  sun.target.position.set(Math.round(c.x / 2) * 2, Math.round(c.y / 2) * 2, Math.round(c.z / 2) * 2);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 130);
  nature.focus.value = playing ? camera.position.distanceTo(cam.look) : 0; renderer.getDrawingBufferSize(nature.screen.value);
  renderer.shadowMap.needsUpdate = tick++ % 2 === 0;
  if (post) post.render(); else renderer.render(scene, camera);
}

for (let k = 0; k < 60; k++) for (const m of world.machines) m.step(1 / 60, IDLE);
applyUpgrades(); drawFleet(); drawKeys();
const saved = await loadGame();
if (saved) { restore(saved); drawKeys(); }
const play = $('#play'), fresh = $('#fresh');
play.disabled = false; play.textContent = saved ? 'Fortsett' : 'Start motoren';
play.onclick = () => { document.body.classList.remove('intro'); playing = true; sound.start(); moveCamera(0, true); drawMap(); canvas.focus(); };
fresh.hidden = !saved;
fresh.onclick = async () => {
  if (fresh.dataset.sure) { await clearGame(); location.reload(); } else { fresh.dataset.sure = 1; fresh.textContent = 'Slett alt og begynn på nytt?'; }
};
$('#touch').hidden = matchMedia('(any-pointer: fine)').matches;
window.blaafjell = { world, progress, terrain, cam, camera, step, render, keys, mouse, select, moveCamera, scene, debris, nature, detail: () => detail, drawHud, drawMarks, renderer, post, sound, feel };   // for feilsøking i konsollen
requestAnimationFrame(frame);
