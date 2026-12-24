// Jord som ekte korn, regnet på skjermkortet (WebGPU). Ingen regel sier hvor massen skal: hvert korn faller, treffer andre korn, bakken og stålet, med friksjon.
// Metoden er posisjonsbasert: flytt kornet, skyv det ut av alt det overlapper, brems det sidelengs med friksjon, og les farten av hvor det havnet.
// Alt regnes i et vindu på 15 × 15 m som følger maskinen. Plassene er målt fra hjørnet av vinduet. jord.js eier vinduet og bestemmer hva som er korn og hva som er bakke.
export const WIN = 15, GN = 120, SN = 240;           // vinduet i meter, bakkens ruter (12,5 cm) og jordflatas ruter (6,25 cm)
const SLOTS = 6, STRIDE = 256, MAXSUB = 16, H = 1 / 480, ITER = 3, OPS = 16384, HIGH = 6;
const code = C => { const NX = Math.ceil(WIN / C) + 1, NY = Math.ceil(HIGH / C); return { NX, NY, wgsl: /* wgsl */`
struct U { dt: f32, n: u32, mode: f32, top: f32, bp: vec4f, fw: vec4f, rt: vec4f, bv: vec4f, sh: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> pos: array<vec4f>;      // xyz og radius. Radius 0 er en ledig plass.
@group(0) @binding(2) var<storage, read_write> prev: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> vel: array<vec4f>;      // fart, og hvor lenge kornet har ligget i ro
@group(0) @binding(4) var<storage, read_write> cnt: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> slot: array<u32>;
@group(0) @binding(6) var<storage, read_write> del: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> gnd: array<f32>;
@group(0) @binding(8) var<storage, read_write> rot: array<vec4f>;
struct Op { p: vec4f, q: vec4f, i: vec4u };
@group(1) @binding(0) var<storage, read_write> ops: array<Op>;
@group(1) @binding(1) var<storage, read_write> sv: array<atomic<u32>>;
@group(1) @binding(2) var<storage, read_write> st: array<atomic<u32>>;
@group(1) @binding(3) var<storage, read_write> sa: array<f32>;
@group(1) @binding(4) var<storage, read_write> sb: array<f32>;
const NX = ${NX}; const NY = ${NY}; const NZ = ${NX}; const C = ${C}; const S = ${SLOTS}u; const G = ${GN}; const GC = ${WIN / GN}; const SS = ${SN}; const SC = ${WIN / SN}; const MS = .75; const MK = .6;
fn cellOf(p: vec3f) -> vec3i { return clamp(vec3i(floor(p / C)), vec3i(0), vec3i(NX - 1, NY - 1, NZ - 1)); }
fn idx(c: vec3i) -> u32 { return u32((c.y * NZ + c.z) * NX + c.x); }
fn ground(x: f32, z: f32) -> f32 {
  let g = clamp(vec2f(x, z) / GC - .5, vec2f(0), vec2f(f32(G) - 1.01)); let i = vec2i(g); let f = g - vec2f(i); let k = i.y * G + i.x;
  return mix(mix(gnd[k], gnd[k + 1], f.x), mix(gnd[k + G], gnd[k + G + 1], f.x), f.y);
}
fn drag(rel: vec3f, n: vec3f, pen: f32, ms: f32, mk: f32) -> vec3f { let t = rel - n * dot(rel, n); let l = length(t); if (l < 1e-7) { return vec3f(0); } if (l < ms * pen) { return t; } return t * min(1., mk * pen / l); }
fn frozen(i: u32) -> bool { return vel[i].w >= 1000.; }
// Rekkevidden til skjæret. Bare der, og bare mens det beveger seg, vekkes jord som ligger i ro.
fn zone(p: vec3f) -> bool { let q = p - u.bp.xyz; let d = dot(q, u.fw.xyz); return u.mode > .5 && d > -.8 && d < 2.4 && abs(dot(q, u.rt.xyz)) < u.bp.w + 1.; }
@compute @workgroup_size(64) fn shift(@builtin(global_invocation_id) id: vec3u) { let i = id.x; if (i >= u.n) { return; } pos[i] = vec4f(pos[i].xyz + u.sh.xyz, pos[i].w); prev[i] = vec4f(prev[i].xyz + u.sh.xyz, prev[i].w); }
@compute @workgroup_size(64) fn edit(@builtin(global_invocation_id) id: vec3u) { if (f32(id.x) >= u.sh.w) { return; } let o = ops[id.x]; let i = o.i.x; pos[i] = o.p; prev[i] = o.p; rot[i] = o.q; vel[i] = vec4f(0); }
@compute @workgroup_size(64) fn predict(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= u.n || pos[i].w == 0.) { return; } prev[i] = pos[i]; if (frozen(i) && zone(pos[i].xyz)) { vel[i] = vec4f(0); }
  if (!frozen(i)) { var v = vel[i].xyz; v.y -= 9.81 * u.dt; pos[i] = vec4f(pos[i].xyz + v * u.dt, pos[i].w); }
  let c = idx(cellOf(pos[i].xyz)); let k = atomicAdd(&cnt[c], 1u); if (k < S) { slot[c * S + k] = i; }
}
@compute @workgroup_size(64) fn solve(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= u.n || pos[i].w == 0. || frozen(i)) { return; } let p = pos[i].xyz; let r = pos[i].w; let mv = p - prev[i].xyz; let mi = r * r * r * exp(-1.2 * p.y); let c0 = cellOf(p); var sum = vec3f(0); var n = 0.; var old = 0.; var all = 1e-9;
  for (var y = -1; y <= 1; y++) { for (var z = -1; z <= 1; z++) { for (var x = -1; x <= 1; x++) {
    let c = c0 + vec3i(x, y, z); if (any(c < vec3i(0)) || c.x >= NX || c.y >= NY || c.z >= NZ) { continue; }
    let q = idx(c); let m = min(atomicLoad(&cnt[q]), S);
    for (var k = 0u; k < m; k++) {
      let j = slot[q * S + k]; if (j == i) { continue; } let o = pos[j]; let d = p - o.xyz; let rr = r + o.w; let l2 = dot(d, d); if (l2 >= rr * rr || l2 < 1e-10) { continue; }
      let l = sqrt(l2); let nn = d / l; let pen = rr - l; let mj = o.w * o.w * o.w * exp(-1.2 * o.y); let sh = select(mj / (mi + mj), 1., frozen(j));
      sum += (nn * pen - drag(mv - (o.xyz - prev[j].xyz), nn, pen, MS, MK)) * sh; n += 1.;
      // Overlapp som fantes før steget, løses opp uten å bli til fart. Ellers spretter korn som starter oppi hverandre.
      let was = rr - length(prev[i].xyz - prev[j].xyz) - .02 * rr; all += pen; old += clamp(was, 0., pen);
    }
  } } }
  var d = vec3f(0); if (n > 0.) { d = sum / n * min(n, 1.7); let l = length(d); if (l > r * .3) { d *= r * .3 / l; } } del[i] = vec4f(d, select(old / all, 2., n == 0.));       // 2: rører ingen andre korn
}
@compute @workgroup_size(64) fn apply(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= u.n || pos[i].w == 0. || frozen(i)) { return; } var p = pos[i].xyz + del[i].xyz; let r = pos[i].w; var p0 = prev[i].xyz + del[i].xyz * del[i].w;
  // Stålet: buet framside. d er avstand framover fra eggen, y er høyden over den.
  let q = p - u.bp.xyz; let l = dot(q, u.rt.xyz); let y = q.y - l * u.rt.w; let hw = u.bp.w;
  if (abs(l) < hw && y > -.02 && y < u.top) {
    let s = clamp(y / u.top, 0., 1.); let R = u.fw.w; let f = -R * 4. * s * (1. - s); let df = -R * 4. * (1. - 2. * s) / u.top; let d = dot(q, u.fw.xyz);
    let k = 1. / sqrt(1. + df * df); let nn = (u.fw.xyz - vec3f(0, df, 0)) * k; let sd = (d - f) * k;
    let bm = (u.bv.xyz + cross(vec3f(0, u.bv.w, 0), vec3f(q.x, 0, q.z))) * u.dt;
    let most = length(bm) * .5 + .001;       // havner et korn inni stålet, skyves det rolig ut, ikke i ett hopp
    if (sd < r && sd > -.16) { let pen = min(r - sd, most); p += nn * pen; p0 += nn * max(0., dot(p - p0, nn) - max(0., dot(bm, nn))); p -= drag(p - p0 - bm, nn, pen, .35, .3); del[i].w = min(del[i].w, 1.); }      // stålet kaster aldri et korn fortere enn det selv går
    else if (sd <= -.16 && sd > -.32 - r) { let pen = min(sd + .32 + r, most); p -= nn * pen; p0 -= nn * max(0., dot(p0 - p, nn) - max(0., -dot(bm, nn))); }
  }
  // Bakken. Heves den under et korn, løftes kornet med uten å få fart.
  let g = ground(p.x, p.z);
  if (p.y - r < g) {
    let e = GC; let nn = normalize(vec3f(ground(p.x - e, p.z) - ground(p.x + e, p.z), 2. * e, ground(p.x, p.z - e) - ground(p.x, p.z + e))); let pen = min((g + r - p.y) * nn.y, r);
    p += nn * pen; p0 += nn * max(0., dot(p - p0, nn)); p -= drag(p - p0, nn, pen, .8, .65); del[i].w = 1.;
  }
  let hi = vec3f(f32(NX), f32(NY), f32(NZ)) * C - .1; prev[i] = vec4f(p0, r); pos[i] = vec4f(clamp(p, vec3f(.1), hi), r);
}
fn qmul(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
@compute @workgroup_size(64) fn finish(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= u.n || pos[i].w == 0. || frozen(i)) { return; } let p = pos[i]; var m = p.xyz - prev[i].xyz; let sp = length(m) / u.dt;
  let lies = del[i].w < 1.5; let near = zone(p.xyz);
  // Ligger i ro: ingen kryping. Utenfor rekkevidden til skjæret fryser kornet etter et kvart sekund i ro, eller etter ett sekund der det bare dirrer.
  let t = select(0., vel[i].w + u.dt, lies && sp < .5); let calm = sp < select(.06, .02, near);
  if (lies && !near && ((calm && t > .25) || t > 1.)) { pos[i] = prev[i]; vel[i] = vec4f(0, 0, 0, 1000.); return; }
  if (lies && calm) { pos[i] = prev[i]; vel[i] = vec4f(0, 0, 0, t); return; }
  var v = m / u.dt; if (sp > 9.) { v *= 9. / sp; } if (lies && !near && sp < .6) { v *= .985; } vel[i] = vec4f(v * .9985, t);
  // Kornet ruller etter hvor fort det går i forhold til naboene, ikke når hele haugen flyttes samlet.
  let q = idx(cellOf(p.xyz - vec3f(0, p.w, 0))); let c = min(atomicLoad(&cnt[q]), S); var a = vec3f(0); var n = 0.; for (var k = 0u; k < c; k++) { let j = slot[q * S + k]; if (j != i) { a += pos[j].xyz - prev[j].xyz; n += 1.; } } if (n > 0.) { m -= a / n; }
  let w = cross(vec3f(0, 1, 0), m) / p.w * .5; rot[i] = normalize(qmul(vec4f(w * .5, 1.), rot[i]));
}
// Én gang per bilde: et frosset korn våkner hvis noe i fart treffer det, eller hvis det ikke lenger hviler på noe.
@compute @workgroup_size(64) fn wake(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= u.n || pos[i].w == 0. || !frozen(i)) { return; } let p = pos[i].xyz; let r = pos[i].w; var held = p.y - r < ground(p.x, p.z) + .02; let c0 = cellOf(p);
  for (var y = -1; y <= 1; y++) { for (var z = -1; z <= 1; z++) { for (var x = -1; x <= 1; x++) {
    let c = c0 + vec3i(x, y, z); if (any(c < vec3i(0)) || c.x >= NX || c.y >= NY || c.z >= NZ) { continue; } let q = idx(c); let m = min(atomicLoad(&cnt[q]), S);
    for (var k = 0u; k < m; k++) { let j = slot[q * S + k]; if (j == i) { continue; } let o = pos[j]; let l = length(p - o.xyz) - r - o.w; if (l > .015) { continue; } if (o.y < p.y) { held = true; } if (!frozen(j) && l < .004 && dot(vel[j].xyz, vel[j].xyz) > .16) { vel[i] = vec4f(0); return; } }
  } } }
  if (!held) { vel[i] = vec4f(0); }
}
// Jordflata: volumet av kornene over hver rute, jevnet litt ut. Løse korn i lufta løfter den nesten ikke.
@compute @workgroup_size(64) fn splat(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= u.n || pos[i].w == 0.) { return; } let p = pos[i].xyz; let r = pos[i].w; let g = p.xz / SC - .5; let c = vec2i(round(g)); if (any(c < vec2i(2)) || any(c >= vec2i(SS - 2))) { return; }
  let q = p - u.bp.xyz; let front = dot(q, u.fw.xyz); let side = abs(dot(q, u.rt.xyz)) < u.bp.w && front > -.3 && front < .4 && q.y > -.05; var w: array<f32, 25>; var W = 0.;
  for (var b = -2; b <= 2; b++) { for (var a = -2; a <= 2; a++) { let e = vec2f(c + vec2i(a, b)) - g; var x = max(0., 1. - dot(e, e) / 6.5); x *= x; if (side && front + dot(e * SC, u.fw.xz) < -u.fw.w * .9) { x = 0.; } w[(b + 2) * 5 + a + 2] = x; W += x; } }
  if (W < .8) { return; } let v = 8.4 * r * r * r / (SC * SC) / W;
  for (var b = -2; b <= 2; b++) { for (var a = -2; a <= 2; a++) { let x = w[(b + 2) * 5 + a + 2]; if (x <= 0.) { continue; } let k = (c.y + b) * SS + c.x + a; atomicAdd(&sv[k], u32(v * x * 1e6)); } }
}
@compute @workgroup_size(64) fn wrap(@builtin(global_invocation_id) id: vec3u) {
  let k = i32(id.x); if (k >= SS * SS) { return; } let l = f32(atomicLoad(&sv[k])) * 1e-6; 
  sa[k] = l;
}
fn at(k: i32, x: i32, y: i32) -> i32 { return clamp(k / SS + y, 0, SS - 1) * SS + clamp(k % SS + x, 0, SS - 1); }
@compute @workgroup_size(64) fn blur1(@builtin(global_invocation_id) id: vec3u) { let k = i32(id.x); if (k >= SS * SS) { return; } sb[k] = sa[k] * .4 + (sa[at(k, -1, 0)] + sa[at(k, 1, 0)] + sa[at(k, 0, -1)] + sa[at(k, 0, 1)]) * .1 + (sa[at(k, -1, -1)] + sa[at(k, 1, -1)] + sa[at(k, -1, 1)] + sa[at(k, 1, 1)]) * .05; }
@compute @workgroup_size(64) fn blur2(@builtin(global_invocation_id) id: vec3u) { let k = i32(id.x); if (k >= SS * SS) { return; } sa[k] = sb[k] * .5 + (sb[at(k, -1, 0)] + sb[at(k, 1, 0)] + sb[at(k, 0, -1)] + sb[at(k, 0, 1)]) * .125; }` }; };

