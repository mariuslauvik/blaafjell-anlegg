// Økonomi, firmanivå, historie, kontrakter, milepæler, oppgraderinger og byggeprosjekter. Ingen grafikk her, så reglene kan testes alene.
// Oppbygningen følger GAME-DESIGN.md, fase 1: råvarer er billige, foredling og maskiner er dyre, det koster å eie, og gaver er små.
// Prisene er justert mot simulatoren i test/economy.test.mjs, så det aldri går for lenge mellom kjøpene: malmen er satt til 400 kr (dokumentet: 320),
// trinnene i verkstedet vokser med 1,42 (dokumentet: 1,5), og maskiner og bygg koster 40 % av dokumentets priser til lån og leie kommer i fase 2.
import { LEDGE, VEIN, PLOT } from './world.js';
export { EXCAVATORS, TRUCKS, DOZERS, LOADERS } from './sizes.js';

/* Priser */
export const PRICE = { ore: 400, gravel: 90, dirt: 20, tree: 150, gravelBuy: 120 };   // kroner per m³, og per tre
// oreKr er hva malmen er verdt akkurat nå, etter foredling, marked og avtaler.
export const saleValue = (m, oreKr = PRICE.ore) => m.ore * oreKr + m.gravel * PRICE.gravel + (m.v - m.ore - m.gravel) * PRICE.dirt;
/* Maskinpark og forhandler (fase 2 i GAME-DESIGN.md). Maskiner kjøpes, selges, leases og leies, og firmaet kan eie flere av samme slag.
   need er firmanivået modellen krever. rent betyr at den kan leies per døgn, som er tenkt for maskiner du trenger til én jobb. */
export const MODELS = [
  { id: 'ex14', kind: 'excavator', size: 0, name: 'Gravemaskin 14 t', price: 110000, need: 1, desc: 'Liten gravemaskin med skuffe på 0,8 m³.' },
  { id: 'ex21', kind: 'excavator', size: 1, name: 'Gravemaskin 21 t', price: 210000, need: 5, desc: 'Skuffe på 1,8 m³ og lengre arm. Fyller en A25 i seks tak.' },
  { id: 'ex36', kind: 'excavator', size: 2, name: 'Gravemaskin 36 t', price: 560000, need: 14, desc: 'Skuffe på 3,2 m³. Fyller en A40 i seks tak.' },
  { id: 'ex70', kind: 'excavator', size: 3, name: 'Gravemaskin 70 t', price: 1920000, need: 26, desc: 'Gruvemaskin med skuffe på 6,5 m³. Fyller en A60 i fem tak.' },
  { id: 'a25', kind: 'truck', size: 0, name: 'Dumper A25', price: 140000, need: 1, desc: 'Leddumper som tar 10 m³.' },
  { id: 'a40', kind: 'truck', size: 1, name: 'Dumper A40', price: 310000, need: 10, desc: 'Større leddumper som tar 18 m³.' },
  { id: 'a60', kind: 'truck', size: 2, name: 'Dumper A60', price: 760000, need: 17, desc: 'Den største leddumperen, 28 m³.' },
  { id: 'd4', kind: 'dozer', size: 0, name: 'Bulldoser D5', price: 95000, need: 1, desc: 'Liten bulldoser med skjær på 3 m.' },
  { id: 'd6', kind: 'dozer', size: 1, name: 'Bulldoser D9', price: 185000, need: 7, desc: 'Skjær på 4 m og 70 % mer skyvekraft.' },
  { id: 'd9', kind: 'dozer', size: 2, name: 'Bulldoser D11', price: 880000, need: 20, desc: 'Skjær på 5,5 m, og river bak som løsner fast grunn og fjell.' },
  { id: 'l60', kind: 'loader', size: 0, name: 'Hjullaster L60', price: 260000, need: 6, desc: 'Laster dumperen med 2,5 m³ i hvert tak.' },
  { id: 'l120', kind: 'loader', size: 1, name: 'Hjullaster L120', price: 520000, need: 13, desc: '4,5 m³ i hvert tak. Fyller en A40 i fire.' },
  { id: 'l220', kind: 'loader', size: 2, name: 'Hjullaster L220', price: 1160000, need: 21, desc: '7 m³ i hvert tak. Fyller en A60 i fire.' },
  { id: 'roller', kind: 'roller', name: 'Vals', price: 150000, need: 4, rent: true, desc: 'Pakker løs masse til hard vei.' },
  { id: 'grader', kind: 'grader', name: 'Veihøvel', price: 290000, need: 9, rent: true, desc: 'Finplanerer vei og tomter i tynne lag.' },
  { id: 'drill', kind: 'drill', name: 'Borerigg', price: 380000, need: 18, rent: true, desc: 'Borer og lader hull som gir store kratre.' },
];
// Satsene i GAME-DESIGN.md gjelder per time spilling. Et døgn i spillet varer tolv minutter, så her er de delt på fem.
export const DAYS_PER_HOUR = 5;
export const RATE = { loanCap: .4, loan: .005 / DAYS_PER_HOUR, leaseStart: .08, lease: .012 / DAYS_PER_HOUR, rent: .03 / DAYS_PER_HOUR, resale: .6, bankrupt: -80000, slots: 8, hallSlots: 6 };   // åtte plasser i maskinparken, og seks til med maskinhall
const REQUIRED = ['excavator', 'truck', 'dozer'];   // firmaet kan ikke kvitte seg med den siste av disse

