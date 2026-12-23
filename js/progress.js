// Økonomi, historie, kontrakter, milepæler og oppgraderinger. Ingen grafikk her, så reglene kan testes alene.
import { LEDGE, VEIN, PLOT } from './world.js';

export const PRICE = { ore: 1400, gravel: 60, dirt: 25 };   // kroner per m³ før markedet og avtaler
// market er dagens malmpris som faktor: markedet svinger, og en avtale med smelteverket legger på.
export const saleValue = (m, market = 1, dirtK = 1) => m.ore * PRICE.ore * market + m.gravel * PRICE.gravel + (m.v - m.ore - m.gravel) * PRICE.dirt * dirtK;

// rank er firmanivået som kreves for hvert kjøp, så det alltid er noe nytt å jobbe seg opp til.
export const UPGRADES = [
  { id: 'bucket', name: 'Større skuff', levels: [1.8, 2.8, 4.2], unit: 'm³', cost: [6000, 18000], rank: [0, 2] },
  { id: 'dumper', name: 'Større dumper', levels: [0, 1, 2], labels: ['A25, 13 tonn', 'A40, 21 tonn', 'A60, 31 tonn'], unit: '', cost: [45000, 140000], rank: [2, 4] },
  { id: 'bed', name: 'Høyere karmer', levels: [10, 15, 22], unit: 'm³', cost: [8000, 24000], rank: [0, 2] },
  { id: 'tank', name: 'Større dieseltank', levels: [100, 160, 240], unit: 'l', cost: [4000, 12000], rank: [0, 2] },
  { id: 'hydraulics', name: 'Raskere hydraulikk', levels: [100, 130, 165], unit: '%', cost: [8000, 26000], rank: [1, 3] },
  { id: 'engine', name: 'Sterkere dumper', levels: [100, 135, 170], unit: '%', cost: [9000, 22000], rank: [1, 3] },
  { id: 'blade', name: 'Bredere skjær', levels: [4, 5, 6.2], unit: 'm', cost: [7000, 20000], rank: [1, 3] },
  { id: 'roller', name: 'Vals som pakker veien', levels: [0, 1], unit: '', cost: [15000], rank: [1] },
  { id: 'loader', name: 'Hjullaster som laster dumperen', levels: [0, 1], unit: '', cost: [25000], rank: [2] },
  { id: 'grader', name: 'Veihøvel som finplanerer vei og tomter', levels: [0, 1], unit: '', cost: [35000], rank: [2] },
  { id: 'drill', name: 'Borerigg for dype sprengninger', levels: [0, 1], unit: '', cost: [40000], rank: [2] },
  { id: 'fuel', name: 'Egen dieseltank ved mottaket', levels: [9, 6, 4], unit: 'kr per liter', cost: [10000, 30000], rank: [1, 3] },
  { id: 'blast', name: 'Sprengningssertifikat', levels: [1500, 900, 500], unit: 'kr per ladning', cost: [12000, 35000], rank: [1, 3] },
  { id: 'deal', name: 'Avtale med smelteverket', levels: [0, 15, 30], unit: '% bedre malmpris', cost: [20000, 60000], rank: [2, 4] },
];
// Firmaet vokser med omsetningen: 1 poeng per 100 kr tjent, og ekstra for kontrakter. Hvert nytt nivå gir en bonus, men også høyere daglige utgifter.
export const RANKS = [
  { name: 'Enmannsfirma', xp: 0, bonus: 0, daily: 0 }, { name: 'Gravefirma', xp: 250, bonus: 3000, daily: 800 }, { name: 'Entreprenør', xp: 800, bonus: 8000, daily: 2000 },
  { name: 'Anleggsfirma', xp: 2000, bonus: 15000, daily: 4000 }, { name: 'Storentreprenør', xp: 4500, bonus: 30000, daily: 7000 }, { name: 'Fjellets herre', xp: 9000, bonus: 60000, daily: 12000 },
];

