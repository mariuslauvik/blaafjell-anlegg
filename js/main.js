import * as THREE from 'three';
import { N, CELL, HALF, DEPOT, GRAVEL, POCKET, VEIN, LEDGE, PLOT, clamp, lerp } from './world.js';
import { Terrain } from './terrain.js';
import { makeTextures } from './textures.js';
import { Dust } from './debris.js';
import { Grains } from './grains.js';
import { Landscape, makeSky } from './landscape.js';
import { Nature } from './nature.js';
import { Excavator, Truck, Dozer, Roller, Loader, Grader, Drill, useSoilMap, GEARS, loadMachineModels } from './machines.js';
import { buildSite, SHED } from './site.js';
import { Progress, XP, UPGRADES, MISSIONS, CHAPTERS, GOALS, TIERS, REROLL, PRICE, SITES, MODELS, RATE, siteShare, saleValue, levelName, nextUnlock, tierCost, jobText, jobUnit, jobDone } from './progress.js';
import { Sound } from './sound.js';
import { saveGame, loadGame, clearGame } from './storage.js';
import { makePost, loadSkyLight, loadGround } from './looks.js';
import { Marks } from './marks.js';
import { Fx } from './fx.js';
import { Builds } from './builds.js';
import { Person } from './person.js';
import { Net } from './net.js';
import { Others } from './others.js';
import { Detail, stats as jordStats, land as jordLand } from './jord.js';

const $ = s => document.querySelector(s);
const kr = n => Math.round(n).toLocaleString('nb-NO') + ' kr';
const m3 = n => n.toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const clock = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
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
let envBase = .8, hemiBase = .35;
loadSkyLight(scene, sunDir).then(ok => { if (ok) { envBase = .85; hemiBase = .15; } });
/* Dag og natt: sola går over himmelen på tolv minutter, og om natta lyser månen og arbeidslyset på maskinen. */
const DAY = 720, cWarm = new THREE.Color(0xff8a4a), cNoon = new THREE.Color(0xffe2b8), cMoon = new THREE.Color(0x9fb6ff), fogDay = new THREE.Color(0xaecbdc), fogNight = new THREE.Color(0x070b12);
const lamp = new THREE.SpotLight(0xfff0d0, 0, 70, .7, .55, 1.2); scene.add(lamp, lamp.target);
let clockT = .22, dayF = 1;   // 0 er soloppgang, 0,7 solnedgang
const ramp = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
const ALWAYS_DAY = true;
function daylight(dt) {
  clockT += dt / DAY;
  if (clockT >= 1) {   // nytt døgn: faste kostnader trekkes, og banken kan ta en maskin hvis kontoen er tom
    clockT -= 1; syncConds();
    for (const uid of progress.newDay()) { const m = world.machines.find(x => x.uid === uid); if (m) removeMachine(m); }
    drawFleet(); dirtySave = true;
  }
  // Inntil videre er det alltid dag: lyset står stille midt på formiddagen. Klokka og døgnregningen går som før.
  const lit = ALWAYS_DAY ? .3 : clockT, day = lit < .7, th = Math.PI * (day ? lit / .7 : (lit - .7) / .3), el = Math.sin(th);
  sunDir.set(-Math.cos(th) * .78, Math.max(.07, el * .8), .5).normalize();
  dayF = day ? ramp(.02, .3, el) : 0;
  sun.intensity = lerp(.3 + .4 * el, 3.4, dayF); sun.color.copy(day ? cWarm : cMoon); if (day) sun.color.lerp(cNoon, ramp(.1, .6, el));
  hemi.intensity = lerp(.12, hemiBase, dayF); scene.environmentIntensity = envBase * lerp(.16, 1, dayF);
  scene.fog.color.lerpColors(fogNight, fogDay, dayF); sky.material.uniforms.day.value = dayF; dust.light.value = lerp(.14, 1, dayF);
  lamp.intensity = (1 - dayF) * 420;
  if (lamp.intensity > 1 && active?.cabin) {
    const c = active.cabin; c.obj.updateWorldMatrix(true, false);
    c.obj.localToWorld(lamp.position.set(c.pos[0], c.pos[1] + .3, c.pos[2] + 1.2)); c.obj.localToWorld(lamp.target.position.set(c.pos[0], -.5, c.pos[2] + 15));
  }
}
const clockText = () => { const h = clockT < .7 ? 6 + 15 * clockT / .7 : (21 + 9 * (clockT - .7) / .3) % 24; return `kl. ${String(Math.floor(h)).padStart(2, '0')}.${String(Math.floor(h % 1 * 6) * 10).padStart(2, '0')}`; };
loadGround(land.material, land.material.photo, renderer.capabilities.getMaxAnisotropy());
const progress = new Progress();
const TIMBER = PRICE.tree, said = { text: '', left: 0 };
let sale = 0, saleIdle = 0, active, dirtySave = false;
const world = {
  t: terrain, scene, nature, machines: [], stats: { dug: 0, ore: 0, earned: 0, sold: 0, blasts: 0 }, progress,
  obstacles: [{ x: SHED.x, z: SHED.z, r: SHED.r }, { x: GRAVEL.x, z: GRAVEL.z + 5, r: 5 }],
  say(text) { if (said.text === text && said.left > 0) return; said.text = text; said.left = 3.2; $('#msg').textContent = text; $('#msg').classList.add('on'); },
  pour: (mix, vol, pos, vel, spread, pv) => debris.emit(mix, vol, pos, vel, spread, pv),
  dust: (x, y, z, size) => dust.puff(x, y, z, size),
  // En klump har truffet bakken: mottaket kjøper den, ellers blir den en del av terrenget.
  land(x, z, v, ore, gravel) {
    // Grus og malm som tippes på en byggetomt, går inn i bygget i stedet for å bli liggende.
    const c = curSite();
    if (c && c.st.stage === 1 && gravel + ore > 0 && Math.abs(x - c.x) < c.half && Math.abs(z - c.z) < c.half) {
      progress.deliver(c.i, gravel, ore); const rest = v - gravel - ore, i = terrain.index(x, z);
      if (rest > 1e-4 && !terrain.locked(i)) terrain.add(i, rest / (CELL * CELL), 0, 0);
      return;
    }
    if (Math.hypot(x - DEPOT.x, z - DEPOT.z) < DEPOT.r) {
      const pay = saleValue({ v, ore, gravel }, progress.oreKr); progress.earn(pay); world.stats.earned += pay; world.stats.ore += ore; world.stats.sold += v; sale += pay; saleIdle = 0;
    } else if (!jordLand(x, z, v, ore, gravel)) { const i = terrain.index(x, z); if (!terrain.locked(i)) terrain.add(i, v / (CELL * CELL), ore / v, gravel / v); }
  },
};
const debris = world.grains = new Grains(world, tex.soil), dust = new Dust(scene), trails = world.marks = new Marks(scene, terrain), fx = world.fx = new Fx(world, scene, dust, debris), builds = new Builds(scene, terrain, world), person = world.person = new Person(world);
// Tomta som er i arbeid, med nivået den skal planeres til. Tomter som krever høyere firmanivå, vises ikke ennå.
const curSite = () => { const i = progress.site; return i >= 0 ? { ...SITES[i], i, st: progress.sites[i], level: builds.level[i] } : null; };
const siteLabel = c => c.st.stage === 0 ? `${c.name}: ${Math.round(siteNow * 100)} % flat. Kjør bulldoseren (3) fram og tilbake over tomta.`
  : c.st.stage === 1 ? `${c.name}: grus ${m3(Math.min(c.st.gravel, c.gravel))} av ${c.gravel} m³${c.ore ? `, malm ${m3(Math.min(c.st.ore, c.ore))} av ${c.ore} m³` : ''}. Tipp på tomta.` : `${c.name} bygges`;
nature.onFell = () => { progress.earn(TIMBER); };
nature.onLand = t => { feel.hit(.5 * Math.min(1, 40 / (10 + Math.hypot(t.x - active.x, t.z - active.z)))); for (let k = 0; k < 6; k++) dust.puff(t.x + Math.sin(t.dir) * k * 1.5 * t.size, t.y + .5, t.z + Math.cos(t.dir) * k * 1.5 * t.size, 2); };

