// Lager teksturer for jord, gress, fjell og grus med støy, så spillet ikke trenger bildefiler.
import * as THREE from 'three';

const S = 512;
function h3(x, y, s) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Støy som gjentar seg sømløst etter px og py ruter.
function tile(x, y, px, py, s) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((iy % py) + py) % py, y1 = (y0 + 1) % py;
  const a = h3(x0, y0, s), b = h3(x1, y0, s), c = h3(x0, y1, s), d = h3(x1, y1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (u, v, p, s) => tile(u * p, v * p, p, p, s) * .5 + tile(u * p * 2, v * p * 2, p * 2, p * 2, s + 1) * .27
  + tile(u * p * 4, v * p * 4, p * 4, p * 4, s + 2) * .15 + tile(u * p * 8, v * p * 8, p * 8, p * 8, s + 3) * .08;
// Runde steiner: lyse i midten, mørke i sprekkene mellom.
function stones(u, v, p, s) {
  const x = u * p, y = v * p, ix = Math.floor(x), iy = Math.floor(y); let best = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ((ix + i) % p + p) % p, cy = ((iy + j) % p + p) % p;
    const dx = ix + i + h3(cx, cy, s) - x, dy = iy + j + h3(cx, cy, s + 7) - y, d = dx * dx + dy * dy;
    if (d < best) { best = d; id = h3(cx, cy, s + 13); }
  }
  return Math.max(0, 1 - Math.sqrt(best) * 1.25) * (.55 + .45 * id);
}
function data(bytes, srgb, aniso) {
  const t = new THREE.DataTexture(bytes, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}
export function makeTextures(aniso) {
  const lum = new Uint8Array(S * S * 4), nrm = new Uint8Array(S * S * 4), hs = new Float32Array(S * S), hg = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const soil = Math.min(1, fbm(u, v, 5, 1) * .62 + tile(u * 96, v * 96, 96, 96, 9) * .3 + (stones(u, v, 22, 20) > .55 ? .32 : 0));
    const grass = tile(u * 36, v * 150, 36, 150, 30) * .45 + fbm(u, v, 7, 40) * .55;
    const rock = (1 - Math.abs(2 * fbm(u, v, 4, 50) - 1)) * .7 + tile(u * 64, v * 64, 64, 64, 60) * .3;
    const gravel = Math.max(stones(u, v, 26, 70), stones(u, v, 58, 80) * .8);
    lum.set([soil * 255, grass * 255, rock * 255, gravel * 255], i * 4); hs[i] = soil; hg[i] = gravel;
  }
  const at = (a, x, y) => a[((y + S) % S) * S + (x + S) % S];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = h => [(at(h, x - 1, y) - at(h, x + 1, y)) * 2.2, (at(h, x, y - 1) - at(h, x, y + 1)) * 2.2].map(d => Math.max(0, Math.min(255, d * 127 + 128)));
    nrm.set([...n(hs), ...n(hg)], (y * S + x) * 4);
  }
  // Gråtoner av én kanal, til bruk som vanlig fargekart på stein og løsmasse.
  const grey = (ch, lo, hi) => {
    const b = new Uint8Array(S * S * 4);
    for (let i = 0; i < S * S; i++) { const g = (lo + (hi - lo) * lum[i * 4 + ch] / 255) * 255; b.set([g, g, g, 255], i * 4); }
    return data(b, true, aniso);
  };
  return { lum: data(lum, false, aniso), nrm: data(nrm, false, aniso), soil: grey(0, .45, 1), rock: grey(2, .35, 1) };
}