/* Historien: oppdragene løses i rekkefølge, kapittel for kapittel. */
const near = (m, s, r) => Math.hypot(m.x - s.x, m.z - s.z) < r;
export const CHAPTERS = ['Første spadetak', 'Vei til fjellet', 'Full drift', 'Byggherren', 'Storentreprenøren'];
export const MISSIONS = [
  { ch: 0, title: 'Finn malmen', text: 'Grav ut 6 m³ ved den blå lomma. Hold inne musa der du vil grave.', goal: 6, unit: 'm³', get: g => g.stats.dug, pay: 1500, mark: 'pocket' },
  { ch: 0, title: 'Last dumperen', text: 'Sving skuffa over lasteplanet og tøm med mellomrom. Få 6 m³ på planet.', goal: 6, unit: 'm³', get: g => g.truck.bed.volume, pay: 1500, mark: 'truck' },
  { ch: 0, title: 'Første leveranse', text: 'Kjør dumperen ned til mottaket, rygg inn på risten og tipp.', goal: 1.5, unit: 'm³ malm', get: g => g.stats.ore, pay: 3000, mark: 'depot' },
  { ch: 0, title: 'Første kunde', text: 'Åpne kontoret med O, ta en kontrakt og lever innen fristen.', goal: 1, unit: 'kontrakt', get: g => g.progress.done, pay: 4000 },
  { ch: 1, title: 'Rydd traseen', text: 'Hovedåren ligger oppe i fjellet. Fell 15 trær der veien skal gå.', goal: 15, unit: 'trær', get: g => g.nature.felled, pay: 4000, mark: 'ledge' },
  { ch: 1, title: 'Vei opp brattkanten', text: 'Skjær og fyll en vei, og kjør dumperen opp på platået.', goal: 1, unit: '', get: g => +near(g.truck, LEDGE, 8), pay: 12000, mark: 'ledge' },
  { ch: 1, title: 'Fram til hovedåren', text: 'Fortsett veien og få dumperen helt opp til den blå åren.', goal: 1, unit: '', get: g => +near(g.truck, VEIN, 13), pay: 20000, mark: 'vein' },
  { ch: 2, title: 'Full drift', text: 'Nå er det bare å hente. Lever til sammen 60 m³ azuritt til mottaket.', goal: 60, unit: 'm³ malm', get: g => g.stats.ore, pay: 60000, mark: 'depot' },
  { ch: 2, title: 'Et navn i bygda', text: 'Ta kontrakter og voks. Bli entreprenør.', goal: 2, unit: 'firmanivå', get: g => g.progress.rank, pay: 15000 },
  { ch: 2, title: 'Maskinparken', text: 'Skuffe for skuffe går for sakte. Kjøp hjullasteren i verkstedet.', goal: 1, unit: '', get: g => g.progress.level.loader, pay: 10000 },
  { ch: 3, title: 'Hustomta', text: 'Kommunen vil bygge. Planer hustomta nede ved veien med bulldoseren.', goal: 1, unit: '', get: g => +g.progress.plotDone, pay: 10000, mark: 'plot' },
  { ch: 3, title: 'Byggmesteren', text: 'Kjør grus fra gruslageret og tipp den på tomta, så reises eneboligen.', goal: 1, unit: 'bygg', get: g => g.progress.built, pay: 15000, mark: 'plot' },
  { ch: 3, title: 'Massetransport', text: 'Veien i dalen skal utvides. Kjør til sammen 150 m³ masse til mottaket.', goal: 150, unit: 'm³', get: g => g.stats.sold, pay: 40000, mark: 'depot' },
  { ch: 3, title: 'Sprengningsarbeid', text: 'Fjellet må ned. Sett av 10 ladninger med K.', goal: 10, unit: 'ladninger', get: g => g.stats.blasts, pay: 20000 },
  { ch: 4, title: 'Storleveransen', text: 'Smelteverket vil ha alt du klarer. Lever til sammen 300 m³ azuritt.', goal: 300, unit: 'm³ malm', get: g => g.stats.ore, pay: 250000, mark: 'depot' },
  { ch: 4, title: 'Millionbedriften', text: 'Få firmaet over én million kroner i samlet omsetning.', goal: 1e6, unit: 'kr', get: g => g.stats.earned, pay: 150000 },
  { ch: 4, title: 'Fjellets herre', text: 'Fullfør 25 kontrakter og vis hvem som eier Blåfjell.', goal: 25, unit: 'kontrakter', get: g => g.progress.done, pay: 200000 },
  { ch: 4, title: 'Blåfjell by', text: 'Reis alle fem byggene: enebolig, verksted, knuseverk, smelteverk og maskinhall.', goal: 5, unit: 'bygg', get: g => g.progress.built, pay: 300000, mark: 'plot' },
];
export const PLOT_PAY = 15000;