/* ---------- Maskinparken ---------- */
// Maskinene i verden bygges fra maskinparken i progress.fleet, så firmaet kan ha flere av samme slag.
// world.truck, world.excavator og world.dozer gir maskinen av det slaget som spilleren sitter i, eller den nærmeste.
const MAKE = { excavator: Excavator, truck: Truck, dozer: Dozer, roller: Roller, loader: Loader, grader: Grader, drill: Drill };
const START_POS = { excavator: [POCKET.x - 8, POCKET.z + 4, 2], truck: [POCKET.x - 15.5, POCKET.z - .5, -.74], dozer: [POCKET.x - 1, POCKET.z + 15, 2.6] };
const PARK = [[-58, 60], [-64, 54], [-66, 46], [-75, 52], [-58, 44], [-70, 40], [-52, 52], [-80, 60], [-50, 62], [-62, 38], [-74, 44]];   // oppstillingsplassen ved mottaket
const nearest = k => {
  if (active?.key === k) return active;
  const a = active ?? { x: 0, z: 0 }; let best = null, bd = Infinity;
  for (const m of world.machines) if (m.key === k) { const d = (m.x - a.x) ** 2 + (m.z - a.z) ** 2; if (d < bd) { bd = d; best = m; } }
  return best;
};
Object.defineProperties(world, { excavator: { get: () => nearest('excavator') }, truck: { get: () => nearest('truck') }, dozer: { get: () => nearest('dozer') }, trucks: { get: () => world.machines.filter(m => m.key === 'truck') } });
function spawn(u, at) {
  const model = MODELS.find(x => x.id === u.model), spot = at ?? [...(PARK.find(([x, z]) => !world.machines.some(m => Math.hypot(m.x - x, m.z - z) < 6.5)) ?? PARK[0]), 2.4];
  const m = new MAKE[model.kind](world, ...spot, model.size);
  m.uid = u.uid; m.modelId = u.model; m.cond = u.cond ?? 1; world.machines.push(m); return m;
}
function removeMachine(m) {
  if (active === m) { person.place(m.x, m.z, m.yaw); person.root.visible = true; active = person; cam.dist = 7; cam.cab = false; }
  if (m.bed) debris.detachBed(m.bed);
  if (m.scoop) debris.detachScoop(m.scoop);
  debris.bins = debris.bins.filter(x => x !== m);
  if (m.field) { m.field.commitAll(); m.field.dispose(); }
  if (m.guide) scene.remove(m.guide);
  scene.remove(m.root); world.machines.splice(world.machines.indexOf(m), 1);
}
// Gjør maskinene i verden like maskinparken: fjerner dem som er solgt, og setter ut dem som mangler.
function syncFleet() {
  for (const m of [...world.machines]) if (!progress.fleet.some(u => u.uid === m.uid && u.model === m.modelId)) removeMachine(m);
  for (const u of progress.fleet) if (!world.machines.some(m => m.uid === u.uid)) spawn(u, u.start ? START_POS[progress.model(u).kind] : null);
}
// Tilstanden ligger på maskinen. Den kopieres til maskinparken før noe regnes ut fra den.
const syncConds = () => { for (const u of progress.fleet) { const m = world.machines.find(x => x.uid === u.uid); if (m) u.cond = m.cond; } };
await loadMachineModels();   // ferdige modeller som ligger lokalt. Finnes de ikke, bygges maskinene av kode
syncFleet(); applyUpgrades(); active = world.machines[0];

// Oppgraderingene fra verkstedet legges oppå det hver maskin har fra fabrikken, så de virker på alle størrelser.
function applyUpgrades() {
  const pct = id => progress.value(id) / 100;
  for (const m of world.machines) {
    if (m.key === 'excavator' || m.key === 'loader') { m.cap = m.baseCap * pct('bucket'); m.bucket.scale.setScalar(1 + progress.level.bucket * .08); }
    if (m.key === 'excavator') m.hyd = pct('hydraulics');
    if (m.key === 'truck') { m.setCap(10 * m.capK * pct('bed')); m.fmaxAll = 8.08 * m.baseMass * progress.value('engine') / 100; m.vtop = 9.5 * (1 + progress.level.engine * .04); }   // motoren gir først og fremst kraft i bakker
    if (m.key === 'dozer') m.bladeW = m.baseBlade * pct('blade');
    const full = m.fuel >= m.tank - .5; m.tank = progress.value('tank') * (m.key === 'truck' ? 1.4 : 1) * (m.k ?? 1) ** 2; if (full) m.fuel = m.tank;   // større maskin, større tank
  }
}

