import test from 'node:test'; import assert from 'node:assert/strict';
import { Terrain, newMix } from '../js/terrain.js';
import { VEIN, POCKET, LEDGE, DEPOT, PLOT, landHeight } from '../js/world.js';
const t = new Terrain();
test('kartet stiger fra depot til hovedåren', () => {
  const [d, p, l, v] = [DEPOT, POCKET, LEDGE, VEIN].map(s => t.sample(s.x, s.z));
  console.log('høyder depot/lomme/platå/åre', d, p, l, v, 'tomt', landHeight(PLOT.x, PLOT.z));
  assert.ok(d < p && p < l && l < v);
});
test('graving, tømming og ras bevarer massen', () => {
  const before = t.volume(), mix = newMix();
  for (let k = 0; k < 40; k++) { t.each(POCKET.x, POCKET.z, 1.5, i => t.take(i, .1, mix)); t.relax(); }
  assert.ok(mix.v > 5 && mix.ore > 1, JSON.stringify(mix));
  assert.ok(Math.abs(before - t.volume() - mix.v) < before * 1e-6 + .3);
  const v = mix.v; assert.ok(Math.abs(t.drop(-30, 30, 1, mix, 99) - v) < 1e-6);
  let n = 0; while (t.queue.length && n++ < 3000) t.relax();
  assert.equal(t.queue.length, 0, 'raset må falle til ro'); console.log('rolig etter', n);
  assert.ok(Math.abs(before - t.volume()) < .5, String(before - t.volume()));
  assert.ok(Math.max(...[1,2].map(d => (t.sample(-30, 30) - t.sample(-30 + d, 30)) / d)) < 1.2);
});
test('mottaket kan ikke graves', () => { assert.equal(t.take(t.index(DEPOT.x, DEPOT.z), 1, newMix()), 0); });