/* Byggeprosjekter: planer tomta, kjør materialer dit, så reises bygget og gir firmaet en varig fordel. De tas i rekkefølge. */
export const SITES = [
  { id: 'house', name: 'Enebolig', x: PLOT.x, z: PLOT.z, half: PLOT.half, rank: 0, gravel: 12, ore: 0, pay: 40000, perk: 'Kommunen betaler godt, og bygda får sitt første nye hus.' },
  { id: 'workshop', name: 'Verksted', x: -44, z: 56, half: 7, rank: 1, gravel: 25, ore: 0, pay: 20000, perk: 'Alle oppgraderinger blir 20 % billigere.' },
  { id: 'crusher', name: 'Knuseverk', x: -20, z: 68, half: 7, rank: 2, gravel: 20, ore: 0, pay: 30000, perk: 'Grus blir gratis, og masse du leverer betales tre ganger så godt.' },
  { id: 'smelter', name: 'Smelteverk', x: -92, z: 16, half: 8, rank: 3, gravel: 40, ore: 25, pay: 60000, perk: 'Malmen foredles lokalt og betales 50 % bedre.' },
  { id: 'hall', name: 'Maskinhall', x: -76, z: -24, half: 8, rank: 3, gravel: 50, ore: 0, pay: 50000, perk: 'Daglige utgifter synker med 40 %.' },
];
export const BUILD_TIME = 25;
export function siteShare(t, s, level) {
  let ok = 0, all = 0;
  t.each(s.x, s.z, s.half * 1.42, (i, d, x, z) => { if (Math.abs(x - s.x) > s.half || Math.abs(z - s.z) > s.half) return; all++; if (Math.abs(t.heightAt(i) - level) < .3) ok++; });
  return ok / all;
}

/* Milepæler: mål uten frist som betaler ut hver gang et trinn nås. */
export const GOALS = [
  { id: 'ore', name: 'Malm levert', unit: 'm³', tiers: [10, 50, 150, 400], pay: [5000, 20000, 60000, 200000], get: g => g.stats.ore },
  { id: 'earned', name: 'Samlet omsetning', unit: 'kr', tiers: [50000, 250000, 1000000, 3000000], pay: [5000, 25000, 100000, 300000], get: g => g.stats.earned },
  { id: 'jobs', name: 'Kontrakter fullført', unit: '', tiers: [3, 10, 25, 60], pay: [5000, 20000, 60000, 200000], get: g => g.progress.done },
  { id: 'dug', name: 'Masse flyttet', unit: 'm³', tiers: [100, 500, 2000, 6000], pay: [4000, 15000, 50000, 150000], get: g => g.stats.dug },
  { id: 'trees', name: 'Trær felt', unit: '', tiers: [25, 75, 200], pay: [3000, 10000, 30000], get: g => g.nature.felled },
  { id: 'blasts', name: 'Sprengninger', unit: '', tiers: [5, 20, 60], pay: [5000, 20000, 60000], get: g => g.stats.blasts },
];

/* Kontrakter: tre tilbud om gangen, ett i hver størrelse. Store jobber krever depositum, som tapes hvis fristen ryker.
   Alle måles i noe som ikke kan gjøres om igjen på samme masse: levert malm, masse kjørt til mottaket og felte trær. */