/* ---------- Styring ---------- */
const keys = new Set(), mouse = { x: 0, y: 0, left: false, right: false, seen: false };
const cam = { yaw: 2.6, pitch: .5, dist: 19, pos: new THREE.Vector3(), look: new THREE.Vector3(), touched: 9, cab: false, cyaw: 0, cpitch: 0 };
let paused = false;
const down = (...k) => k.some(c => keys.has(c));
function select(i) {
  const m = world.machines[i]; if (!m || m === active) return;
  const by = others.taken(m.uid); if (by) return world.say(`${by} sitter i ${m.name}.`);
  if (active === person) { person.root.visible = false; if (cam.dist < 12) cam.dist = 17; }
  active = m; cam.touched = 9; drawFleet(); drawKeys();
}
// Enter: gå ut av maskinen, eller sett deg inn i den nærmeste.
function onFoot() {
  if (active === person) {
    let best = null, near = 5.5; for (const m of world.machines) { const d = Math.hypot(m.x - person.x, m.z - person.z); if (d < near) { near = d; best = m; } }
    return best ? select(world.machines.indexOf(best)) : world.say('Gå bort til en maskin for å sette deg inn.');
  }
  const [x, z] = active.at(2.7, 0); person.place(x, z, active.yaw); person.root.visible = true; active = person;
  cam.dist = 7; cam.cab = false; cam.touched = 9; drawFleet(); drawKeys(); world.say('Til fots. Enter setter deg inn i nærmeste maskin.');
}
addEventListener('keydown', e => {
  if (e.ctrlKey && ['KeyS', 'KeyA', 'KeyD', 'KeyE', 'KeyQ'].includes(e.code)) e.preventDefault();   // Ctrl senker gravearmen, så nettleserens snarveier med kjøretastene stoppes
  // Ctrl er selv en styretast (senker gravearmen), og kjøretastene skal virke mens den holdes. Andre snarveier med Ctrl går til nettleseren.
  if (e.code === 'ControlLeft' || e.code === 'ControlRight') { if (!document.body.classList.contains('intro')) keys.add(e.code); return; }
  if (document.body.classList.contains('intro') || e.metaKey || (e.ctrlKey && !['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].includes(e.code))) return;
  if (e.code === 'Escape') { if (e.repeat) return; if (!$('#shop').hidden || !$('#jobs').hidden || !$('#dealer').hidden) { toggleShop(false); toggleJobs(false); toggleDealer(false); } else togglePause(); return; }
  if (paused) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (net.guest) {   // hos en gjest går handlingene til verten, og kontor, verksted og forhandler er vertens
    if (['KeyT', 'KeyG', 'KeyL', 'KeyF', 'KeyV', 'KeyR', 'KeyK'].includes(e.code)) { const at = active.at ? active.at(0, active === person ? 1.3 : 5.5) : null; net.act(e.code, active.uid, at && { x: at[0], z: at[1] }); return; }
    if (['KeyP', 'KeyB', 'KeyO'].includes(e.code)) { world.say('Det er bare verten som kan handle og ta kontrakter.'); return; }
  }
  if (/^Digit[1-9]$/.test(e.code)) select(+e.code[5] - 1);
  if (e.code === 'KeyP') toggleDealer();
  if (e.code === 'Tab') { const n = world.machines.length, a = world.machines.indexOf(active); for (let k = 1; k < n; k++) if (!others.taken(world.machines[(a + k) % n].uid)) { select((a + k) % n); break; } }
  if (e.code === 'KeyB') toggleShop();
  if (e.code === 'KeyO') toggleJobs();
  if (e.code === 'KeyT') refuel();
  if (e.code === 'KeyH') $('#keys').hidden = !$('#keys').hidden;
  if (e.code === 'KeyK') { const ex = world.excavator, [x, z] = active === ex && ex.tip ? [ex.tip.x, ex.tip.z] : active.at(0, active === person ? 1.3 : 5.5); world.charge(x, z, false); }
  if (e.code === 'KeyX') { cam.cab = !cam.cab; cam.cyaw = cam.cpitch = 0; cam.touched = 9; world.say(cam.cab ? 'Førerhus. X bytter tilbake.' : 'Utvendig kamera.'); }
  if (e.code === 'KeyM') world.say(sound.toggle() ? 'Lyden er av.' : 'Lyden er på.');
  if (e.code === 'KeyG' && active.toggleGrade) { active.toggleGrade(); world.say(active.grade ? 'Autonivå på. Q og E endrer stigningen.' : 'Autonivå av.'); }
  if (e.code === 'Enter') onFoot();
  if (e.code === 'KeyL') { const n = fx.detonate(); world.say(n ? `Fyr i hullet! ${n} ${n > 1 ? 'ladninger' : 'ladning'} går.` : 'Ingen ladninger er lagt ut. K legger dynamitt.'); }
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
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; pad.on = false;
  if (cam.cab) { if (mouse.right || (mouse.left && active !== world.excavator)) { cam.cyaw = clamp(cam.cyaw - e.movementX * .004, -2.4, 2.4); cam.cpitch = clamp(cam.cpitch - e.movementY * .003, -.7, .5); } }
  else if (mouse.right || (mouse.left && active !== world.excavator)) { cam.yaw -= e.movementX * .005; cam.pitch = clamp(cam.pitch + e.movementY * .004, .08, 1.35); cam.touched = 0; }
});
canvas.addEventListener('wheel', e => {
  e.preventDefault(); cam.dist = clamp(cam.dist * Math.exp(e.deltaY * .0012), active === person ? 3.5 : 8, 60);
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { cam.yaw += e.deltaX * .003; cam.touched = 0; }
}, { passive: false });

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), aim = new THREE.Vector3();
function findAim() {
  ndc.set(mouse.x / innerWidth * 2 - 1, 1 - mouse.y / innerHeight * 2); ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction, trucks = world.trucks;
  for (let s = 2, step = .4; s < 90; s += step) {
    const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s;
    if (y < terrain.sample(x, z) || trucks.some(t => y < t.rimY && t.holds(x, z))) return aim.set(x, y, z);
  }
  return aim.set(o.x + d.x * 40, 0, o.z + d.z * 40);
}
const IDLE = { thr: 0, steer: 0, lift: 0, active: false };
// Håndkontroll: venstre spak kjører og styrer, avtrekkerne er gass og revers, høyre spak sikter gravearmen eller dreier kameraet.
const pad = { prev: [], aim: [0, 6.5], on: false, v: new THREE.Vector3() };
function readPad() {
  const p = navigator.getGamepads?.()[0]; if (!p?.connected) return null;
  const dz = v => Math.abs(v ?? 0) < .16 ? 0 : v, b = p.buttons.map(x => x.value), prev = pad.prev; pad.prev = b;
  return { lx: dz(p.axes[0]), ly: dz(p.axes[1]), rx: dz(p.axes[2]), ry: dz(p.axes[3]), b, hit: i => b[i] > .5 && !(prev[i] > .5) };
}
function readInput() {
  const k = { active: true, dig: mouse.left, dump: down('Space'), aim: mouse.seen ? findAim() : null,
    thr: down('KeyW') - down('KeyS'), steer: down('KeyA') - down('KeyD'), lift: clamp(down('KeyE') - down('KeyQ') + (active.key === 'excavator' ? (down('ShiftLeft') || down('ShiftRight')) - (down('ControlLeft') || down('ControlRight')) : 0), -1, 1), angle: down('KeyZ') - down('KeyC') };
  const g = readPad(); if (!g) return k;
  const B = i => g.b[i] ?? 0;
  k.thr = clamp(k.thr + (B(7) || B(6) ? B(7) - B(6) : -g.ly), -1, 1); k.steer = clamp(k.steer - g.lx, -1, 1);
  k.lift = clamp(k.lift + B(5) - B(4), -1, 1); k.angle = clamp(k.angle + B(14) - B(15), -1, 1);
  k.dig ||= B(0) > .5; k.dump ||= B(1) > .5;
  if (g.hit(3)) select((world.machines.indexOf(active) + 1) % world.machines.length);
  if (g.hit(2)) dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
  if (g.hit(8)) dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
  if (g.hit(9)) togglePause(true);
  if (active === world.excavator) {
    if (g.rx || g.ry) { pad.on = true; pad.aim[0] = clamp(pad.aim[0] - g.rx * .1, -9.4, 9.4); pad.aim[1] = clamp(pad.aim[1] - g.ry * .1, -9.4, 9.4); }
    if (pad.on) { const [x, z] = active.at(pad.aim[0], pad.aim[1]); k.aim = pad.v.set(x, 0, z); }
  } else if (cam.cab) { cam.cyaw = clamp(cam.cyaw - g.rx * .04, -2.4, 2.4); cam.cpitch = clamp(cam.cpitch - g.ry * .025, -.7, .5); }
  else if (g.rx || g.ry) { cam.yaw -= g.rx * .04; cam.pitch = clamp(cam.pitch + g.ry * .025, .08, 1.35); cam.touched = 0; }
  return k;
}
// Dynamitt legges der gravearmen peker, eller rett foran maskinen.
// Legger en ladning og trekker prisen. big er en ladning som boreriggen har boret ned.
world.charge = (x, z, big) => {
  const price = progress.value('blast');
  if (progress.money < price) { world.say(`Dynamitt koster ${kr(price)}.`); return false; }
  if (terrain.locked(terrain.index(x, z))) { world.say('Her kan du ikke sprenge.'); return false; }
  progress.money -= price; fx.place(x, z, big); dirtySave = true;
  world.say(big ? `Hullet er boret og ladet, ${fx.charges.length} ute. Trykk L for å sprenge.` : `Dynamitt lagt, ${fx.charges.length} ute. Kom deg unna og trykk L for å sprenge.`); return true;
};
// Diesel: halv pris ved mottaket, ellers kommer tankbilen dit maskinen står.
function refuel() {
  const m = active, need = m.tank - m.fuel, near = Math.hypot(m.x - SHED.x, m.z - SHED.z) < SHED.r + 14, price = progress.value('fuel') * (near ? 1 : 1.7);
  if (need < 1) return world.say('Tanken er full.');
  const l = Math.min(need, Math.floor(progress.money / price));
  if (l < 1) return world.say('Du har ikke råd til diesel.');
  progress.money -= Math.round(l * price); m.fuel += l; dirtySave = true;
  world.say(near ? `Fylte ${Math.round(l)} l diesel for ${kr(l * price)}.` : `Tankbilen kom med ${Math.round(l)} l for ${kr(l * price)}. Ved mottaket koster det halvparten.`);
}
function fillGravel() {
  const t = world.truck, room = t.cap - t.bed.volume - t.gravelQueue, cost = progress.has('crusher') ? 0 : Math.round(room * PRICE.gravelBuy);   // eget knuseverk gir gratis grus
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
    if (this.of === m && m !== person && v.lengthSq() > 1e-4) this.hit((this.vel.distanceTo(v) - 9.81 * dt - .55) / 3.5);
    this.of = m; this.vel.copy(v);
    const hyd = m === e ? tmp.copy(e.tipVel).sub(v).length() / 5 : m === t ? Math.abs(t.tilt - this.tilt) / dt / .7 : m === d ? Math.abs(d.blade - this.blade) / dt / .8 + Math.abs(d.bladeA - this.bladeA) / dt / .5 : 0;
    this.hyd += (clamp(hyd, 0, 1) - this.hyd) * (1 - Math.exp(-dt * 10)); this.tilt = t.tilt; this.blade = d.blade; this.bladeA = d.bladeA;
    const rumble = (m.work > .001 ? .5 : 0) + (m === d && d.pushing ? .5 : 0) + m.effort * .12;
    this.rumble += (rumble - this.rumble) * (1 - Math.exp(-dt * 6));
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    sound.update(dt, { silent: m === person, key: m.key, effort: m.effort, speed: m.speed, top: m.vtop ?? 3.4, tracked: !!m.rollTracks, hyd: this.hyd, slip: clamp(m.slip, 0, 1),
      work: m.work > .001 || (m === d && d.pushing) || (t.tilt > .5 && t.bed.volume > .2), reverse: m.speed < -.25 && m.effort > .2 });
  },
  // Legges på kameraet etter at det har funnet plassen sin, så selve kamerabanen ikke forstyrres.
  shake() {
    const a = settings.shake ? this.trauma * this.trauma * .32 + this.rumble * .022 : 0;
    camera.position.x += a * Math.sin(time * 47); camera.position.y += a * Math.sin(time * 61 + 1); camera.rotation.z += a * .03 * Math.sin(time * 53 + 2);
    const fov = 55 + 6 * clamp(Math.abs(active.speed) / 9, 0, 1);
    if (Math.abs(fov - camera.fov) > .02) { camera.fov += (fov - camera.fov) * .08; camera.updateProjectionMatrix(); }
  },
};

/* ---------- Kamera ---------- */
const tmp = new THREE.Vector3(), camHome = new THREE.Vector3();
const qCab = new THREE.Quaternion(), eCab = new THREE.Euler();
function moveCamera(dt, snap) {
  // Førerhus: kameraet sitter i hytta og følger den, også når gravemaskinen svinger overvogna.
  if (cam.cab && active.cabin) {
    const c = active.cabin; c.obj.updateWorldMatrix(true, false);
    camera.position.copy(c.obj.localToWorld(tmp.set(...c.pos)));
    c.obj.getWorldQuaternion(camera.quaternion).multiply(qCab.setFromEuler(eCab.set(cam.cpitch, Math.PI + cam.cyaw, 0, 'YXZ')));
    cam.look.set(active.x, active.y + 2.2, active.z); return;
  }
  if (down('ArrowLeft')) { cam.yaw += dt * 1.8; cam.touched = 0; } if (down('ArrowRight')) { cam.yaw -= dt * 1.8; cam.touched = 0; }
  if (down('ArrowUp')) cam.pitch = clamp(cam.pitch + dt, .08, 1.35); if (down('ArrowDown')) cam.pitch = clamp(cam.pitch - dt, .08, 1.35);
  cam.touched += dt;
  if (active !== world.excavator && active !== person && cam.touched > 2 && Math.abs(active.speed) > .6) {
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
  // Har firmaet flere like maskiner, får de nummer etter navnet.
  const seen = {}, many = {}; for (const m of world.machines) many[m.name] = (many[m.name] ?? 0) + 1;
  $('#fleet').innerHTML = world.machines.map((m, i) => { const n = seen[m.name] = (seen[m.name] ?? 0) + 1; return `<button data-i="${i}" aria-pressed="${m === active}"><kbd>${i + 1}</kbd> ${m.name}${many[m.name] > 1 ? ' ' + n : ''}</button>`; }).join('');
}
$('#fleet').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { select(+b.dataset.i); canvas.focus(); } });
const HELP = {
  person: [['W A S D', 'gå'], ['Shift', 'løp'], ['Enter', 'sett deg inn'], ['K', 'legg dynamitt'], ['L', 'spreng']],
  excavator: [['W A S D', 'kjør'], ['Mus', 'sving og rekkevidde'], ['Ctrl', 'senk skuffa'], ['Shift', 'løft skuffa'], ['Venstre museknapp', 'hold for å lukke skuffa og grave, slipp for å åpne og tømme']],
  truck: [['W A S D', 'kjør'], ['Mellomrom', 'tipp'], ['F', 'fyll grus ved lageret']],
  dozer: [['W A S D', 'kjør'], ['Q E', 'skjær ned og opp'], ['Z C', 'vinkle skjæret'], ['G', 'autonivå']],
  roller: [['W A S D', 'kjør og pakk veien']],
  grader: [['W A S D', 'kjør'], ['Q E', 'skjær ned og opp'], ['Z C', 'vinkle skjæret'], ['G', 'autonivå']],
  drill: [['W A S D', 'kjør'], ['Mellomrom', 'hold for å bore og lade'], ['L', 'spreng']],
  loader: [['W A S D', 'kjør inn i massen'], ['Q E', 'senk og løft skuffa'], ['Mellomrom', 'tøm']],
};
const COMMON = [['H', 'skjul hjelp'], ['P', 'forhandler'], ['Enter', 'gå ut eller inn'], ['X', 'førerhus'], ['K', 'dynamitt'], ['L', 'spreng'], ['T', 'fyll diesel'], ['O', 'kontor'], ['Høyre museknapp', 'drei kamera'], ['Hjul', 'zoom'], ['R', 'rett opp'], ['M', 'lyd'], ['Esc', 'pause']];
function drawKeys() { $('#keys').innerHTML = [...HELP[active.key], ...(active.ripG ? [['Mellomrom', 'hold riveren nede']] : []), ['V', `fart: ${GEARS[active.gear][0].toLowerCase()}`], ...COMMON].map(([k, t]) => `<kbd>${k}</kbd> ${t}`).join(' &nbsp; '); }
const text = (s, v) => { const e = $(s); if (e.textContent !== v) e.textContent = v; };
function drawHud() {
  text('#money', kr(progress.money));
  const orePrice = progress.oreKr; text('#oreTxt', `${progress.oreName} ${kr(orePrice)} per m³ ${progress.rising ? '▲' : '▼'}`); $('#oreTxt').className = progress.rising ? 'up' : 'down';
  text('#clock', `Dag ${progress.day} · ${clockText()}`); text('#rank b', levelName(progress.rank)); { const nu = nextUnlock(progress.rank); text('#nextTxt', nu ? `Nivå ${nu.level}: ${nu.what[0]}${nu.what.length > 1 ? ' med mer' : ''}` : ''); } $('#rank i').style.width = progress.toNext * 100 + '%';
  const j = progress.job; $('#job').hidden = !j;
  if (j) {
    const v = Math.min(j.n, jobDone(j, world));
    text('#job b', jobText(j)); $('#job i').style.width = v / j.n * 100 + '%'; $('#job').classList.toggle('late', j.left < 30);
    text('#job small', `${j.kind === 'trees' ? Math.round(v) : m3(v)} av ${j.n} ${jobUnit(j)}. ${clock(j.left)} igjen. Betaler ${kr(j.pay)}`);
  }
  const fuel = active.fuel / active.tank;
  // Speedometer: ytre bue er farten mot maskinens toppfart, indre bue er dieselen som er igjen.
  const kmh = Math.abs(active.speed) * 3.6, top = (active.vtop ?? 3.4) * 3.6 * 1.1;
  text('#speed', String(Math.round(kmh))); text('#gearTxt', GEARS[active.gear][0]); text('#fuelTxt', `Diesel ${Math.round(active.fuel)} l`); text('#machineName', active.name + ({ excavator: ' · i skuffa', loader: ' · i skuffa', truck: ' · på planet', dozer: ' · foran skjæret', grader: ' · foran skjæret' }[active.key] ?? ''));
  if (active === person) text('#fuelTxt', '');
  $('#speedArc').style.strokeDasharray = `${270 * clamp(kmh / top, 0, 1)} 360`; $('#fuelArc').style.strokeDasharray = `${270 * clamp(fuel, 0, 1)} 360`; $('#fuelArc').classList.toggle('low', fuel < .15);
  // Lasten akkurat nå i kilo: i skuffa, på planet eller foran skjæret.
  const pay = active.payload, where = { excavator: 'I skuffa', loader: 'I skuffa', truck: 'På planet', dozer: 'Foran skjæret', grader: 'Foran skjæret' }[active.key];
  text('#loadKg', where ? `${(Math.round(pay / 10) * 10).toLocaleString('nb-NO')} kg` : '');
  if (!where) text('#loadKg', active.name === 'Vals' ? 'Pakker' : '');
  // Autonivå på bulldoseren vises som et tydelig merke: grønt når det er på.
  const mode = $('#modeTxt'), doz = active.toggleGrade ? active : null; mode.hidden = !doz;
  if (doz) { mode.classList.toggle('on', !!doz.grade); text('#modeTxt', doz.grade ? (doz.grade.lock ? 'Autonivå på · tomtenivå' : `Autonivå på · ${Math.round(doz.grade.s * 100)} %`) : 'Autonivå av · G'); }
  text('#weightTxt', `Totalvekt ${((active.baseMass + pay) / 1000).toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} t` + (active.cond != null ? ` · tilstand ${Math.round(active.cond * 100)} %` : ''));
  const m = progress.mission(), bar = $('#mission .bar i');
  if (m) {
    const v = Math.min(m.goal, m.get(world));
    text('#chapter', `Kapittel ${m.ch + 1} av ${CHAPTERS.length} · ${CHAPTERS[m.ch]}`); text('#mission h2', m.title); text('#mission p', m.text); bar.style.width = v / m.goal * 100 + '%';
    text('#mission small', (m.unit ? `${m.unit.startsWith('m³') ? m3(v) : Math.round(v).toLocaleString('nb-NO')} av ${m.goal.toLocaleString('nb-NO')} ${m.unit}. ` : '') + `Betaler ${kr(m.pay)}`);
  } else { text('#chapter', 'Historien er fullført'); text('#mission h2', 'Blåfjell er i drift'); text('#mission p', 'Alle oppdrag er løst. Bygg videre så lenge du vil.'); bar.style.width = '100%'; text('#mission small', `Levert ${m3(world.stats.ore)} m³ malm`); }
  const bed = world.truck.bed, d = world.dozer, has = active.key === 'excavator' || active.key === 'truck' || active.key === 'loader';
  const v = active === world.truck ? bed.volume : active.load.v, ore = active === world.truck ? bed.oreVolume : active.load.ore;
  $('#load .bar').hidden = !has;
  if (has) { $('#load i').style.width = Math.min(100, v / active.cap * 100) + '%'; $('#load b').style.width = Math.min(100, ore / active.cap * 100) + '%'; text('#load span', `${m3(v)} av ${m3(active.cap)} m³, ${m3(ore)} malm`); }
  else if (active.toggleGrade) text('#load span', (active.grade ? `Autonivå, stigning ${Math.round(active.grade.s * 100)} %` : `Skjær ${Math.round(active.blade * 100)} cm over bakken`) + (Math.abs(active.bladeA) > .02 ? `, vinklet ${Math.round(Math.abs(active.bladeA) * 57.3)}° mot ${active.bladeA > 0 ? 'venstre' : 'høyre'}` : ''));
  else if (active.key === 'roller') text('#load span', 'Kjør over løs masse til den er hard');
}
function drawShop() {
  // Øverst: service på maskinen du sitter i. Slitasjen kommer av arbeid, og en slitt maskin mister kraft.
  const c = active.cond, fee = c == null ? 0 : progress.serviceCost(active);
  const service = c == null ? '' : `<li><div><b>Service: ${active.name}</b><small>Tilstand ${Math.round(c * 100)} %. ${c < .4 ? 'Maskinen er slitt og har mistet kraft.' : 'Under 40 % mister den kraft.'}</small></div>` + (fee >= 100 ? `<button data-do="service" ${fee > progress.money ? 'disabled' : ''}>${kr(fee)}</button>` : '<small>I god stand</small>') + '</li>';
  $('#shop ul').innerHTML = service + UPGRADES.map(u => {
    const l = progress.level[u.id], cost = progress.price(u.id), now = u.labels ? u.labels[l] : u.unit ? `${u.levels[l]} ${u.unit}` : l ? 'Kjøpt' : 'Ikke kjøpt';
    return `<li><div><b>${u.name}</b><small>${cost && u.labels ? `${now} til ${u.labels[l + 1]}` : cost && u.unit ? `${now} til ${u.levels[l + 1]} ${u.unit}` : now}${u.about ? '. ' + u.about : ''}</small></div>` +
      (!cost ? '<small>Fullt utbygd</small>' : progress.locked(u.id) ? `<small class="lock">${kr(cost)}<br>Krever nivå ${u.need[l]}</small>` : `<button data-id="${u.id}" ${cost > progress.money ? 'disabled' : ''}>${kr(cost)}</button>`) + '</li>';
  }).join('');
}
function toggleShop(on = $('#shop').hidden) { $('#shop').hidden = !on; if (on) drawShop(); else canvas.focus(); }
$('#shopBtn').onclick = () => toggleShop(); $('#shopClose').onclick = () => toggleShop(false);
/* Forhandleren: kjøp, leasing og leie av maskiner, og salg av dem firmaet har */
function drawDealer() {
  syncConds();
  // Er maskinparken full, sier forhandleren det øverst og forteller hva som gir plass.
  const full = progress.fleet.length >= progress.slots; $('#dealerInfo').classList.toggle('warn', full);
  text('#dealerInfo', full
    ? `Maskinparken er full: ${progress.fleet.length} av ${progress.slots} plasser er brukt. Selg eller lever tilbake en maskin nederst for å få plass til en ny.${progress.has('hall') ? '' : ' Maskinhallen gir seks plasser til.'}`
    : `${progress.fleet.length} av ${progress.slots} plasser i maskinparken er brukt.${progress.has('hall') ? '' : ' Maskinhallen gir seks til.'} Leasing og leie trekkes hvert døgn, som varer tolv minutter. Nå går det ${kr(progress.dayCost)} per døgn.`);
  const sale = MODELS.map(m => {
    const btn = (how, label) => { const why = progress.cantAcquire(m.id, how); return `<button data-buy="${m.id}" data-how="${how}" ${why ? `disabled title="${why}"` : ''}>${label}</button>`; };
    // Er alle knappene sperret, står grunnen under dem, så den ikke bare ligger i et verktøytips.
    const whys = ['own', 'lease', ...(m.rent ? ['rent'] : [])].map(how => progress.cantAcquire(m.id, how)), why = whys.every(Boolean) ? whys.at(-1) : null;
    return `<li><div><b>${m.name}</b><small>${m.desc}</small></div><div class="acts">${btn('own', `Kjøp ${kr(m.price)}`)}${btn('lease', `Leas: ${kr(progress.startCost(m, 'lease'))} nå, ${kr(m.price * RATE.lease)} per døgn`)}${m.rent ? btn('rent', `Lei: ${kr(m.price * RATE.rent)} per døgn`) : ''}${why ? `<small class="why">${why}</small>` : ''}</div></li>`;
  }).join('');
  const mine = progress.fleet.map(u => {
    const m = progress.model(u), why = progress.cantRelease(u.uid), how = u.how === 'own' ? 'Eid' : u.how === 'lease' ? `Leaset, ${kr(progress.dayFee(u))} per døgn` : `Leid, ${kr(progress.dayFee(u))} per døgn`;
    return `<li><div><b>${m.name}</b><small>${how}. Tilstand ${Math.round((u.cond ?? 1) * 100)} %.${why ? ' ' + why + '.' : ''}</small></div><button data-sell="${u.uid}" ${why ? 'disabled' : ''}>${u.how === 'own' ? `Selg for ${kr(progress.unitValue(u))}` : 'Lever tilbake'}</button></li>`;
  }).join('');
  if ($('#dealerList').innerHTML !== sale) $('#dealerList').innerHTML = sale;
  if ($('#fleetList').innerHTML !== mine) $('#fleetList').innerHTML = mine;
}
function toggleDealer(on = $('#dealer').hidden) { $('#dealer').hidden = !on; if (on) { toggleShop(false); $('#jobs').hidden = true; drawDealer(); } else canvas.focus(); }
$('#dealerBtn').onclick = () => toggleDealer(); $('#dealerClose').onclick = () => toggleDealer(false);
$('#dealer').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.buy) {
    const u = progress.acquire(b.dataset.buy, b.dataset.how); if (!u) return;
    const m = spawn(u); applyUpgrades(); drawFleet(); drawDealer(); sound.chime(); dirtySave = true;
    world.say(`${m.name} står klar på oppstillingsplassen ved mottaket.`);
  }
  if (b.dataset.sell) {
    const uid = +b.dataset.sell, m = world.machines.find(x => x.uid === uid); syncConds();
    const r = progress.release(uid); if (!r) return;
    if (m) removeMachine(m); drawFleet(); drawKeys(); drawDealer(); dirtySave = true;
    world.say(r.got ? `${progress.model(r.unit).name} er solgt for ${kr(r.got)}.` : `${progress.model(r.unit).name} er levert tilbake.`);
  }
});
/* Kontoret: kontrakter, historien og milepæler */
let tab = 'jobs';
const num = n => Math.round(n).toLocaleString('nb-NO');
function drawJobs() {
  const j = progress.job, s = progress.streak; let html = '', foot = '';
  if (tab === 'jobs') {
    text('#streak', s ? `${s} på rad gir ${s * 10} % ekstra på neste. En tapt frist nullstiller rekka.` : 'Hver kontrakt du rekker på rad gir 10 % ekstra, opptil 50 %. Rask levering gir opptil 30 % til. Store jobber krever depositum.');
    if (j) {
      html = `<li class="now"><div><span class="tier t${j.tier}">${TIERS[j.tier].name}</span><b>${jobText(j)}</b><small>Pågår. ${clock(j.left)} igjen. Betaler ${kr(j.pay)}${j.deposit ? `, depositum ${kr(j.deposit)}` : ''}</small></div></li>`;
      foot = '<button data-do="abandon">Gi opp kontrakten</button>';
    } else {
      html = !progress.offers.length ? '<li><div><b>Ingen kunder ennå</b><small>Kontrakter åpner på nivå 2. Lever malm, så vokser firmaet.</small></div></li>' : progress.offers.map((o, i) => `<li><div><span class="tier t${o.tier}">${TIERS[o.tier].name}</span><b>${jobText(o)}</b><small>Frist ${clock(o.sec)}. Betaler ${kr(o.pay)}${o.deposit ? `. Depositum ${kr(o.deposit)}` : ''}</small></div><button data-i="${i}" ${o.deposit > progress.money ? 'disabled' : ''}>Ta jobben</button></li>`).join('');
      foot = progress.offers.length ? `<button data-do="reroll" ${progress.money < REROLL ? 'disabled' : ''}>Nye tilbud for ${kr(REROLL)}</button>` : '';
    }
  } else if (tab === 'story') {
    text('#streak', `Dag ${progress.day}. ${Math.min(progress.step, MISSIONS.length)} av ${MISSIONS.length} oppdrag løst.`);
    html = CHAPTERS.map((c, ch) => `<li class="head">Kapittel ${ch + 1} · ${c}</li>` + MISSIONS.map((m, i) => m.ch !== ch ? '' :
      `<li class="${i < progress.step ? 'done' : i === progress.step ? 'now' : ''}"><div><b>${i < progress.step ? '✓ ' : ''}${m.title}</b><small>${i <= progress.step ? m.text : 'Låses opp senere.'}</small></div><small>${kr(m.pay)}</small></li>`).join('')).join('');
  } else if (tab === 'bank') {
    syncConds(); const leased = progress.fleet.filter(u => u.how !== 'own').length;
    text('#streak', 'Banken låner ut opptil 40 % av verdien på maskinene firmaet eier. Renter, leasing og leie trekkes hvert døgn, og et døgn varer tolv minutter.');
    html = `<li><div><b>Lån: ${kr(progress.loan)}</b><small>Ramme ${kr(progress.loanCap)}. Renter ${kr(progress.loan * RATE.loan)} per døgn.</small></div></li>`
      + `<li><div><b>Faste kostnader: ${kr(progress.dayCost)} per døgn</b><small>${leased} leasede og leide maskiner, pluss renter.</small></div></li>`
      + `<li><div><b>Maskinene firmaet eier er verdt ${kr(progress.fleetValue)}</b><small>Faller kontoen under ${kr(RATE.bankrupt)}, tar banken den nyeste maskinen du eier.</small></div></li>`;
    const room = progress.loanCap - progress.loan;
    foot = `<button data-loan="25000" ${room < 1000 ? 'disabled' : ''}>Lån 25 000 kr</button><button data-loan="1e9" ${room < 1000 ? 'disabled' : ''}>Lån alt (${kr(Math.max(0, room))})</button>`
      + `<button data-pay="25000" ${progress.loan < 1 || progress.money < 1 ? 'disabled' : ''}>Betal 25 000 kr</button><button data-pay="1e9" ${progress.loan < 1 || progress.money < 1 ? 'disabled' : ''}>Betal alt</button>`;
  } else if (tab === 'sites') {
    text('#streak', `${progress.built} av ${SITES.length} bygg står ferdig. Malmen selges nå som ${progress.oreName.toLowerCase()} for ${kr(progress.oreBase)} per m³, før marked og avtaler.`);
    html = SITES.map((s, i) => {
      const st = progress.sites[i], cur = i === progress.site, why = progress.blocked(i), up = s.add && st.stage === 3 && st.tier < 3 ? tierCost(s, st.tier + 1) : 0;
      const status = st.stage === 3 ? (s.add ? `Ferdig, trinn ${st.tier} av 3` : 'Ferdig') : !cur ? (why ?? 'Klar til å startes')
        : st.stage === 0 ? `Planer tomta med bulldoseren: ${Math.round(siteNow * 100)} % flat`
        : st.stage === 1 ? `Tipp på tomta: grus ${m3(Math.min(st.gravel, s.gravel))} av ${s.gravel} m³${s.ore ? `, malm ${m3(Math.min(st.ore, s.ore))} av ${s.ore} m³` : ''}` : 'Bygges nå';
      const btn = st.stage === 0 && !cur ? `<button data-start="${i}" ${why ? 'disabled' : ''}>${s.cost ? kr(s.cost) : 'Start'}</button>` : up ? `<button data-up="${i}" ${up > progress.money ? 'disabled' : ''}>Trinn ${st.tier + 1}: ${kr(up)}</button>` : '';
      return `<li class="${st.stage === 3 && !up ? 'done' : cur ? 'now' : ''}"><div><b>${st.stage === 3 ? '✓ ' : ''}${s.name}</b><small>${status}. ${s.perk}</small></div>${btn}</li>`;
    }).join('');
  } else {
    text('#streak', 'Milepæler har ingen frist. Hvert trinn betaler ut en premie med en gang.');
    html = GOALS.map(g => {
      const k = progress.goals[g.id] ?? 0, v = g.get(world), goal = g.tiers[k];
      return goal === undefined ? `<li class="done"><div><b>✓ ${g.name}</b><small>Alle trinn nådd.</small></div></li>`
        : `<li><div><b>${g.name}</b><small>${num(v)} av ${num(goal)}${g.unit ? ' ' + g.unit : ''}. Trinn ${k + 1} av ${g.tiers.length}</small><div class="bar"><i style="width:${Math.min(100, v / goal * 100)}%"></i></div></div><small>${kr(g.pay[k])}</small></li>`;
    }).join('');
  }
  if ($('#jobs ul').innerHTML !== html) $('#jobs ul').innerHTML = html;
  if ($('#jobsFoot').innerHTML !== foot) $('#jobsFoot').innerHTML = foot;
}
function toggleJobs(on = $('#jobs').hidden) { $('#jobs').hidden = !on; if (on) drawJobs(); else canvas.focus(); }
$('#jobsBtn').onclick = () => toggleJobs(); $('#jobsClose').onclick = () => toggleJobs(false);
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.tab; for (const x of $('#tabs').children) x.setAttribute('aria-pressed', x === b); drawJobs(); });
$('#jobs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.i && progress.accept(+b.dataset.i, world)) { toggleJobs(false); dirtySave = true; world.say('Kontrakten er din. Klokka går!'); }
  if (b.dataset.do === 'reroll' && progress.reroll()) drawJobs();
  if (b.dataset.loan) { syncConds(); const k = progress.borrow(+b.dataset.loan); if (k) { dirtySave = true; drawJobs(); world.say(`Lånt ${kr(k)}. Renter ${kr(progress.loan * RATE.loan)} per døgn.`); } }
  if (b.dataset.pay) { const k = progress.repay(+b.dataset.pay); if (k) { dirtySave = true; drawJobs(); world.say(`Betalt ned ${kr(k)}. Lånet er nå ${kr(progress.loan)}.`); } }
  if (b.dataset.start != null && progress.start(+b.dataset.start)) { const s = SITES[+b.dataset.start]; dirtySave = true; toggleJobs(false); world.say(`${s.name}: tomta er stukket ut. Planer den med bulldoseren.`); }
  if (b.dataset.up != null && progress.upgradeSite(+b.dataset.up)) { dirtySave = true; drawJobs(); sound.chime(); world.say(`${SITES[+b.dataset.up].name} er bygget ut. Malmen er nå verdt ${kr(progress.oreBase)} per m³.`); }
  if (b.dataset.do === 'abandon') { if (b.dataset.sure) { const dep = progress.job?.deposit; progress.abandon(); drawJobs(); world.say(dep ? `Kontrakten er oppgitt. Depositumet på ${kr(dep)} er tapt.` : 'Kontrakten er oppgitt.'); } else { b.dataset.sure = 1; b.textContent = 'Sikker? Depositumet går tapt'; } }
});
/* Pause og innstillinger */
const settings = { vol: .5, gfx: 'high', shake: true };
try { Object.assign(settings, JSON.parse(localStorage.getItem('blaafjell-innstillinger') || '{}')); } catch {}
let usePost = true, detailCap = 1.5;
function applySettings(save) {
  sound.setVolume(settings.vol); usePost = settings.gfx !== 'low'; detailCap = { high: 1.5, mid: 1, low: .8 }[settings.gfx] ?? 1.5;
  detail = Math.min(devicePixelRatio, detailCap); renderer.setPixelRatio(detail); resize();
  if (save) try { localStorage.setItem('blaafjell-innstillinger', JSON.stringify(settings)); } catch {}
}
function togglePause(on = !paused) {
  if (!playing) return;
  paused = on; $('#pause').hidden = !on; keys.clear(); mouse.left = mouse.right = false;
  if (on) { store(); sound.ctx?.suspend(); $('#resume').focus(); } else { sound.ctx?.resume(); last = 0; canvas.focus(); }
}
$('#resume').onclick = () => togglePause(false);
$('#optVol').value = settings.vol; $('#optGfx').value = settings.gfx; $('#optShake').checked = settings.shake;
$('#optVol').oninput = e => { settings.vol = +e.target.value; applySettings(true); };
$('#optGfx').onchange = e => { settings.gfx = e.target.value; applySettings(true); };
$('#optShake').onchange = e => { settings.shake = e.target.checked; applySettings(true); };
$('#restart').onclick = async e => { if (e.target.dataset.sure) { await clearGame(); location.reload(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Slett alt og begynn på nytt?'; } };
$('#allKeys').innerHTML = [['W A S D', 'kjør'], ['Mus', 'sikt og grav'], ['Mellomrom', 'tøm eller tipp'], ['Q E', 'skjær'], ['Z C', 'vinkle skjær'], ['G', 'autonivå'], ['F', 'grus'], ['V', 'fart'], ['1–4 Tab', 'bytt maskin'], ['B', 'verksted'],
  ...COMMON].map(([k, t]) => `<kbd>${k}</kbd> ${t}`).join(' &nbsp; ') + '<br>Håndkontroll: venstre spak kjører, avtrekkerne er gass og revers, høyre spak sikter eller dreier kameraet. A graver, B tømmer, Y bytter maskin, X bytter fart.';
$('#shop ul').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.do === 'service') {
    const fee = progress.serviceCost(active); if (fee > progress.money) return;
    progress.money -= fee; active.cond = 1; dirtySave = true; drawShop(); sound.chime(); return world.say(`${active.name} er som ny. Service: ${kr(fee)}.`);
  }
  if (!progress.buy(b.dataset.id)) return;
  applyUpgrades(); drawShop(); sound.chime(); world.say('Montert og klar.');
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
    const cs = k === 'plot' ? curSite() : null, el = marks[k], p = k === 'truck' ? world.truck : cs ?? PLACES[k];
    const show = k === 'plot' ? !!cs && cs.st.stage < 3 && (goal === 'plot' || Math.hypot(active.x - p.x, active.z - p.z) < 80) : k === goal;
    const d = Math.hypot(active.x - p.x, active.z - p.z);
    tmp.set(p.x, terrain.sample(p.x, p.z) + 6, p.z).project(camera);
    el.hidden = !show || tmp.z > 1 || Math.abs(tmp.x) > 1; if (el.hidden) continue;
    const name = k === 'plot' && cs ? `${siteLabel(cs)} · ${Math.round(d)} m` : `${PLACES[k].name} ${Math.round(d)} m`;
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
  for (const o of others.list.values()) dot(o.at, o.col, 5);
}

/* ---------- Lagring ---------- */
function snapshot() {
  syncConds();
  return { version: 2, terrain: terrain.save(), detail: world.detail?.save(), nature: nature.save(), stats: { ...world.stats }, machines: world.machines.map(m => m.save()),
    progress: { money: progress.money, step: progress.step, plotDone: progress.plotDone, level: { ...progress.level }, xp: progress.xp, clock: clockT, v2: true, v3: true, v4: true, v5: true, v6: true, fleet: progress.fleet.map(u => ({ ...u })), nextUid: progress.nextUid, loan: progress.loan, project: progress.project, sites: progress.sites.map(s => ({ ...s })), done: progress.done, day: progress.day, t: progress.t, goals: { ...progress.goals }, rank: progress.rank, streak: progress.streak, job: progress.job && { ...progress.job }, offers: progress.offers.map(o => ({ ...o })) } };
}
// En gjest lagrer aldri: verdenen er vertens.
const store = () => { if (dirtySave && !net.guest) { dirtySave = false; return saveGame(snapshot()); } };
function restore(o) {
  const levels = progress.level, goals = progress.goals, fresh = progress.sites; Object.assign(progress, o.progress);
  // Lagringer fra før den nye økonomien hadde fem bygg i en annen rekkefølge.
  const oldOrder = o.progress.v4 ? null : ['house', 'workshop', 'crusher', 'smelter', 'hall'];
  progress.sites = fresh.map((s, i) => ({ ...s, ...o.progress.sites?.[oldOrder ? oldOrder.indexOf(SITES[i].id) : i] }));
  if (progress.plotDone && progress.sites[0].stage < 1) progress.sites[0].stage = 1;
  if (!o.progress.v3 && o.progress.v2 && progress.step >= 11) progress.step++;   // historien fikk et nytt oppdrag på plass tolv
  progress.level = { ...levels, ...o.progress.level }; progress.goals = { ...goals, ...o.progress.goals }; Object.assign(world.stats, o.stats);
  // Eldre lagringer: historien har fått et nytt oppdrag på plass fire, og gamle kontrakter mangler størrelse og kunde.
  if (!o.progress.v2) { if (progress.step >= 3) progress.step++; progress.job = null; progress.offers = []; }
  // Den nye økonomien: firmanivået regnes om til 30-trinnsstigen, gamle kontrakter utgår, og et bygg som var i arbeid, blir prosjektet.
  if (!o.progress.v4) {
    if (o.progress.v3 && progress.step > 14) progress.step = 14;
    progress.rank = 1; progress.earn(0, 0); progress.news.length = 0; progress.job = null; progress.offers = [];
    progress.project = progress.sites.findIndex(s => s.stage === 1 || s.stage === 2);
    world.say('Økonomien er lagt om. Start gjerne på nytt fra pausemenyen for riktig balanse.');
  }
  if (o.progress.clock != null) clockT = o.progress.clock;
  if (o.progress.xp == null) progress.earn(0, (o.stats.earned || 0) / 100);   // eldre lagring: firmanivået regnes ut fra det som er tjent
  // Før forhandleren lå maskinene som kjøp i verkstedet. De blir til maskiner firmaet eier.
  if (!o.progress.v5) {
    // Gravemaskinen og bulldoseren var den gangen 21 t og D6, og dem beholder firmaet.
    const lv = o.progress.level ?? {}; progress.fleet[0].model = 'ex21'; progress.fleet[1].model = ['a25', 'a40', 'a60'][lv.dumper ?? 0] ?? 'a25'; progress.fleet[2].model = 'd6';
    for (const [id, model] of [['roller', 'roller'], ['loader', 'l120'], ['grader', 'grader'], ['drill', 'drill']]) if (lv[id]) progress.fleet.push({ uid: progress.nextUid++, model, how: 'own', cond: 1 });
  }
  // Hjullasteren fra før størrelsene kom, tok 3,5 m³. Den blir en L120, som er den nærmeste som ikke er mindre.
  if (!o.progress.v6) for (const u of progress.fleet) if (u.model === 'l60') u.model = 'l120';
  // Nivåene krever flere poeng enn før. Firmaet beholder nivået sitt og starter på begynnelsen av det.
  if (!o.progress.v6) progress.xp = Math.max(progress.xp, XP[progress.rank]);
  // Maskinene fra lagringen erstatter startmaskinene. Satt spilleren i en som ble byttet ut, settes han i den første igjen i stedet for å stå til fots.
  const seated = active !== person; syncFleet(); applyUpgrades();
  if (seated && active === person) { person.root.visible = false; active = world.machines[0]; cam.dist = 19; cam.touched = 9; }
  // ?nyttkart i adressen, bare på egen maskin: bakken, trærne og byggeplassene blir som nye, og maskinene settes tilbake på plassene sine.
  // Penger, nivå, oppgraderinger og maskinpark beholdes.
  const newMap = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('nyttkart');
  const home = new Map(world.machines.map(m => [m, [m.x, m.z, m.yaw]]));
  if (newMap) { for (const st of progress.sites) Object.assign(st, { stage: 0, gravel: 0, ore: 0, t: 0, tier: 0 }); progress.project = -1; progress.plotDone = false; }
  if (newMap) world.detail?.clear(); else { terrain.load(o.terrain); nature.load(o.nature); world.detail?.load(o.detail); }
  land.update(landChanged); nature.drawCrystals();
  // Hver maskin finner tilstanden sin på nummeret. Eldre lagringer har bare typen, og de aller eldste bare rekkefølgen.
  const taken = new Set();
  o.machines.forEach((s, i) => { const m = world.machines.find(x => s.uid != null && x.uid === s.uid) ?? world.machines.find(x => x.key === s.key && !taken.has(x)) ?? (s.key ? null : world.machines[i]); if (m) { taken.add(m); m.restore(s); } });
  if (newMap) {
    for (const [m, at] of home) if (world.machines.includes(m)) { m.place(...at); if (m.masse) m.fillLoad({ v: 0 }); else if (m.bed) debris.fillBed(m.bed, { v: 0, ore: 0, gravel: 0 }); m.load.v = m.load.ore = m.load.gravel = 0; }
    history.replaceState(null, '', location.pathname); progress.news.push('Kartet er satt tilbake til start. Penger, nivå og maskiner er beholdt.'); dirtySave = true; store();
  }
}
// Massen som ligger foran et skjær, skrives tilbake til terrenget før spillet lagres ved avslutning, så den er med i lagringen.
const flush = () => { for (const m of world.machines) m.field?.commitAll(); dirtySave = true; return store(); };
addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) store(); });
window.claude?.hot?.snapshot?.(() => { store(); return {}; });