let DEV;
export async function device() {
  if (DEV !== undefined) return DEV;
  try { const ad = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); if (!ad || ad.limits.maxStorageBuffersPerShaderStage < 8) return DEV = null; DEV = await ad.requestDevice({ requiredLimits: { maxStorageBuffersPerShaderStage: 8 } }); } catch { DEV = null; }
  return DEV;
}
export class Korn {
  // size er hvor store kornene er i forhold til dem på en vanlig bulldoser. De største maskinene får litt grovere korn, ellers blir det for mange.
  constructor(dev, size = 1, max = 45000) {
    const C = .112 * size, src = code(C), ST = GPUBufferUsage, b = n => dev.createBuffer({ size: n, usage: ST.STORAGE | ST.COPY_DST | ST.COPY_SRC }), cells = src.NX * src.NX * src.NY;
    Object.assign(this, { dev, size, max, n: 0, err: null, frame: 0, late: 0, ops: [], sh: null }); dev.onuncapturederror = e => { this.err ??= e.error.message; console.error('Korn:', e.error.message); };
    this.ub = dev.createBuffer({ size: STRIDE * MAXSUB, usage: ST.UNIFORM | ST.COPY_DST });
    for (const k of ['pos', 'prev', 'vel', 'del', 'rot']) this[k] = b(max * 16); this.cnt = b(cells * 4); this.slot = b(cells * SLOTS * 4); this.gb = b(GN * GN * 4); this.ob = b(OPS * 48); for (const k of ['sv', 'st', 'sa', 'sb']) this[k] = b(SN * SN * 4);
    const mod = dev.createShaderModule({ code: src.wgsl }), V = GPUShaderStage.COMPUTE, lay = (n, dyn) => dev.createBindGroupLayout({ entries: Array.from({ length: n }, (_, i) => ({ binding: i, visibility: V, buffer: dyn && !i ? { type: 'uniform', hasDynamicOffset: true, minBindingSize: 96 } : { type: 'storage' } })) });
    // Ingen beregning bruker mer enn ti lagre samtidig, så hver gruppe får bare det den trenger.
    const mk = (names, list) => { const l0 = dev.createBindGroupLayout({ entries: list.filter(x => x[0] === 0).map(x => ({ binding: x[1], visibility: V, buffer: x[1] ? { type: 'storage' } : { type: 'uniform', hasDynamicOffset: true, minBindingSize: 96 } })) }), l1 = dev.createBindGroupLayout({ entries: list.filter(x => x[0] === 1).map(x => ({ binding: x[1], visibility: V, buffer: { type: 'storage' } })) }), pl = dev.createPipelineLayout({ bindGroupLayouts: [l0, l1] });
      const bg = (l, g) => dev.createBindGroup({ layout: l, entries: list.filter(x => x[0] === g).map(x => ({ binding: x[1], resource: x[2] === 'ub' ? { buffer: this.ub, size: 96 } : { buffer: this[x[2]] } })) }); const g0 = bg(l0, 0), g1 = bg(l1, 1);
      for (const e of names) this['p_' + e] = { pipe: dev.createComputePipeline({ layout: pl, compute: { module: mod, entryPoint: e } }), g0, g1 }; };
    mk(['shift', 'predict', 'solve', 'apply', 'finish', 'wake'], [[0, 0, 'ub'], [0, 1, 'pos'], [0, 2, 'prev'], [0, 3, 'vel'], [0, 4, 'cnt'], [0, 5, 'slot'], [0, 6, 'del'], [0, 7, 'gb'], [0, 8, 'rot']]);
    mk(['edit'], [[0, 0, 'ub'], [0, 1, 'pos'], [0, 2, 'prev'], [0, 3, 'vel'], [0, 8, 'rot'], [1, 0, 'ob']]);
    mk(['splat', 'wrap', 'blur1', 'blur2'], [[0, 0, 'ub'], [0, 1, 'pos'], [0, 7, 'gb'], [1, 1, 'sv'], [1, 3, 'sa'], [1, 4, 'sb']]);
    this.rb = max * 48 + SN * SN * 4; this.stage = Array.from({ length: 5 }, () => ({ buf: dev.createBuffer({ size: this.rb, usage: ST.MAP_READ | ST.COPY_DST }), busy: false }));
  }
  op(i, x, y, z, r, q) { this.ops.push(i, x, y, z, r, q); }
  get room() { return OPS - this.ops.length / 6; }
  // Ett bilde. a og b er skjæret ved starten og slutten: x, y, z (eggen, målt i vinduet), fx, fz, hw, top, R, roll. ground er bakken i vinduet.
  // done(les) kalles når resultatet er hentet tilbake, noen få bilder senere.
  // Tidssteget er alltid like langt, uansett bildefrekvens. Ellers føles tyngdekraften ulikt fra bilde til bilde, og jorda blir urolig.
  step(dt, a, b, ground, tag, done) {
    const { dev } = this, q = dev.queue, T = (this.rem ?? 0) + dt, sub = Math.min(MAXSUB, Math.max(1, Math.floor(T / H))), h = H, U = new ArrayBuffer(STRIDE * MAXSUB), yaw = Math.atan2(a.fz * b.fx - a.fx * b.fz, a.fx * b.fx + a.fz * b.fz) / (sub * H), no = this.ops.length / 6;
    this.rem = Math.min(H, Math.max(0, T - sub * H)); dt = sub * H; q.writeBuffer(this.gb, 0, ground);
    if (no) { const f = new Float32Array(no * 12), u = new Uint32Array(f.buffer); for (let i = 0; i < no; i++) { const o = i * 6, d = i * 12, O = this.ops; u[d + 8] = O[o]; f[d] = O[o + 1]; f[d + 1] = O[o + 2]; f[d + 2] = O[o + 3]; f[d + 3] = O[o + 4]; if (O[o + 5]) f.set(O[o + 5], d + 4); else f[d + 7] = 1; } q.writeBuffer(this.ob, 0, f); this.ops.length = 0; }
    for (let s = 0; s < sub; s++) {
      const t = (s + 1) / sub, f = new Float32Array(U, s * STRIDE, 24), n = new Uint32Array(U, s * STRIDE, 2), m = k => a[k] + (b[k] - a[k]) * t; let fx = m('fx'), fz = m('fz'); const l = Math.hypot(fx, fz); fx /= l; fz /= l;
      f[0] = h; n[1] = this.n; f[2] = b.moving ? 1 : 0; f[3] = b.top; f.set([m('x'), m('y'), m('z'), b.hw, fx, 0, fz, b.R, fz, 0, -fx, m('roll'), (b.x - a.x) / dt, (b.y - a.y) / dt, (b.z - a.z) / dt, yaw, ...(this.sh ?? [0, 0, 0]), no], 4);
    }
    q.writeBuffer(this.ub, 0, U);
    const e = dev.createCommandEncoder(), w = Math.ceil(this.n / 64), run = (p, k, s, c) => { const x = this['p_' + k]; p.setPipeline(x.pipe); p.setBindGroup(0, x.g0, [s * STRIDE]); p.setBindGroup(1, x.g1); p.dispatchWorkgroups(c); };
    if (this.wipe) { e.clearBuffer(this.pos); this.wipe = false; }    // nytt oppdrag: ingen korn henger igjen fra forrige
    if (this.sh || no) { const p = e.beginComputePass(); if (this.sh && w) run(p, 'shift', 0, w); if (no) run(p, 'edit', 0, Math.ceil(no / 64)); p.end(); this.sh = null; }
    if (w) for (let s = 0; s < sub; s++) { e.clearBuffer(this.cnt); const p = e.beginComputePass(); run(p, 'predict', s, w); for (let i = 0; i < ITER; i++) { run(p, 'solve', s, w); run(p, 'apply', s, w); } run(p, 'finish', s, w); if (s === sub - 1) run(p, 'wake', s, w); p.end(); }
    const st = this.stage.find(x => !x.busy), n = this.n, F = ++this.frame;
    if (st) {
      e.clearBuffer(this.sv); const p = e.beginComputePass(), c = Math.ceil(SN * SN / 64); if (w) run(p, 'splat', sub - 1, w); run(p, 'wrap', 0, c); for (let i = 0; i < 2; i++) { run(p, 'blur1', 0, c); run(p, 'blur2', 0, c); } p.end();
      if (n) { e.copyBufferToBuffer(this.pos, 0, st.buf, 0, n * 16); e.copyBufferToBuffer(this.rot, 0, st.buf, this.max * 16, n * 16); e.copyBufferToBuffer(this.vel, 0, st.buf, this.max * 32, n * 16); } e.copyBufferToBuffer(this.sa, 0, st.buf, this.max * 48, SN * SN * 4);
    }
    q.submit([e.finish()]); this.late++; q.onSubmittedWorkDone().then(() => { this.late--; }, () => { this.late = 0; });
    if (st) { st.busy = true; st.buf.mapAsync(GPUMapMode.READ).then(() => { const m = this.max; done({ tag, frame: F, n, pos: new Float32Array(st.buf.getMappedRange(0, Math.max(16, n * 16))), rot: new Float32Array(st.buf.getMappedRange(m * 16, Math.max(16, n * 16))), vel: new Float32Array(st.buf.getMappedRange(m * 32, Math.max(16, n * 16))), surf: new Float32Array(st.buf.getMappedRange(m * 48, SN * SN * 4)) }); st.buf.unmap(); st.busy = false; }, () => {}); }
  }
}
