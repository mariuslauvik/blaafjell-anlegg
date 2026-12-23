// Tester økonomien med simulatoren i sim.mjs: tempoet mellom kjøp, tidslinjen for nivåene, gavene og kreditten.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Progress, UPGRADES, SITES, MODELS, RATE, DAYS_PER_HOUR, tierCost } from '../js/progress.js';
import { simulate } from './sim.mjs';

test('økonomien holder tempoet i 40 timer', () => {
  const { p, log, left, reached } = simulate(40);
  const kr = n => Math.round(n).toLocaleString('nb-NO');
  console.log('time  nivå  pause   netto/time  kjøp');
  for (const e of log) console.log(`${e.t.toFixed(1).padStart(4)}  ${String(e.level).padStart(4)}  ${(e.gap * 60).toFixed(0).padStart(4)} m  ${kr(e.net).padStart(10)}  ${e.name} (${kr(e.cost)} kr)`);
  console.log(`Etter 40 timer: nivå ${p.rank}, ${kr(p.money)} kr på konto, ${left.length} inntektsgivende kjøp igjen.`);
  const early = Math.max(...log.filter(e => e.t <= 10).map(e => e.gap)), late = Math.max(...log.filter(e => e.t > 10).map(e => e.gap), 0);
  console.log(`Lengste pause mellom kjøp: ${(early * 60).toFixed(0)} min de første 10 timene, ${late.toFixed(1)} timer etterpå.`);
  // En forsiktig spiller som aldri leaser, sitter lenger med den lille gravemaskinen. Det vises, men det er ikke kravet.
  const cash = simulate(40, false), slow = Math.max(...cash.log.filter(e => e.t <= 10).map(e => e.gap));
  console.log(`Uten leasing: ${(slow * 60).toFixed(0)} min mellom kjøp de første 10 timene, nivå ${cash.p.rank} etter 40 timer.`);
  console.log('Nivå nådd etter timer: ' + [2, 4, 6, 8, 10, 14, 17, 18, 22, 26, 30].map(n => `${n}: ${reached[n]?.toFixed(1) ?? 'ikke nådd'}`).join(', '));
  // Nivåene holder igjen maskinene, så pausene følger nivåene. Simulatoren teller bare kjøp som øker inntekten, så tank, skjær, vals og bulldoser kommer i tillegg.
  assert.ok(early <= 1.5, `For lenge mellom kjøp tidlig: ${(early * 60).toFixed(0)} min`);
  assert.ok(late <= 3, `For lenge mellom kjøp senere: ${late.toFixed(1)} timer`);
  assert.ok(log.at(-1).t >= 34, `Det siste kjøpet som øker inntekten kom allerede etter ${log.at(-1).t.toFixed(1)} timer`);
  // Tidslinjen i GAME-DESIGN.md kapittel 7: kontrakter med en gang, vals første dag, A40 dag 5 til 6, vaskeri dag 7 til 8, smelteverk dag 9 til 10, nivå 30 til slutt.
  const within = (n, a, b) => assert.ok(reached[n] >= a && reached[n] <= b, `Nivå ${n} kom etter ${reached[n]?.toFixed(1)} timer, ikke mellom ${a} og ${b}`);
  within(2, 0, 1); within(4, 1, 3); within(6, 3, 6); within(8, 6, 11); within(10, 9, 16); within(14, 16, 27); within(18, 21, 33); within(30, 33, 40);
});

test('gavene er små mot det som kan kjøpes', async () => {
  const { MISSIONS, GOALS } = await import('../js/progress.js');
  const sum = a => a.reduce((x, y) => x + y, 0);
  const gifts = sum(MISSIONS.map(m => m.pay)) + sum(GOALS.flatMap(g => g.pay)) + sum(SITES.map(s => s.pay ?? 0));
  const start = new Progress().fleet.map(u => u.model);   // startmaskinene er ikke noe å kjøpe
  const things = sum(UPGRADES.flatMap(u => u.cost)) + sum(MODELS.filter(m => !start.includes(m.id)).map(m => m.price)) + sum(SITES.map(s => s.cost)) + sum(SITES.filter(s => s.add).flatMap(s => [tierCost(s, 2), tierCost(s, 3)]));
  console.log(`Gaver: ${gifts.toLocaleString('nb-NO')} kr. Ting å kjøpe: ${things.toLocaleString('nb-NO')} kr.`);
  assert.ok(gifts < things * .05, 'Oppdrag og milepæler gir mer enn 5 % av det som kan kjøpes');
});

test('lån, leasing, leie og konkursvern henger sammen', () => {
  const p = new Progress(); p.rank = 30; p.money = 1e6;
  // Leie er dyrest per døgn, leasing billigere, og leasing lønner seg framfor leie etter noen timers bruk.
  assert.ok(RATE.rent > RATE.lease);
  const timer = RATE.leaseStart / ((RATE.rent - RATE.lease) * DAYS_PER_HOUR);
  assert.ok(timer > 2 && timer < 8, `Leasing lønner seg først etter ${timer.toFixed(1)} timer`);
  // Banken låner ut 40 % av det firmaet eier, og ikke mer.
  const cap = Math.floor((110000 + 140000 + 95000) * RATE.loanCap / 1000) * 1000;
  assert.equal(p.loanCap, cap);
  p.borrow(1e9); assert.equal(p.loan, cap); assert.equal(p.borrow(1000), 0);
  // Firmaet kan ikke selge sin siste dumper, og ikke fylle maskinparken over plassene.
  assert.ok(p.cantRelease(2));
  const roller = p.acquire('roller', 'own'), drill = p.acquire('drill', 'rent');
  assert.ok(roller && drill); assert.equal(p.slots, 8);
  while (p.fleet.length < p.slots) assert.ok(p.acquire('a25', 'lease'));   // fyller resten av plassene med leasede dumpere
  assert.equal(p.cantAcquire('grader', 'own'), 'Ingen ledig plass i maskinparken'); assert.equal(p.acquire('grader', 'own'), null);
  assert.equal(p.dayFee(drill), Math.round(380000 * RATE.rent));
  // Dypt i minus tar banken den nyeste maskinen firmaet eier, men aldri den siste av de tre nødvendige.
  p.money = -100000; assert.deepEqual(p.newDay(), [roller.uid]);
  assert.ok(p.fleet.some(u => u.model === 'ex14') && p.fleet.some(u => u.model === 'a25') && p.fleet.some(u => u.model === 'd4'));
});