/* ---------- Spill-løkka ---------- */
let siteNow = 0, slow = 0, saveIn = 15, time = 0;
// Fint terreng som blir liggende der det er jobbet. Når det grove terrenget endrer seg under det, tegnes det fine på nytt.
world.detail = new Detail(terrain, scene); terrain.fine = (x, z) => world.detail.under(x, z);
function landChanged(i, h) { nature.cellChanged(i, h); world.detail.coarseChanged(i); }
/* ---------- Flerspiller ---------- */
let fleetSig = '';
const others = new Others(world, scene);
const net = new Net({
  me: () => ({ u: active === person ? null : active.uid, p: [active.x, active.y, active.z].map(v => Math.round(v * 100) / 100), yaw: active.yaw, sp: active === person ? person.speed : 0 }),
  terrain, nature, grains: debris, machines: () => world.machines, say: t => world.say(t), status: (t, retry) => netStatus(t, retry),
  // Det gjesten trenger av firmaet: konto, nivå, oppgraderinger og maskinpark.
  meta: () => ({ money: Math.round(progress.money), rank: progress.rank, xp: Math.round(progress.xp), level: { ...progress.level }, fleet: progress.fleet.map(u => ({ ...u })), built: progress.sites.map(s => s.stage) }),
  applyInit(m) {
    terrain.load(m.terrain); nature.load(m.nature); this.applyState(m); land.update(landChanged); nature.drawCrystals();
    document.body.classList.remove('intro'); playing = true; sound.start(); moveCamera(0, true); drawMap(); drawKeys(); canvas.focus();
    // Gjesten begynner i en ledig maskin. Er alle opptatt, begynner den til fots ved siden av verten.
    if (active !== person && others.taken(active.uid)) {
      const free = world.machines.findIndex(q => !others.taken(q.uid));
      if (free >= 0) select(free); else onFoot();
    }
    moveCamera(0, true); world.say('Du er med. De andre spillerne har navneskilt over seg.');
  },
  applyState(m) {
    progress.money = m.money; progress.rank = m.rank; progress.xp = m.xp; Object.assign(progress.level, m.level); m.built.forEach((st, i) => { progress.sites[i].stage = st; });
    const sig = m.fleet.map(u => u.uid + u.model).join();
    if (sig !== fleetSig) {   // verten har kjøpt eller solgt: gjør maskinene like
      fleetSig = sig; progress.fleet = m.fleet; const seated = active !== person; syncFleet(); applyUpgrades();
      if (seated && active === person) { person.root.visible = false; active = world.machines[0]; cam.dist = 19; }
      drawFleet(); drawKeys();
    }
    if (m.pl) others.set(m.pl.filter(p => p.id !== net.id));
    for (const q of m.m ?? []) world.machines.find(x => x.uid === q.u)?.netApply(q);
  },
  // Taster gjesten trykker, som verten utfører på gjestens maskin.
  guestAct(code, uid, at) {
    const m = world.machines.find(x => x.uid === uid);
    if (code === 'KeyL') return fx.detonate();
    if (code === 'KeyK' && at) return world.charge(at.x, at.z, false);
    if (!m) return;
    if (code === 'KeyG') m.toggleGrade?.();
    if (code === 'KeyV') m.gear = (m.gear + 1) % GEARS.length;
    if (code === 'KeyR') m.place(m.x, m.z, m.yaw);
    if (code === 'KeyT' || code === 'KeyF') { const me = active; active = m; try { code === 'KeyT' ? refuel() : fillGravel(); } finally { active = me; } }
  },
});
// Gjesten regner ikke fysikk. Den sender tastene sine, flytter maskinene dit verten sier, og tegner.
function guestStep(dt) {
  const inp = readInput(); net.sendInput(dt, active === person ? null : active.uid, inp);
  for (const m of world.machines) m.netStep(dt);
  others.update(dt, active);
  if (active === person) person.step(dt, inp, cam.yaw, down('ShiftLeft', 'ShiftRight'));
  dust.update(dt); land.update(landChanged);
  if (said.left > 0 && (said.left -= dt) <= 0) $('#msg').classList.remove('on');
  feel.update(dt);
  if ((slow += dt) > .7) { slow = 0; drawMap(); nature.drawCrystals(); }
}
// En skjult fane får ikke tegne, og da ville verdenen stoppet for gjestene. En egen tråd holder takten så lenge vertens fane er skjult.
function keepAlive() {
  const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33)']))); let t0 = 0;
  w.onmessage = () => { const now = performance.now(); if (document.hidden && playing && net.host) { const dt = Math.min(.05, (now - (t0 || now - 33)) / 1000); daylight(dt); step(dt); last = 0; } t0 = now; };
}
function mpInfo(t) { $('#mpInfo').textContent = t; }
// Linja øverst på skjermen sier om dere er koblet sammen. Den synes også på startbildet.
function netStatus(t, retry = false) { $('#net').hidden = !t; $('#net span').textContent = t; $('#net button').hidden = !retry; }
async function mpHost(code = Array.from({ length: 5 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.random() * 31 | 0]).join('')) {
  if (net.mode) return; mpInfo('Kobler til …');
  try { await net.hostGame(code); keepAlive(); netStatus(net.count()); mpInfo(`Du er vert. Koden er ${code.toUpperCase()}. Lenke til den som skal bli med: ${['localhost', '127.0.0.1'].includes(location.hostname) ? 'https://mariuslauvik.github.io/blaafjell-anlegg/' : location.origin + location.pathname}?bli=${code}`); $('#mpHost').disabled = $('#mpJoin').disabled = true; }
  catch (e) { mpInfo('Fikk ikke startet: ' + (e.message ?? e.type ?? e)); }
}
async function mpJoin(code) {
  code = (code ?? '').trim().toLowerCase(); if (net.mode || !code) return; mpInfo('Kobler til …'); netStatus('Kobler til verten …');
  const start = $('#play'), intro = document.body.classList.contains('intro'); if (intro) { start.disabled = true; start.textContent = 'Kobler til …'; }
  try { await net.join(code); netStatus('Koblet til verten'); history.replaceState(null, '', location.pathname + '?bli=' + code); $('#net button').onclick = () => location.reload(); mpInfo('Du er med i spillet til verten. Ingenting lagres hos deg.'); $('#mpHost').disabled = $('#mpJoin').disabled = true; if (paused) togglePause(false); }
  catch (e) {
    const why = e.message ?? e.type ?? e; mpInfo('Fikk ikke koblet til: ' + why); netStatus('Ikke koblet til. ' + why, true); $('#net button').onclick = () => mpJoin(code);
    if (intro) { start.disabled = false; start.textContent = 'Spill alene'; }
  }
}
$('#mpHost').onclick = () => mpHost(); $('#mpJoin').onclick = () => mpJoin($('#mpCode').value);