/* Firmanivå: 30 nivåer i fem klasser. Poeng kommer av omsetning (1 per 100 kr) og av fullførte jobber. Et nytt nivå gir tilgang, ikke penger. */
export const CLASSES = ['Enmannsfirma', 'Gravefirma', 'Entreprenør', 'Anleggsfirma', 'Storentreprenør'];
export const MAX_LEVEL = 30;
/* XP[n] er poengene som trengs for nivå n. Kurven er tilpasset med simulatoren i test/sim.mjs, slik at en spiller som bruker leasing,
   får maskinene omtrent når tidslinjen i GAME-DESIGN.md sier: dumper A40 (nivå 10) etter rundt 12 timer og nivå 30 etter rundt 39.
   Nivået er det som holder igjen de store maskinene nå som de kan leases for 8 % av prisen. Nivå 2 kommer raskt, så kontraktene åpner tidlig. */
export const XP = [0, 0, 100];
for (let n = 3; n <= MAX_LEVEL; n++) XP[n] = Math.round((3 * (n - 1) ** 3.2 + 240 * (n - 1)) / 10) * 10;
export const className = n => CLASSES[Math.min(4, Math.floor((n - 1) / 6))];
export const levelName = n => `${className(n)}, nivå ${n}`;

/* Oppgraderinger: fem trinn hver, der hvert trinn koster 1,42 ganger det forrige. need er firmanivået trinnet krever. */
const STEP_COST = [15000, 21500, 30000, 43000, 61000];
const ladder = (id, name, levels, unit, need, about) => ({ id, name, levels, unit, cost: STEP_COST, need, about });
export const UPGRADES = [
  // Skuffer, karmer og skjær står i prosent av det maskinen har fra fabrikken, så de gjelder alle størrelser.
  ladder('bucket', 'Større skuffer', [100, 117, 139, 161, 189, 222], '%', [1, 4, 7, 10, 16], 'Gjelder alle gravemaskiner og hjullastere.'),
  ladder('bed', 'Høyere karmer', [100, 115, 130, 150, 175, 200], '%', [1, 4, 7, 11, 17], 'Gjelder alle dumpere.'),
  ladder('tank', 'Større dieseltanker', [100, 130, 160, 200, 250, 320], '%', [1, 3, 6, 10, 15], 'Gjelder alle maskiner.'),
  ladder('hydraulics', 'Raskere hydraulikk', [100, 112, 125, 140, 155, 170], '%', [2, 5, 8, 12, 18]),
  ladder('blade', 'Bredere skjær', [100, 110, 120, 133, 145, 160], '%', [2, 5, 8, 12, 18], 'Gjelder alle bulldosere.'),
  ladder('engine', 'Sterkere dumper', [100, 110, 120, 132, 145, 160], '%', [2, 5, 8, 13, 19]),
  ladder('fuel', 'Dieselavtale', [18, 16.5, 15, 13.5, 12, 10.5], 'kr per liter', [3, 6, 9, 14, 20]),
  ladder('blast', 'Billigere sprengstoff', [1500, 1300, 1100, 900, 700, 500], 'kr per ladning', [4, 7, 10, 14, 20]),
  ladder('deal', 'Bedre malmpris', [0, 5, 10, 15, 20, 25], '%', [3, 6, 9, 15, 22]),
];

