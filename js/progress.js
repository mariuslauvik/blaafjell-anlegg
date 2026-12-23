// Økonomi, oppdrag og oppgraderinger. Ingen grafikk her, så reglene kan testes alene.
import { LEDGE, VEIN, PLOT } from './world.js';

export const PRICE = { ore: 1400, gravel: 60, dirt: 25 };   // kroner per m³
export const saleValue = m => m.ore * PRICE.ore + m.gravel * PRICE.gravel + (m.v - m.ore - m.gravel) * PRICE.dirt;

// rank er firmanivået som kreves for hvert kjøp, så det alltid er noe nytt å jobbe seg opp til.
export const UPGRADES = [
  { id: 'bucket', name: 'Større skuff', levels: [1.8, 2.8, 4.2], unit: 'm³', cost: [6000, 18000], rank: [0, 2] },
  { id: 'bed', name: 'Større lasteplan', levels: [10, 15, 22], unit: 'm³', cost: [8000, 24000], rank: [0, 2] },
  { id: 'tank', name: 'Større dieseltank', levels: [100, 160, 240], unit: 'l', cost: [4000, 12000], rank: [0, 2] },
  { id: 'hydraulics', name: 'Raskere hydraulikk', levels: [100, 130, 165], unit: '%', cost: [8000, 26000], rank: [1, 3] },
  { id: 'engine', name: 'Sterkere dumper', levels: [100, 135, 170], unit: '%', cost: [9000, 22000], rank: [1, 3] },
  { id: 'blade', name: 'Bredere skjær', levels: [4, 5, 6.2], unit: 'm', cost: [7000, 20000], rank: [1, 3] },
  { id: 'roller', name: 'Vals som pakker veien', levels: [0, 1], unit: '', cost: [15000], rank: [1] },
  { id: 'loader', name: 'Hjullaster som laster dumperen', levels: [0, 1], unit: '', cost: [25000], rank: [2] },
];
// Firmaet vokser med omsetningen: 1 poeng per 100 kr tjent, og ekstra for kontrakter. Hvert nytt nivå gir en bonus.
export const RANKS = [
  { name: 'Enmannsfirma', xp: 0, bonus: 0 }, { name: 'Gravefirma', xp: 250, bonus: 3000 }, { name: 'Entreprenør', xp: 800, bonus: 8000 },
  { name: 'Anleggsfirma', xp: 2000, bonus: 15000 }, { name: 'Storentreprenør', xp: 4500, bonus: 30000 }, { name: 'Fjellets herre', xp: 9000, bonus: 60000 },
];
export const FUEL = { depot: 9, tanker: 18 };   // kroner per liter ved mottaket og fra tankbil
// Kontrakter: n er mengden, sec fristen i sekunder, pay betalingen. stat leser telleren kontrakten måles mot.
const JOBS = {
  ore: { text: n => `Lever ${n} m³ malm til mottaket`, unit: 'm³ malm', base: 3, per: 1.5, sec: n => 170 + n * 55, pay: n => n * 700, stat: g => g.stats.ore },
  sold: { text: n => `Kjør ${n} m³ masse til mottaket`, unit: 'm³', base: 8, per: 4, sec: n => 190 + n * 30, pay: n => n * 260, stat: g => g.stats.sold },
  dug: { text: n => `Grav ut ${n} m³ masse`, unit: 'm³', base: 12, per: 6, sec: n => 70 + n * 9, pay: n => n * 110, stat: g => g.stats.dug },
  trees: { text: n => `Fell ${n} trær`, unit: 'trær', base: 6, per: 3, sec: n => 70 + n * 14, pay: n => n * 260, stat: g => g.nature.felled },
};
export const jobText = j => JOBS[j.kind].text(j.n);
export const jobUnit = j => JOBS[j.kind].unit;
export const jobDone = (j, game) => Math.max(0, JOBS[j.kind].stat(game) - j.from);
export const STREAK_MAX = 5;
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
  constructor() {
    this.money = 2000; this.step = 0; this.plotDone = false; this.level = Object.fromEntries(UPGRADES.map(u => [u.id, 0]));
    this.xp = 0; this.rank = 0; this.streak = 0; this.job = null; this.offers = []; this.news = [];
  }
  // Alle inntekter går gjennom her, så firmaet vokser av alt spilleren tjener.
  earn(kr, xp = kr / 100) {
    this.money += kr; this.xp += xp;
    while (RANKS[this.rank + 1] && this.xp >= RANKS[this.rank + 1].xp) { const r = RANKS[++this.rank]; this.money += r.bonus; this.news.push(`Firmaet er nå ${r.name.toLowerCase()}! Bonus ${r.bonus.toLocaleString('nb-NO')} kr.`); }
  }
  // Hvor langt det er igjen til neste firmanivå, fra 0 til 1.
  get toNext() { const a = RANKS[this.rank], b = RANKS[this.rank + 1]; return b ? (this.xp - a.xp) / (b.xp - a.xp) : 1; }
  locked(id) { const u = UPGRADES.find(u => u.id === id); return (u.rank?.[this.level[id]] ?? 0) > this.rank; }
  // Tre nye tilbud. Større firma får større jobber og bedre betalt.
  makeOffers(rand = Math.random) {
    const kinds = Object.keys(JOBS).sort(() => rand() - .5).slice(0, 3);
    this.offers = kinds.map(kind => {
      const j = JOBS[kind], n = Math.round(j.base + j.per * this.rank * (.8 + .4 * rand())), pay = Math.round(j.pay(n) * (1 + this.rank * .15) / 100) * 100;
      return { kind, n, sec: Math.round(j.sec(n)), pay, xp: Math.round(pay / 50) };
    });
  }
  accept(i, game) {
    const o = this.offers[i]; if (!o || this.job) return false;
    this.job = { ...o, from: JOBS[o.kind].stat(game), left: o.sec }; this.offers = []; return true;
  }
  // Rekker spilleren fristen, betales det ekstra for tiden som er igjen og for hver kontrakt på rad.
  tick(dt, game) {
    const j = this.job; if (!j) { if (!this.offers.length) this.makeOffers(); return null; }
    j.left -= dt;
    if (jobDone(j, game) >= j.n) {
      const pay = Math.round(j.pay * (1 + .3 * Math.max(0, j.left) / j.sec + .1 * this.streak));
      this.streak = Math.min(STREAK_MAX, this.streak + 1); this.job = null; this.makeOffers(); this.earn(pay, j.xp + pay / 100);
      return { done: true, pay, job: j };
    }
    if (j.left <= 0) { this.streak = 0; this.job = null; this.makeOffers(); return { failed: true, job: j }; }
    return null;
  }
  mission() { return MISSIONS[this.step]; }
  check(game) {
    const m = this.mission();
    if (!m || m.get(game) < m.goal) return null;
    this.step++; this.earn(m.pay); return m;
  }
  price(id) { return UPGRADES.find(u => u.id === id).cost[this.level[id]]; }
  buy(id) {
    const p = this.price(id);
    if (p === undefined || p > this.money || this.locked(id)) return false;
    this.money -= p; this.level[id]++; return true;
  }
  value(id) { return UPGRADES.find(u => u.id === id).levels[this.level[id]]; }
}
