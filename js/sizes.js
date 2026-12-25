// Størrelsene maskinene finnes i. Modellene er tegnet i grunnstørrelsen (k = 1) og forstørres med k, mens fysikken får de virkelige målene.
// Spillreglene i progress.js og modellene i machines.js leser de samme tallene herfra.
// k: forstørrelse. mass: egenvekt i kilo. cap: skuffe i m³, eller det skjæret kan skyve. blade: skjærbredde i meter.
export const EXCAVATORS = [
  { type: '14 t', k: .82, mass: 14000, cap: .8 },
  { type: '21 t', k: 1, mass: 21000, cap: 1.8 },
  { type: '36 t', k: 1.2, mass: 36000, cap: 3.2 },
  { type: '70 t', k: 1.5, mass: 70000, cap: 6.5 },
];
// Dumperne: capK er hvor mye mer kassa tar enn de 10 m³ på den minste, heavy hvor mye tyngre og sterkere maskinen er.
// mass er egenvekten i kilo, omtrent som virkelige leddumpere i de klassene. heavy styrer bare drivstofforbruket.
export const TRUCKS = [{ type: 'A25', k: 1, capK: 1, heavy: 1, mass: 21500 }, { type: 'A40', k: 1.15, capK: 1.8, heavy: 1.65, mass: 30000 }, { type: 'A60', k: 1.3, capK: 2.8, heavy: 2.4, mass: 44000 }];
// heavy styrer drivstofforbruket. mass er egenvekten, omtrent som virkelige maskiner i de klassene.
export const DOZERS = [
  { type: 'D5', k: .85, heavy: .59, mass: 10000, blade: 3, cap: 3 },
  { type: 'D9', k: 1, heavy: 1, mass: 49000, blade: 4, cap: 5 },
  { type: 'D11', k: 1.35, heavy: 2.82, mass: 111000, blade: 5.5, cap: 11, ripper: true },
];
export const LOADERS = [
  { type: 'L60', k: .88, mass: 11000, cap: 2.5 },
  { type: 'L120', k: 1.08, mass: 20000, cap: 4.5 },
  { type: 'L220', k: 1.3, mass: 33000, cap: 7 },
];