/* Historien: oppdragene løses i rekkefølge, kapittel for kapittel. De betaler lite, men gir firmapoeng. */
const near = (m, s, r) => Math.hypot(m.x - s.x, m.z - s.z) < r;
export const CHAPTERS = ['Første spadetak', 'Vei til fjellet', 'Full drift', 'Byggherren', 'Storentreprenøren'];
export const MISSIONS = [
  { ch: 0, title: 'Finn malmen', text: 'Grav ut 6 m³ ved den blå lomma. Hold inne musa der du vil grave.', goal: 6, unit: 'm³', get: g => g.stats.dug, pay: 1000, mark: 'pocket' },
  { ch: 0, title: 'Last dumperen', text: 'Sving skuffa over lasteplanet og tøm med mellomrom. Få 6 m³ på planet.', goal: 6, unit: 'm³', get: g => Math.max(0, ...g.trucks.map(t => t.bed.volume)), pay: 1000, mark: 'truck' },
  { ch: 0, title: 'Første leveranse', text: 'Kjør dumperen ned til mottaket, rygg inn på risten og tipp.', goal: 1.5, unit: 'm³ malm', get: g => g.stats.ore, pay: 2000, mark: 'depot' },
  { ch: 0, title: 'Første kunde', text: 'Åpne kontoret med O, ta en kontrakt og lever innen fristen.', goal: 1, unit: 'kontrakt', get: g => g.progress.done, pay: 2500 },
  { ch: 1, title: 'Rydd traseen', text: 'Hovedåren ligger oppe i fjellet. Fell 15 trær der veien skal gå.', goal: 15, unit: 'trær', get: g => g.nature.felled, pay: 3000, mark: 'ledge' },
  { ch: 1, title: 'Vei opp brattkanten', text: 'Skjær og fyll en vei, og kjør dumperen opp på platået.', goal: 1, unit: '', get: g => +g.trucks.some(t => near(t, LEDGE, 8)), pay: 6000, mark: 'ledge' },
  { ch: 1, title: 'Fram til hovedåren', text: 'Fortsett veien og få dumperen helt opp til den blå åren.', goal: 1, unit: '', get: g => +g.trucks.some(t => near(t, VEIN, 13)), pay: 8000, mark: 'vein' },
  { ch: 2, title: 'Full drift', text: 'Nå er det bare å hente. Lever til sammen 60 m³ azuritt til mottaket.', goal: 60, unit: 'm³ malm', get: g => g.stats.ore, pay: 12000, mark: 'depot' },
  { ch: 2, title: 'Et navn i bygda', text: 'Ta kontrakter og voks til firmanivå 4. Da åpner valsen hos forhandleren.', goal: 4, unit: 'firmanivå', get: g => g.progress.rank, pay: 6000 },
  { ch: 2, title: 'Verkstedkunde', text: 'Invester i maskinene. Kjøp tre oppgraderinger i verkstedet med B.', goal: 3, unit: 'oppgraderinger', get: g => g.progress.steps, pay: 5000 },
  { ch: 3, title: 'Hustomta', text: 'Kommunen vil bygge. Start prosjektet Enebolig i kontoret, og planer tomta med bulldoseren.', goal: 1, unit: '', get: g => +g.progress.plotDone, pay: 5000, mark: 'plot' },
  { ch: 3, title: 'Byggmesteren', text: 'Kjør grus fra gruslageret og tipp den på tomta, så reises eneboligen.', goal: 1, unit: 'bygg', get: g => g.progress.built, pay: 8000, mark: 'plot' },
  { ch: 3, title: 'Massetransport', text: 'Veien i dalen skal utvides. Kjør til sammen 150 m³ masse til mottaket.', goal: 150, unit: 'm³', get: g => g.stats.sold, pay: 12000, mark: 'depot' },
  { ch: 3, title: 'Sprengningsarbeid', text: 'Fjellet må ned. Sett av 10 ladninger. K legger og L sprenger.', goal: 10, unit: 'ladninger', get: g => g.stats.blasts, pay: 8000 },
  { ch: 4, title: 'Maskinparken', text: 'Skaff firmaet en ny maskin hos forhandleren med P. Du kan kjøpe eller lease.', goal: 1, unit: 'maskin', get: g => g.progress.machines, pay: 10000 },
  { ch: 4, title: 'Storleveransen', text: 'Smelteverket vil ha alt du klarer. Lever til sammen 300 m³ azuritt.', goal: 300, unit: 'm³ malm', get: g => g.stats.ore, pay: 20000, mark: 'depot' },
  { ch: 4, title: 'Eget anlegg', text: 'Bygg knuseverket, så malmen er verdt mer og grusen blir din egen.', goal: 1, unit: '', get: g => +g.progress.has('crusher'), pay: 10000 },
  { ch: 4, title: 'Millionbedriften', text: 'Få firmaet over én million kroner i samlet omsetning.', goal: 1e6, unit: 'kr', get: g => g.stats.earned, pay: 10000 },
  { ch: 4, title: 'Fjellets herre', text: 'Fullfør 25 kontrakter og vis hvem som eier Blåfjell.', goal: 25, unit: 'kontrakter', get: g => g.progress.done, pay: 15000 },
  { ch: 4, title: 'Blåfjell by', text: 'Reis alle byggene, fra eneboligen til smelteverket.', goal: 6, unit: 'bygg', get: g => g.progress.built, pay: 15000, mark: 'plot' },
];

