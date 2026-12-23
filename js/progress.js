// Økonomi, oppdrag og oppgraderinger. Ingen grafikk her, så reglene kan testes alene.
import { LEDGE, VEIN, PLOT } from './world.js';

export const PRICE = { ore: 1400, gravel: 60, dirt: 25 };   // kroner per m³
export const saleValue = m => m.ore * PRICE.ore + m.gravel * PRICE.gravel + (m.v - m.ore - m.gravel) * PRICE.dirt;

export const UPGRADES = [
  { id: 'bucket', name: 'Større skuff', levels: [1.8, 2.8, 4.2], unit: 'm³', cost: [6000, 18000] },
  { id: 'bed', name: 'Større lasteplan', levels: [10, 15, 22], unit: 'm³', cost: [8000, 24000] },
  { id: 'engine', name: 'Sterkere dumper', levels: [100, 135, 170], unit: '%', cost: [9000, 22000] },
  { id: 'blade', name: 'Bredere skjær', levels: [4, 5, 6.2], unit: 'm', cost: [7000, 20000] },
  { id: 'roller', name: 'Vals som pakker veien', levels: [0, 1], unit: '', cost: [15000] },
];
export const MISSIONS = [
  { title: 'Finn malmen', text: 'Grav ut 6 m³ ved den blå lomma. Hold inne musa der du vil grave.', goal: 6, unit: 'm³', get: g => g.stats.dug, pay: 1500, mark: 'pocket' },
  { title: 'Last dumperen', text: 'Sving skuffa over lasteplanet og tøm med mellomrom. Få 6 m³ på planet.', goal: 6, unit: 'm³', get: g => g.truck.bed.volume, pay: 1500, mark: 'truck' },
  { title: 'Første leveranse', text: 'Kjør dumperen ned til mottaket, rygg inn på risten og tipp.', goal: 1.5, unit: 'm³ malm', get: g => g.stats.ore, pay: 3000, mark: 'depot' },
  { title: 'Rydd traseen', text: 'Hovedåren ligger oppe i fjellet. Fell 15 trær der veien skal gå.', goal: 15, unit: 'trær', get: g => g.nature.felled, pay: 4000, mark: 'ledge' },
  { title: 'Vei opp brattkanten', text: 'Skjær og fyll en vei, og kjør dumperen opp på platået.', goal: 1, unit: '', get: g => +near(g.truck, LEDGE, 8), pay: 12000, mark: 'ledge' },
  { title: 'Fram til hovedåren', text: 'Fortsett veien og få dumperen helt opp til den blå åren.', goal: 1, unit: '', get: g => +near(g.truck, VEIN, 13), pay: 20000, mark: 'vein' },
  { title: 'Full drift', text: 'Lever til sammen 60 m³ azuritt til mottaket.', goal: 60, unit: 'm³ malm', get: g => g.stats.ore, pay: 60000, mark: 'depot' },
];
export const PLOT_PAY = 15000;
const near = (m, s, r) => Math.hypot(m.x - s.x, m.z - s.z) < r;

export function plotShare(t, level) {
  let ok = 0, all = 0;
  t.each(PLOT.x, PLOT.z, PLOT.half * 1.42, (i, d, x, z) => {
    if (Math.abs(x - PLOT.x) > PLOT.half || Math.abs(z - PLOT.z) > PLOT.half) return;
    all++; if (Math.abs(t.heightAt(i) - level) < .3) ok++;
  });
  return ok / all;
}
export class Progress {
  constructor() { this.money = 2000; this.step = 0; this.plotDone = false; this.level = Object.fromEntries(UPGRADES.map(u => [u.id, 0])); }
  mission() { return MISSIONS[this.step]; }
  check(game) {
    const m = this.mission();
    if (!m || m.get(game) < m.goal) return null;
    this.step++; this.money += m.pay; return m;
  }
  price(id) { return UPGRADES.find(u => u.id === id).cost[this.level[id]]; }
  buy(id) {
    const p = this.price(id);
    if (p === undefined || p > this.money) return false;
    this.money -= p; this.level[id]++; return true;
  }
  value(id) { return UPGRADES.find(u => u.id === id).levels[this.level[id]]; }
}