function step(dt) {
  if (net.guest) return guestStep(dt);
  const inp = readInput();
  for (const m of world.machines) m.step(dt, m === active ? inp : net.inputFor(m) ?? IDLE);
  if (active === person) person.step(dt, inp, cam.yaw, down('ShiftLeft', 'ShiftRight'));
  builds.update(progress);
  fx.update(dt, () => sound.tick(), (c, vol) => {
    const d = Math.hypot(c.x - active.x, c.z - active.z);
    sound.boom(clamp(1.25 - d / 70, .25, 1)); feel.trauma = Math.max(feel.trauma, clamp(1.5 - d / 22, 0, 1)); world.stats.dug += vol; world.stats.blasts++; dirtySave = true;
  });
  debris.update(dt); dust.update(dt);
  terrain.relax(); nature.update(dt); land.update(landChanged);
  saleIdle += dt;
  if (sale > 1 && saleIdle > .4) { world.say(`Solgt for ${kr(sale)}`); sound.chime(); sale = 0; }
  // Byggetomter: bulldoseren trenger ikke treffe riktig høyde selv. Autonivå slår seg på og låser seg til tomtas høyde så snart den kjører inn.
  { const c = curSite(), d = world.dozer;
    if (c && c.st.stage === 0) {
      const far = Math.max(Math.abs(d.x - c.x), Math.abs(d.z - c.z)) - c.half;
      if (far < 2 && !d.grade?.lock) { d.grade = { x: d.x, z: d.z, y: c.level, yaw: d.yaw, s: 0, lock: true }; if (active === d) world.say('Autonivå låst til tomtas høyde. Kjør fram og tilbake over hele tomta.'); }
      else if (far > 14 && d.grade?.lock) { d.grade = null; if (active === d) world.say('Autonivå av.'); }
    } else if (d.grade?.lock) d.grade = null;
  }
  const deal = progress.tick(dt, world);
  if (deal?.done) { world.say(`Kontrakt fullført, +${kr(deal.pay)}` + (progress.streak > 1 ? `. ${progress.streak} på rad!` : '')); sound.chime(); }
  if (deal?.failed) world.say('Fristen gikk ut. Kontrakten er tapt.');
  const tankState = active.fuel <= 0 ? 2 : active.fuel < active.tank * .15 ? 1 : 0;
  if (tankState > (active.tankSaid ?? 0)) world.say(tankState === 2 ? 'Tom tank! Maskinen kryper. Trykk T for diesel.' : 'Lite diesel. Trykk T for å fylle.');
  active.tankSaid = tankState;
  const worn = active.cond != null && active.cond < .4; if (worn && !active.wornSaid) world.say('Maskinen er slitt og mister kraft. Bestill service i verkstedet med B.'); active.wornSaid = worn;
  const done = progress.check(world);
  if (done) { world.say(`${done.title}: fullført, +${kr(done.pay)}`); sound.chime(); }
  for (const n of progress.news.splice(0)) { world.say(n); sound.chime(); }
  if (said.left > 0 && (said.left -= dt) <= 0) $('#msg').classList.remove('on');
  feel.update(dt);
  if ((slow += dt) > .7) {
    slow = 0; drawMap(); nature.drawCrystals(); if (!$('#shop').hidden) drawShop(); if (!$('#jobs').hidden) drawJobs(); if (!$('#dealer').hidden) drawDealer();
    { const c = curSite(); if (c && c.st.stage === 0) { siteNow = siteShare(terrain, c, c.level); if (progress.siteFlat(c.i, siteNow)) sound.chime(); } }
  }
  world.detail.update();
  if (net.host) { others.set(net.players().slice(1)); others.update(dt, active); }
  net.tick(dt);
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
  if (spent / frames > 24 && detail > .6) { detail = Math.max(.75, detail * .8); renderer.setPixelRatio(detail); resize(); }
  frames = spent = 0;
}
let last = 0, playing = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (last) adapt(now - last);
  const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; time += dt;
  if (paused) { if (readPad()?.hit(9)) togglePause(false); if (net.mode && playing) { daylight(dt); step(dt); } render(); return; }   // i flerspiller går verdenen videre bak menyen
  daylight(playing ? dt : 0);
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
  if (post && usePost) post.render(); else renderer.render(scene, camera);
}

