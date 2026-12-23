// Simulerer økonomien i 40 timer, slik GAME-DESIGN.md kapittel 9 beskriver: en spiller som tjener etter det firmaet eier,
// betaler driften og kjøper det billigste som øker inntekten. Testen passer på at det aldri går for lenge mellom kjøpene.
// Spilleren bytter inn den gamle maskinen når en større kommer, og kan lease i stedet for å kjøpe. Leasingavgiften regnes som en kostnad per time.
// Modellen er et regnestykke, ikke en gjennomspilling. Tallene i ANTAGELSER er det som bør sjekkes mot ekte spilling.
import { Progress, UPGRADES, SITES, MODELS, DAYS_PER_HOUR, EXCAVATORS, TRUCKS, LOADERS, tierCost } from '../js/progress.js';

export const ANTAGELSER = {
  virkningsgrad: .4,        // andel av tiden som faktisk går til lasting og kjøring. Resten er bytte av maskin, rygging og graving
  sekPerSkuff: 9,           // gravemaskinen, ett tak med skuffa
  sekPerLasterskuff: 11,    // hjullasteren, ett tak
  kjoringSek: 115,          // tur og retur til mottaket med startmotoren
  tippOgSnuSek: 50,
  ekstra: .12,              // kontrakter, oppdrag og milepæler, som andel av salget
  literPerTime: 340,        // diesel for maskinen som er i bruk, ved 55 % pådrag
  slitasjePerTime: .02,     // tilstand tapt per time i bruk
};

// Brutto inntekt og kostnader per time for firmaet slik det står nå.
function hourly(p) {
  // Firmaet kjører med den største dumperen det har, og laster med den største gravemaskinen eller hjullasteren.
  const A = ANTAGELSER, truck = best(p, 'truck'), T = TRUCKS[p.model(truck).size], load = 10 * T.capK * p.value('bed') / 100, bucket = p.value('bucket') / 100;
  const ex = best(p, 'excavator'), ld = best(p, 'loader');
  const dig = load / (EXCAVATORS[p.model(ex).size].cap * bucket) * A.sekPerSkuff / (p.value('hydraulics') / 100), scoop = ld ? load / (LOADERS[p.model(ld).size].cap * bucket) * A.sekPerLasterskuff : Infinity;
  const cycle = (Math.min(dig, scoop) + A.kjoringSek / (.6 + .4 * p.value('engine') / 100) + A.tippOgSnuSek) / A.virkningsgrad;
  const sales = 3600 / cycle * load * p.oreBase * (1 + p.value('deal') / 100);
  const fuel = A.literPerTime * p.value('fuel') * T.heavy ** .8;
  const wear = p.model(truck).price * .2 * A.slitasjePerTime * (p.has('workshop') ? .5 : 1) * (p.has('hall') ? .6 : 1);
  return { gross: sales * (1 + A.ekstra), costs: fuel + wear + p.dayCost * DAYS_PER_HOUR };   // leasing og renter trekkes hvert døgn
}
const net = p => { const h = hourly(p); return h.gross - h.costs; };
const best = (p, kind) => p.fleet.filter(u => p.model(u).kind === kind).sort((a, b) => p.model(b).size - p.model(a).size)[0];

// Alt som kan kjøpes akkurat nå, med pris og en funksjon som gjennomfører og en som angrer kjøpet.
function options(p, credit) {
  const out = [], worth = u => u.how === 'own' ? p.unitValue(u) : 0;   // en leaset maskin leveres tilbake uten oppgjør
  for (const u of UPGRADES) { const cost = p.price(u.id); if (cost !== undefined && !p.locked(u.id)) out.push({ name: `${u.name} ${p.level[u.id] + 1}`, cost, apply: () => p.level[u.id]++, undo: () => p.level[u.id]-- }); }
  // Hos forhandleren: en større maskin byttes inn mot den gamle av samme slag, andre maskiner kommer i tillegg.
  for (const m of MODELS) {
    if (p.rank < m.need) continue;
    const old = m.size == null ? null : best(p, m.kind), unit = { uid: 800 + MODELS.indexOf(m), model: m.id, how: 'own', cond: 1 };
    if (old) {
      const at = p.fleet.indexOf(old);
      const swap = (how, name, cost) => { const u = { ...unit, how }; out.push({ name, cost, apply: () => { p.fleet[at] = u; }, undo: () => { p.fleet[at] = old; } }); };
      if (p.model(old).size < m.size) { swap('own', m.name, m.price - worth(old)); if (credit) swap('lease', m.name + ' på leasing', p.startCost(m, 'lease') - worth(old)); }
      else if (old.model === m.id && old.how === 'lease') swap('own', m.name + ', kjøpt ut av leasingen', m.price);
    } else if (!p.fleet.some(u => u.model === m.id) && p.fleet.length < p.slots) {
      out.push({ name: m.name, cost: m.price, apply: () => p.fleet.push(unit), undo: () => p.fleet.pop() });
    }
  }
  SITES.forEach((s, i) => {
    const st = p.sites[i];
    if (st.stage === 0 && p.rank >= s.need && (!s.requires || p.has(s.requires))) out.push({ name: s.name, cost: s.cost, bonus: s.pay ?? 0, apply: () => { st.stage = 3; }, undo: () => { st.stage = 0; } });
    if (s.add && st.stage === 3 && st.tier < 3) out.push({ name: `${s.name} trinn ${st.tier + 1}`, cost: tierCost(s, st.tier + 1), apply: () => st.tier++, undo: () => st.tier-- });
  });
  return out;
}

export function simulate(hours = 40, credit = true) {
  const p = new Progress(), log = [], reached = [0, 0], xp = []; let last = 0;   // reached[n] er timen nivå n ble nådd, xp[i] poengene etter i minutter
  for (let min = 0; min < hours * 60; min++) {
    const h = hourly(p); p.earn(h.gross / 60); p.money -= h.costs / 60;
    xp.push(p.xp); while (reached.length <= p.rank) reached.push(min / 60);
    for (;;) {   // kjøp det billigste som øker nettoinntekten, så lenge det er råd
      const now = net(p), good = options(p, credit).filter(o => { o.apply(); const better = net(p) > now + 1 || o.bonus > 0; o.undo(); return better; }).sort((a, b) => a.cost - b.cost)[0];
      if (!good || good.cost > p.money) break;
      p.money -= good.cost; good.apply(); if (good.bonus) p.earn(good.bonus);
      log.push({ t: min / 60, gap: (min - last) / 60, name: good.name, cost: good.cost, level: p.rank, net: Math.round(net(p)) }); last = min;
    }
  }
  const left = options(p, credit).filter(o => { const now = net(p); o.apply(); const better = net(p) > now + 1; o.undo(); return better; });
  return { p, log, left, reached, xp, lastBuy: last / 60 };
}