/* Milepæler: mål uten frist som betaler en liten premie hver gang et trinn nås. */
export const GOALS = [
  { id: 'ore', name: 'Malm levert', unit: 'm³', tiers: [10, 50, 150, 400], pay: [1000, 4000, 12000, 30000], get: g => g.stats.ore },
  { id: 'earned', name: 'Samlet omsetning', unit: 'kr', tiers: [50000, 250000, 1000000, 3000000], pay: [1000, 5000, 15000, 40000], get: g => g.stats.earned },
  { id: 'jobs', name: 'Kontrakter fullført', unit: '', tiers: [3, 10, 25, 60], pay: [1000, 4000, 12000, 30000], get: g => g.progress.done },
  { id: 'dug', name: 'Masse flyttet', unit: 'm³', tiers: [100, 500, 2000, 6000], pay: [1000, 3000, 8000, 20000], get: g => g.stats.dug },
  { id: 'trees', name: 'Trær felt', unit: '', tiers: [25, 75, 200], pay: [500, 2000, 5000], get: g => g.nature.felled },
  { id: 'blasts', name: 'Sprengninger', unit: '', tiers: [5, 20, 60], pay: [1000, 3000, 8000], get: g => g.stats.blasts },
];

/* Byggeprosjekter: spilleren starter ett om gangen fra kontoret, planerer tomta, kjører materialer dit, og bygget reises.
   Firmaets egne bygg koster penger og gir en varig fordel. Anleggene foredler malmen i en kjede, og kan bygges ut i tre trinn. */
