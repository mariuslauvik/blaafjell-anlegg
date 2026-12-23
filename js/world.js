// Verdens form: rene funksjoner uten tilstand, så samme sted alltid får samme høyde.
export const N = 321;            // punkter per side i det gravbare rutenettet
export const CELL = 0.75;        // meter mellom punktene
export const HALF = (N - 1) * CELL / 2;
export const COARSE = 12;        // rutestørrelse i landskapet utenfor

export const DEPOT = { x: -72, z: 72, r: 6 };
export const GRAVEL = { x: -50, z: 84, r: 7 };
export const POCKET = { x: -14, z: 8, r: 7, d: 4 };     // liten malmlomme nær start
export const VEIN = { x: 62, z: -62, r: 17, d: 7 };     // hovedåren oppe i fjellet
export const LEDGE = { x: 24, z: -28, r: 8 };           // platået over brattkanten
export const PLOT = { x: -58, z: 22, half: 7 };         // hustomten

export function hash(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export const fbm = (x, y) => noise(x, y) * .55 + noise(x * 2.1 + 7, y * 2.1) * .28 + noise(x * 4.3, y * 4.3 + 3) * .17;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// t går fra -1,4 (fjorden i sørvest) til 1,4 (fjelltoppen i nordøst)
function rawHeight(x, z) {
  const t = (x - z) / Math.SQRT2 / 120 + (fbm(x * .018 + 40, z * .018) - .5) * .28;
  const dist = Math.hypot(x, z);
  let h = 4 - 13 * smooth(-1.05, -1.4, t) + 23 * smooth(-.35, 1.1, t);
  h += 6.5 * smooth(.08, .17, t) + 5 * smooth(.52, .62, t);       // to brattkanter
  h += (fbm(x * .035, z * .035 + 9) - .5) * 5 * smooth(-1.1, -.3, t);
  h += (noise(x * .22, z * .22) - .5) * .5;
  const far = smooth(170, 620, dist);                            // fjellene i det fjerne
  h += far * (Math.max(0, fbm(x * .0042 + 3, z * .0042) - .38) * 330);
  return h;
}
function flatten(h, x, z, spot, level, edge) {
  return lerp(level, h, smooth(spot.r, spot.r + edge, Math.hypot(x - spot.x, z - spot.z)));
}
const ledgeY = rawHeight(LEDGE.x, LEDGE.z), veinY = rawHeight(VEIN.x, VEIN.z);
export function landHeight(x, z) {
  let h = rawHeight(x, z);
  h = flatten(h, x, z, { x: -64, z: 74, r: 22 }, 4, 16);
  h = flatten(h, x, z, LEDGE, ledgeY, 8);
  return flatten(h, x, z, { ...VEIN, r: 9 }, veinY, 12);
}
const coarse = (x, z) => {
  const cx = Math.floor(x / COARSE) * COARSE, cz = Math.floor(z / COARSE) * COARSE;
  const fx = (x - cx) / COARSE, fz = (z - cz) / COARSE;
  return lerp(lerp(landHeight(cx, cz), landHeight(cx + COARSE, cz), fx),
    lerp(landHeight(cx, cz + COARSE), landHeight(cx + COARSE, cz + COARSE), fx), fz);
};
// Kantene flettes mot det grove landskapet slik at det ikke blir sprekker.
export function startHeight(x, z) {
  const edge = HALF - Math.max(Math.abs(x), Math.abs(z));
  return edge > 12 ? landHeight(x, z) : lerp(coarse(x, z), landHeight(x, z), smooth(0, 12, edge));
}
const spots = [POCKET, VEIN].map(s => ({ ...s, y: landHeight(s.x, s.z) }));
// Andel azuritt i urørt grunn på et punkt.
export function oreAt(x, y, z) {
  for (const s of spots) {
    const dx = (x - s.x) / s.r, dz = (z - s.z) / s.r, dy = (y - s.y + 1) / s.d;
    const d = dx * dx + dz * dz + dy * dy;
    if (d < 1) return clamp((1 - d) * 1.5, 0, 1) * (.45 + .55 * noise(x * .6 + y, z * .6));
  }
  return 0;
}