const JOBS = {
  ore: { text: n => `${n} m³ malm til mottaket`, unit: 'm³ malm', base: 6, sec: n => 240 + n * 50, per: 900, stat: g => g.stats.ore },
  sold: { text: n => `${n} m³ masse kjørt til mottaket`, unit: 'm³', base: 14, sec: n => 200 + n * 22, per: 320, stat: g => g.stats.sold },
  trees: { text: n => `${n} trær felt`, unit: 'trær', base: 8, sec: n => 80 + n * 12, per: 420, stat: g => g.nature.felled },
};
export const TIERS = [{ name: 'Liten', k: 1, time: 1.15, bonus: 1, deposit: 0 }, { name: 'Middels', k: 2.6, time: 1, bonus: 1.1, deposit: .05 }, { name: 'Stor', k: 6.5, time: .9, bonus: 1.25, deposit: .1 }];
const CLIENTS = ['Blåfjell kommune', 'Fjordsmelteverket', 'Statens vegvesen', 'Nordhei Bygg', 'Kraftlaget', 'Havnevesenet', 'Dalen Sag og Høvleri'];
export const REROLL = 500;
export const jobText = j => `${j.client}: ${JOBS[j.kind].text(j.n)}`;
export const jobUnit = j => JOBS[j.kind].unit;
export const jobDone = (j, game) => Math.max(0, JOBS[j.kind].stat(game) - j.from);
export const STREAK_MAX = 5;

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
    this.done = 0; this.day = 1; this.t = 0; this.goals = Object.fromEntries(GOALS.map(g => [g.id, 0]));
    this.sites = SITES.map(() => ({ stage: 0, gravel: 0, ore: 0, t: 0 }));   // stage: 0 planeres, 1 venter på materialer, 2 bygges, 3 ferdig
  }
  // Alle inntekter går gjennom her, så firmaet vokser av alt spilleren tjener.
  earn(kr, xp = kr / 100) {
    this.money += kr; this.xp += xp;
    while (RANKS[this.rank + 1] && this.xp >= RANKS[this.rank + 1].xp) { const r = RANKS[++this.rank]; this.money += r.bonus; this.news.push(`Firmaet er nå ${r.name.toLowerCase()}! Bonus ${r.bonus.toLocaleString('nb-NO')} kr.`); }
  }
  // Hvor langt det er igjen til neste firmanivå, fra 0 til 1.
  get toNext() { const a = RANKS[this.rank], b = RANKS[this.rank + 1]; return b ? (this.xp - a.xp) / (b.xp - a.xp) : 1; }
  // Dagens malmpris som faktor. Markedet går i langsomme bølger, så det lønner seg å levere når prisen er høy.
  get market() { return (1 + .2 * Math.sin(this.t / 140) + .08 * Math.sin(this.t / 37 + 2)) * (1 + this.value('deal') / 100) * (this.has('smelter') ? 1.5 : 1); }
  /* Byggeprosjekter */
  get site() { return this.sites.findIndex(s => s.stage < 3); }   // tomta som er i arbeid, eller -1 når alt er bygget
  get built() { return this.sites.filter(s => s.stage === 3).length; }
  has(id) { return this.sites[SITES.findIndex(s => s.id === id)]?.stage === 3; }
  // Tomta er godkjent når 90 % ligger i riktig høyde.
  siteFlat(i, share) {
    const st = this.sites[i]; if (st.stage !== 0 || share < .9) return false;
    st.stage = 1; if (i === 0) { this.plotDone = true; this.earn(PLOT_PAY); }
    this.news.push(`${SITES[i].name}: tomta er godkjent. Kjør ${SITES[i].gravel} m³ grus dit${SITES[i].ore ? ` og ${SITES[i].ore} m³ malm` : ''}.`); return true;
  }
  // Materialer som tippes på tomta. Når alt er levert, begynner byggingen.
  deliver(i, gravel, ore) {
    const st = this.sites[i], s = SITES[i]; if (st.stage !== 1) return;
    st.gravel += gravel; st.ore += ore;
    if (st.gravel >= s.gravel && st.ore >= s.ore) { st.stage = 2; st.t = 0; this.news.push(`${s.name}: alt er levert. Bygget reises nå.`); }
  }
  siteTick(dt) {
    this.sites.forEach((st, i) => {
      if (st.stage !== 2) return;
      st.t += dt; if (st.t < BUILD_TIME) return;
      st.stage = 3; this.earn(SITES[i].pay); this.news.push(`${SITES[i].name} står ferdig, +${SITES[i].pay.toLocaleString('nb-NO')} kr. ${SITES[i].perk}`);
    });
  }
  get rising() { return Math.cos(this.t / 140) / 140 * .2 + Math.cos(this.t / 37 + 2) / 37 * .08 > 0; }
  mission() { return MISSIONS[this.step]; }
  check(game) {
    const m = this.mission();
    if (!m || m.get(game) < m.goal) return null;
    this.step++; this.earn(m.pay);
    const next = this.mission(); if (next && next.ch !== m.ch) this.news.push(`Kapittel ${next.ch + 1}: ${CHAPTERS[next.ch]}`);
    return m;
  }
  // Betaler ut milepæler som er nådd.
  checkGoals(game) {
    for (const g of GOALS) {
      const k = this.goals[g.id] ?? 0;
      if (k < g.tiers.length && g.get(game) >= g.tiers[k]) { this.goals[g.id] = k + 1; this.earn(g.pay[k]); this.news.push(`Milepæl: ${g.name}, ${g.tiers[k].toLocaleString('nb-NO')}${g.unit ? ' ' + g.unit : ''}. Premie ${g.pay[k].toLocaleString('nb-NO')} kr.`); }
    }
  }
  // Ny arbeidsdag: leie og lønn trekkes, og større firma koster mer i drift.
  newDay() { this.day++; const c = Math.round(RANKS[this.rank].daily * (this.has('hall') ? .6 : 1)); if (c) { this.money -= c; this.news.push(`Dag ${this.day}. Leie og lønn: ${c.toLocaleString('nb-NO')} kr.`); } }
  locked(id) { const u = UPGRADES.find(u => u.id === id); return (u.rank?.[this.level[id]] ?? 0) > this.rank; }
  price(id) { const c = UPGRADES.find(u => u.id === id).cost[this.level[id]]; return c === undefined ? c : Math.round(c * (this.has('workshop') ? .8 : 1)); }
  buy(id) {
    const p = this.price(id);
    if (p === undefined || p > this.money || this.locked(id)) return false;
    this.money -= p; this.level[id]++; return true;
  }
  value(id) { return UPGRADES.find(u => u.id === id).levels[this.level[id] ?? 0]; }
  // Tre nye tilbud, ett i hver størrelse. Større firma får større jobber og bedre betalt.
  makeOffers(rand = Math.random) {
    const kinds = Object.keys(JOBS).sort(() => rand() - .5);
    if (kinds[2] === 'trees') [kinds[0], kinds[2]] = [kinds[2], kinds[0]];   // det finnes ikke nok trær til en stor jobb
    this.offers = TIERS.map((tier, i) => {
      const kind = kinds[i], j = JOBS[kind];
      const n = Math.max(2, Math.round(j.base * tier.k * (1 + this.rank * .45) * (.85 + .3 * rand())));
      const pay = Math.round(n * j.per * (1 + this.rank * .12) * tier.bonus / 100) * 100;
      return { kind, n, tier: i, client: CLIENTS[Math.floor(rand() * CLIENTS.length)], sec: Math.round(j.sec(n) * tier.time), pay, xp: Math.round(pay / 40), deposit: Math.round(pay * tier.deposit / 100) * 100 };
    });
  }
  reroll() { if (this.job || this.money < REROLL) return false; this.money -= REROLL; this.makeOffers(); return true; }
  accept(i, game) {
    const o = this.offers[i]; if (!o || this.job || o.deposit > this.money) return false;
    this.money -= o.deposit; this.job = { ...o, from: JOBS[o.kind].stat(game), left: o.sec }; this.offers = []; return true;
  }
  // Gir opp kontrakten. Depositumet er tapt, og rekka med fullførte jobber nullstilles.
  abandon() { if (!this.job) return false; this.job = null; this.streak = 0; this.makeOffers(); return true; }
  // Rekker spilleren fristen, betales det ekstra for tiden som er igjen og for hver kontrakt på rad. Depositumet kommer tilbake.
  tick(dt, game) {
    this.t += dt; this.checkGoals(game); this.siteTick(dt);
    const j = this.job; if (!j) { if (!this.offers.length) this.makeOffers(); return null; }
    j.left -= dt;
    if (jobDone(j, game) >= j.n) {
      const pay = Math.round(j.pay * (1 + .3 * Math.max(0, j.left) / j.sec + .1 * this.streak));
      this.streak = Math.min(STREAK_MAX, this.streak + 1); this.done++; this.job = null; this.makeOffers(); this.money += j.deposit ?? 0; this.earn(pay, j.xp + pay / 100);
      return { done: true, pay, job: j };
    }
    if (j.left <= 0) { this.streak = 0; this.job = null; this.makeOffers(); return { failed: true, job: j }; }
    return null;
  }
}