export const SITES = [
  { id: 'house', name: 'Enebolig for kommunen', x: PLOT.x, z: PLOT.z, half: PLOT.half, need: 3, cost: 0, gravel: 12, ore: 0, pay: 25000, perk: 'Kommunen betaler 25 000 kr når huset står.' },
  { id: 'workshop', name: 'Verksted', x: -44, z: 56, half: 7, need: 5, cost: 150000, gravel: 25, ore: 0, perk: 'Service på maskinene til halv pris.' },
  { id: 'crusher', name: 'Knuseverk', x: -20, z: 68, half: 7, need: 8, cost: 180000, gravel: 20, ore: 0, add: 200, perk: 'Gratis grus, og malmen selges knust.' },
  { id: 'hall', name: 'Maskinhall', x: -76, z: -24, half: 8, need: 12, cost: 210000, gravel: 50, ore: 0, perk: 'Maskinene slites 40 % saktere.' },
  { id: 'washer', name: 'Vaskeri', x: -28, z: 98, half: 7, need: 14, cost: 360000, gravel: 30, ore: 15, add: 380, requires: 'crusher', perk: 'Knust malm vaskes til konsentrat.' },
  { id: 'smelter', name: 'Smelteverk', x: -92, z: 16, half: 8, need: 18, cost: 960000, gravel: 40, ore: 25, add: 1000, requires: 'washer', perk: 'Konsentratet smeltes til kobberbarrer.' },
];
export const BUILD_TIME = 25;
export const TIER_K = [.6, .8, 1];   // hvor mye av verdien et anlegg henter ut på trinn 1, 2 og 3
export const tierCost = (s, tier) => Math.round(s.cost * 1.5 ** (tier - 1) / 1000) * 1000;   // prisen for å bygge ut til trinn 2 eller 3
export function siteShare(t, s, level) {
  let ok = 0, all = 0;
  t.each(s.x, s.z, s.half * 1.42, (i, d, x, z) => { if (Math.abs(x - s.x) > s.half || Math.abs(z - s.z) > s.half) return; all++; if (Math.abs(t.heightAt(i) - level) < .3) ok++; });
  return ok / all;
}

/* Kontrakter: ett tilbud i hver størrelse firmaet har tilgang til. Store jobber krever depositum, som tapes hvis fristen ryker.
   Betalingen kommer i tillegg til det varene selges for. Alle måles i noe som ikke kan gjøres om igjen på samme masse. */
const JOBS = {
  ore: { text: n => `${n} m³ malm til mottaket`, unit: 'm³ malm', base: 6, sec: n => 240 + n * 50, per: 160, stat: g => g.stats.ore },
  sold: { text: n => `${n} m³ masse kjørt til mottaket`, unit: 'm³', base: 14, sec: n => 200 + n * 22, per: 70, stat: g => g.stats.sold },
  trees: { text: n => `${n} trær felt`, unit: 'trær', base: 8, sec: n => 80 + n * 12, per: 150, stat: g => g.nature.felled },
};
export const TIERS = [{ name: 'Liten', need: 2, k: 1, time: 1.15, bonus: 1, deposit: 0 }, { name: 'Middels', need: 5, k: 2.6, time: 1, bonus: 1.1, deposit: .05 }, { name: 'Stor', need: 10, k: 6.5, time: .9, bonus: 1.25, deposit: .1 }];
const CLIENTS = ['Blåfjell kommune', 'Fjordsmelteverket', 'Statens vegvesen', 'Nordhei Bygg', 'Kraftlaget', 'Havnevesenet', 'Dalen Sag og Høvleri'];
export const REROLL = 500;
export const jobText = j => `${j.client}: ${JOBS[j.kind].text(j.n)}`;
export const jobUnit = j => JOBS[j.kind].unit;
export const jobDone = (j, game) => Math.max(0, JOBS[j.kind].stat(game) - j.from);
export const STREAK_MAX = 5;

// Det som blir tilgjengelig på et nivå, til visning før spilleren når det.
export function unlocksAt(n) {
  const out = [];
  for (const m of MODELS) if (m.need === n && n > 1) out.push(m.name);
  for (const u of UPGRADES) u.need.forEach((need, i) => { if (need === n) out.push(`${u.name}, trinn ${i + 1}`); });
  for (const s of SITES) if (s.need === n) out.push(s.name);
  for (const t of TIERS) if (t.need === n) out.push(`${['Små', 'Mellomstore', 'Store'][TIERS.indexOf(t)]} kontrakter`);
  if (n === MAX_LEVEL) out.push('Tittelen Fjellets herre');
  return out;
}
export function nextUnlock(level) { for (let n = level + 1; n <= MAX_LEVEL; n++) { const what = unlocksAt(n); if (what.length) return { level: n, what }; } return null; }