for (let k = 0; k < 60; k++) for (const m of world.machines) m.step(1 / 60, IDLE);
applyUpgrades(); applySettings(); drawFleet(); drawKeys();
const saved = await loadGame();
if (saved) { restore(saved); drawFleet(); drawKeys(); }
// Testhjelp, bare på egen maskin: ?penger=20000000 i adressen gir kronene én gang, og ?niva=30 løfter firmaet til det nivået.
// Parametrene fjernes fra adressen med en gang, så en ny innlasting ikke gir mer. Det gir ikke firmapoeng og teller ikke som omsetning.
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  // Spillet på egen maskin er testspillet: det har alltid minst 50 millioner og høyeste firmanivå, så alt utstyr kan kjøpes og prøves.
  // Knappen Nytt kart i pausemenyen setter bakken tilbake til start. Penger, nivå og maskiner beholdes.
  if (progress.money < 5e7 || progress.rank < 30) { progress.money = Math.max(progress.money, 5e7); if (progress.rank < 30) { progress.rank = 30; progress.xp = Math.max(progress.xp, XP[30]); } dirtySave = true; }
  if (new URLSearchParams(location.search).has('nyttkart')) { const u = new URLSearchParams(location.search); u.delete('nyttkart'); history.replaceState(null, '', location.pathname + (u.size ? '?' + u : '')); dirtySave = true; await store(); }      // ellers gir hver ny innlasting et nytt kart
  const nm = $('#newmap'); nm.hidden = false; nm.onclick = async () => { dirtySave = true; await store(); location.href = location.pathname + '?nyttkart'; };
  const q = new URLSearchParams(location.search), cash = Math.floor(+q.get('penger')), lvl = Math.min(30, Math.floor(+q.get('niva')));
  if (cash > 0 || lvl > 0) {
    if (cash > 0) progress.money += cash;
    if (lvl > progress.rank) { progress.rank = lvl; progress.xp = Math.max(progress.xp, XP[lvl]); }
    q.delete('penger'); q.delete('niva'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : ''));
    dirtySave = true; await store();
    progress.news.push('Testhjelp: ' + [cash > 0 ? kr(cash) + ' satt inn' : '', lvl > 0 ? 'firmaet er på nivå ' + progress.rank : ''].filter(Boolean).join(', ') + '.');
  }
}
const play = $('#play'), fresh = $('#fresh');
play.disabled = false; play.textContent = saved ? 'Fortsett' : 'Start motoren';
play.onclick = () => { document.body.classList.remove('intro'); playing = true; world.say('Trykk H for å se tastene.'); sound.start(); moveCamera(0, true); drawMap(); canvas.focus(); };
fresh.hidden = !saved;
fresh.onclick = async () => {
  if (fresh.dataset.sure) { await clearGame(); location.reload(); } else { fresh.dataset.sure = 1; fresh.textContent = 'Slett alt og begynn på nytt?'; }
};
$('#touch').hidden = matchMedia('(any-pointer: fine)').matches;
window.blaafjell = { jordStats, land, net, others, world, progress, terrain, cam, camera, step, render, keys, mouse, select, moveCamera, scene, debris, nature, detail: () => detail, drawHud, drawMarks, renderer, post, sound, feel, syncFleet, snapshot, restore, setClock: v => { clockT = v; } };   // for feilsøking i konsollen
// ?bli=kode i adressen kobler rett til en vert, og ?vert=kode starter som vert med den koden.
{ const q = new URLSearchParams(location.search); if (q.get('bli')) mpJoin(q.get('bli')); else if (q.get('vert')) mpHost(q.get('vert')); }
requestAnimationFrame(frame);
