// Simulerer økonomien i 40 timer, slik GAME-DESIGN.md kapittel 9 beskriver: en spiller som tjener etter det firmaet eier,
// betaler driften og kjøper det billigste som øker inntekten. Testen passer på at det aldri går for lenge mellom kjøpene.
// Modellen er et regnestykke, ikke en gjennomspilling. Tallene i ANTAGELSER er det som bør sjekkes mot ekte spilling.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Progress, UPGRADES, SITES, VALUE, tierCost } from '../js/progress.js';

const ANTAGELSER = {
  virkningsgrad: .4,        // andel av tiden som faktisk går til lasting og kjøring. Resten er bytte av maskin, rygging og graving
  sekPerSkuff: 9,           // gravemaskinen, ett tak med skuffa
  sekPerLasterskuff: 11,    // hjullasteren, 3,5 m³ per tak
  kjoringSek: 115,          // tur og retur til mottaket med startmotoren
  tippOgSnuSek: 50,
  ekstra: .12,              // kontrakter, oppdrag og milepæler, som andel av salget
  literPerTime: 340,        // diesel for maskinen som er i bruk, ved 55 % pådrag
  slitasjePerTime: .02,     // tilstand tapt per time i bruk
};
const CAP = [1, 1.8, 2.8], THIRST = [1, 1.5, 2];

// Brutto inntekt og kostnader per time for firmaet slik det står nå.
function hourly(p) {
  const A = ANTAGELSER, size = p.value('dumper'), load = p.value('bed') * CAP[size];
  const dig = load / p.value('bucket') * A.sekPerSkuff / (p.value('hydraulics') / 100), scoop = p.level.loader ? load / 3.5 * A.sekPerLasterskuff : Infinity;
  const cycle = (Math.min(dig, scoop) + A.kjoringSek / (.6 + .4 * p.value('engine') / 100) + A.tippOgSnuSek) / A.virkningsgrad;
  const sales = 3600 / cycle * load * p.oreBase * (1 + p.value('deal') / 100);
  const fuel = A.literPerTime * p.value('fuel') * THIRST[size];
  const wear = VALUE.truck[size] * .2 * A.slitasjePerTime * (p.has('workshop') ? .5 : 1) * (p.has('hall') ? .6 : 1);
  return { gross: sales * (1 + A.ekstra), costs: fuel + wear };
}
const net = p => { const h = hourly(p); return h.gross - h.costs; };

// Alt som kan kjøpes akkurat nå, med pris og en funksjon som gjennomfører og en som angrer kjøpet.
function options(p) {
  const out = [];
  for (const u of UPGRADES) { const cost = p.price(u.id); if (cost !== undefined && !p.locked(u.id)) out.push({ name: `${u.name} ${p.level[u.id] + 1}`, cost, apply: () => p.level[u.id]++, undo: () => p.level[u.id]-- }); }
  SITES.forEach((s, i) => {
    const st = p.sites[i];
    if (st.stage === 0 && p.rank >= s.need && (!s.requires || p.has(s.requires))) out.push({ name: s.name, cost: s.cost, bonus: s.pay ?? 0, apply: () => { st.stage = 3; }, undo: () => { st.stage = 0; } });
    if (s.add && st.stage === 3 && st.tier < 3) out.push({ name: `${s.name} trinn ${st.tier + 1}`, cost: tierCost(s, st.tier + 1), apply: () => st.tier++, undo: () => st.tier-- });
  });
  return out;
}

function simulate(hours = 40) {
  const p = new Progress(), log = []; let last = 0;
  for (let min = 0; min < hours * 60; min++) {
    const h = hourly(p); p.earn(h.gross / 60); p.money -= h.costs / 60;
    for (;;) {   // kjøp det billigste som øker nettoinntekten, så lenge det er råd
      const now = net(p), good = options(p).filter(o => { o.apply(); const better = net(p) > now + 1 || o.bonus > 0; o.undo(); return better; }).sort((a, b) => a.cost - b.cost)[0];
      if (!good || good.cost > p.money) break;
      p.money -= good.cost; good.apply(); if (good.bonus) p.earn(good.bonus);
      log.push({ t: min / 60, gap: (min - last) / 60, name: good.name, cost: good.cost, level: p.rank, net: Math.round(net(p)) }); last = min;
    }
  }
  const left = options(p).filter(o => { const now = net(p); o.apply(); const better = net(p) > now + 1; o.undo(); return better; });
  return { p, log, left, lastBuy: last / 60 };
}

test('økonomien holder tempoet i 40 timer', () => {
  const { p, log, left } = simulate(40);
  const kr = n => Math.round(n).toLocaleString('nb-NO');
  console.log('time  nivå  pause   netto/time  kjøp');
  for (const e of log) console.log(`${e.t.toFixed(1).padStart(4)}  ${String(e.level).padStart(4)}  ${(e.gap * 60).toFixed(0).padStart(4)} m  ${kr(e.net).padStart(10)}  ${e.name} (${kr(e.cost)} kr)`);
  console.log(`Etter 40 timer: nivå ${p.rank}, ${kr(p.money)} kr på konto, ${left.length} inntektsgivende kjøp igjen.`);
  const early = Math.max(...log.filter(e => e.t <= 10).map(e => e.gap)), late = Math.max(...log.filter(e => e.t > 10).map(e => e.gap), 0);
  console.log(`Lengste pause mellom kjøp: ${(early * 60).toFixed(0)} min de første 10 timene, ${late.toFixed(1)} timer etterpå.`);
  assert.ok(early <= .75, `For lenge mellom kjøp tidlig: ${(early * 60).toFixed(0)} min`);
  assert.ok(late <= 3, `For lenge mellom kjøp senere: ${late.toFixed(1)} timer`);
  assert.ok(left.length > 0, 'Alt som øker inntekten er kjøpt før 40 timer');
});

test('gavene er små mot det som kan kjøpes', async () => {
  const { MISSIONS, GOALS } = await import('../js/progress.js');
  const sum = a => a.reduce((x, y) => x + y, 0);
  const gifts = sum(MISSIONS.map(m => m.pay)) + sum(GOALS.flatMap(g => g.pay)) + sum(SITES.map(s => s.pay ?? 0));
  const things = sum(UPGRADES.flatMap(u => u.cost)) + sum(SITES.map(s => s.cost)) + sum(SITES.filter(s => s.add).flatMap(s => [tierCost(s, 2), tierCost(s, 3)]));
  console.log(`Gaver: ${gifts.toLocaleString('nb-NO')} kr. Ting å kjøpe: ${things.toLocaleString('nb-NO')} kr.`);
  assert.ok(gifts < things * .05, 'Oppdrag og milepæler gir mer enn 5 % av det som kan kjøpes');
});