export class Progress {
  constructor() {
    this.money = 5000; this.step = 0; this.plotDone = false; this.level = Object.fromEntries(UPGRADES.map(u => [u.id, 0]));
    this.xp = 0; this.rank = 1; this.streak = 0; this.job = null; this.offers = []; this.news = [];
    this.done = 0; this.day = 1; this.t = 0; this.goals = Object.fromEntries(GOALS.map(g => [g.id, 0]));
    this.sites = SITES.map(() => ({ stage: 0, gravel: 0, ore: 0, t: 0, tier: 1 }));   // stage: 0 planeres, 1 venter på materialer, 2 bygges, 3 ferdig
    this.project = -1;   // tomta som er i arbeid, eller -1
    // Maskinparken: hver maskin har et eget nummer, en modell og en eieform (own, lease eller rent). Firmaet starter med tre.
    this.fleet = [{ uid: 1, model: 'ex14', how: 'own', start: true, cond: 1 }, { uid: 2, model: 'a25', how: 'own', start: true, cond: 1 }, { uid: 3, model: 'd4', how: 'own', start: true, cond: 1 }];   // de minste av hvert slag
    this.nextUid = 4; this.loan = 0;
  }
  // Alle inntekter går gjennom her, så firmaet vokser av alt spilleren tjener. rank er firmanivået, fra 1 til 30.
  earn(kr, xp = kr / 100) {
    this.money += kr; this.xp += xp;
    while (this.rank < MAX_LEVEL && this.xp >= XP[this.rank + 1]) { this.rank++; const u = unlocksAt(this.rank); this.news.push(`${levelName(this.rank)}.` + (u.length ? ` Nytt: ${u.join(', ')}.` : '')); }
  }
  // Hvor langt det er igjen til neste firmanivå, fra 0 til 1.
  get toNext() { return this.rank >= MAX_LEVEL ? 1 : (this.xp - XP[this.rank]) / (XP[this.rank + 1] - XP[this.rank]); }
  get steps() { return UPGRADES.reduce((n, u) => n + (this.level[u.id] ?? 0), 0); }                          // kjøpte oppgraderingstrinn
  get machines() { return this.fleet.filter(u => !u.start && u.how !== 'rent').length; }                       // maskiner skaffet utover de tre første
  // Markedet går i langsomme bølger rundt 1, så det lønner seg å levere når prisen er høy.
  get market() { return 1 + .2 * Math.sin(this.t / 140) + .08 * Math.sin(this.t / 37 + 2); }
  get rising() { return Math.cos(this.t / 140) / 140 * .2 + Math.cos(this.t / 37 + 2) / 37 * .08 > 0; }
  // Hva en kubikkmeter malm er verdt nå: råprisen, pluss det hvert anlegg i kjeden henter ut, ganger marked og avtale.
  get oreBase() { let kr = PRICE.ore; SITES.forEach((s, i) => { if (s.add && this.sites[i].stage === 3) kr += s.add * TIER_K[this.sites[i].tier - 1]; }); return kr; }
  get oreKr() { return this.oreBase * this.market * (1 + this.value('deal') / 100); }
  get oreName() { return this.has('smelter') ? 'Kobber' : this.has('washer') ? 'Konsentrat' : this.has('crusher') ? 'Knust malm' : 'Råmalm'; }
  // Service: en femtedel av maskinens verdi for en helt nedslitt maskin, halv pris med eget verksted.
  serviceCost(m) { const u = this.fleet.find(x => x.uid === m.uid); return u ? Math.round(this.model(u).price * .2 * (1 - m.cond) * (this.has('workshop') ? .5 : 1) / 100) * 100 : 0; }
  /* Maskinpark */
  model(u) { return MODELS.find(m => m.id === u.model); }
  get slots() { return RATE.slots + (this.has('hall') ? RATE.hallSlots : 0); }
  // Det forhandleren gir for en maskin: 60 % av prisen, ganger tilstanden.
  unitValue(u) { return Math.round(this.model(u).price * RATE.resale * (u.cond ?? 1) / 100) * 100; }
  get fleetValue() { return this.fleet.reduce((n, u) => n + (u.how === 'own' ? this.model(u).price * (u.cond ?? 1) : 0), 0); }
  dayFee(u) { const p = this.model(u).price; return u.how === 'lease' ? Math.round(p * RATE.lease) : u.how === 'rent' ? Math.round(p * RATE.rent) : 0; }
  get dayCost() { return this.fleet.reduce((n, u) => n + this.dayFee(u), 0) + Math.round(this.loan * RATE.loan); }
  // Det som betales med en gang: hele prisen ved kjøp, 8 % ved leasing, og første døgn ved leie.
  startCost(m, how) { return how === 'own' ? m.price : Math.round(m.price * (how === 'lease' ? RATE.leaseStart : RATE.rent)); }
  cantAcquire(id, how) {
    const m = MODELS.find(x => x.id === id);
    return this.rank < m.need ? `Krever nivå ${m.need}` : how === 'rent' && !m.rent ? 'Kan ikke leies' : this.fleet.length >= this.slots ? 'Ingen ledig plass i maskinparken' : this.money < this.startCost(m, how) ? 'Du har ikke råd' : null;
  }
  acquire(id, how) {
    if (this.cantAcquire(id, how)) return null;
    this.money -= this.startCost(MODELS.find(x => x.id === id), how);
    const u = { uid: this.nextUid++, model: id, how, cond: 1 }; this.fleet.push(u); return u;
  }
  lastOfKind(u) { const kind = this.model(u).kind; return REQUIRED.includes(kind) && this.fleet.filter(x => this.model(x).kind === kind).length < 2; }
  cantRelease(uid) {
    const u = this.fleet.find(x => x.uid === uid); if (!u) return 'Finnes ikke';
    const left = this.fleetValue - (u.how === 'own' ? this.model(u).price * (u.cond ?? 1) : 0);
    return this.lastOfKind(u) ? 'Firmaet må ha minst én av denne typen' : this.loan > left * RATE.loanCap ? 'Betal ned på lånet først' : null;
  }
  // Selger en maskin firmaet eier, eller leverer tilbake en som er leaset eller leid.
  release(uid) {
    if (this.cantRelease(uid)) return null;
    const u = this.fleet.find(x => x.uid === uid), got = u.how === 'own' ? this.unitValue(u) : 0;
    this.fleet.splice(this.fleet.indexOf(u), 1); this.money += got; return { unit: u, got };
  }
  /* Bank: lån på opptil 40 % av verdien på maskinene firmaet eier. */
  get loanCap() { return Math.floor(this.fleetValue * RATE.loanCap / 1000) * 1000; }
  borrow(kr) { const k = Math.min(kr, this.loanCap - this.loan); if (k <= 0) return 0; this.loan += k; this.money += k; return k; }
  repay(kr) { const k = Math.min(kr, this.loan, Math.max(0, this.money)); if (k <= 0) return 0; this.loan -= k; this.money -= k; return k; }
  mission() { return MISSIONS[this.step]; }
  check(game) {
    const m = this.mission();
    if (!m || m.get(game) < m.goal) return null;
    this.step++; this.earn(m.pay, m.pay * .03);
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
  // Nytt døgn: leasing, leie og renter trekkes. Er kontoen dypt i minus, tar banken den nyeste maskinen firmaet eier.
  // Returnerer numrene på maskiner som er tatt, så spillet kan fjerne dem.
  newDay() {
    this.day++; const c = this.dayCost, gone = [];
    if (c) { this.money -= c; this.news.push(`Dag ${this.day}. Leasing, leie og renter: ${c.toLocaleString('nb-NO')} kr.`); }
    if (this.money < RATE.bankrupt) {
      const u = [...this.fleet].reverse().find(x => x.how === 'own' && !this.lastOfKind(x));
      if (u) { const got = this.unitValue(u); this.fleet.splice(this.fleet.indexOf(u), 1); this.money += got; gone.push(u.uid); this.news.push(`Kontoen er tom. Banken har tatt ${this.model(u).name} for ${got.toLocaleString('nb-NO')} kr.`); }
    }
    return gone;
  }
  /* Oppgraderinger */
  locked(id) { const u = UPGRADES.find(u => u.id === id); return (u.need?.[this.level[id]] ?? 0) > this.rank; }
  price(id) { return UPGRADES.find(u => u.id === id).cost[this.level[id]]; }
  buy(id) {
    const p = this.price(id);
    if (p === undefined || p > this.money || this.locked(id)) return false;
    this.money -= p; this.level[id]++; return true;
  }
  value(id) { const u = UPGRADES.find(u => u.id === id); return u.levels[Math.min(this.level[id] ?? 0, u.levels.length - 1)]; }
  /* Byggeprosjekter */
  get site() { return this.project; }
  get built() { return this.sites.filter(s => s.stage === 3).length; }
  has(id) { return this.sites[SITES.findIndex(s => s.id === id)]?.stage === 3; }
  // Hvorfor et prosjekt ikke kan startes nå, eller null når det kan.
  blocked(i) {
    const s = SITES[i], st = this.sites[i];
    return st.stage !== 0 ? 'Påbegynt' : this.rank < s.need ? `Krever nivå ${s.need}` : s.requires && !this.has(s.requires) ? `Krever ${SITES.find(x => x.id === s.requires).name.toLowerCase()}` : this.project >= 0 ? 'Gjør ferdig prosjektet du holder på med' : this.money < s.cost ? 'Du har ikke råd' : null;
  }
  start(i) { if (this.blocked(i)) return false; this.money -= SITES[i].cost; this.project = i; return true; }
  // Bygger ut et ferdig anlegg til neste trinn, så det henter mer ut av malmen.
  upgradeSite(i) {
    const s = SITES[i], st = this.sites[i]; if (!s.add || st.stage !== 3 || st.tier >= 3) return false;
    const c = tierCost(s, st.tier + 1); if (c > this.money) return false;
    this.money -= c; st.tier++; return true;
  }
  // Tomta er godkjent når 90 % ligger i riktig høyde.
  siteFlat(i, share) {
    const st = this.sites[i]; if (st.stage !== 0 || share < .9) return false;
    st.stage = 1; if (i === 0) this.plotDone = true;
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
      st.stage = 3; if (this.project === i) this.project = -1; const s = SITES[i]; if (s.pay) this.earn(s.pay);
      this.news.push(`${s.name} står ferdig. ${s.perk}`);
    });
  }
  /* Kontrakter */
  // Nye tilbud, ett i hver størrelse firmaet har tilgang til. Større firma får større jobber og bedre betalt.
  makeOffers(rand = Math.random) {
    const kinds = Object.keys(JOBS).sort(() => rand() - .5);
    if (kinds[2] === 'trees') [kinds[0], kinds[2]] = [kinds[2], kinds[0]];   // det finnes ikke nok trær til en stor jobb
    this.offers = TIERS.map((tier, i) => {
      if (tier.need > this.rank) return null;
      const kind = kinds[i], j = JOBS[kind], n = Math.max(2, Math.round(j.base * tier.k * (1 + (this.rank - 1) * .1) * (.85 + .3 * rand())));
      const pay = Math.round(n * j.per * (1 + (this.rank - 1) * .03) * tier.bonus / 100) * 100;
      return { kind, n, tier: i, client: CLIENTS[Math.floor(rand() * CLIENTS.length)], sec: Math.round(j.sec(n) * tier.time), pay, xp: Math.round(pay / 40), deposit: Math.round(pay * tier.deposit / 100) * 100 };
    }).filter(Boolean);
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
    const j = this.job; if (!j) { if (!this.offers.length && this.rank >= TIERS[0].need) this.makeOffers(); return null; }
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
