/**
 * Balancing-Check: gibt für jedes Modell Serien- und Voll-Race-Werte aus
 * und spielt einige Markt-/Auftragsgenerierungen durch.  Aufruf: npm run simcheck
 */
import { CARS } from '../src/data/cars';
import { perf } from '../src/sim/cache';
import { peakTorque } from '../src/sim/dyno';
import { carValue, formatMoney } from '../src/sim/economy';
import { Game } from '../src/sim/game';
import { formatLap, getTrack } from '../src/sim/performance';
import type { OwnedCar, Tier } from '../src/sim/types';
import { CATEGORIES } from '../src/sim/types';

function build(modelId: string, tier: Tier): OwnedCar {
  const parts = Object.fromEntries(CATEGORIES.map((c) => [c, { tier: c === 'paint' ? 0 : tier, condition: 1, hidden: 0 }])) as OwnedCar['parts'];
  return { uid: 'x', modelId, year: 2015, mileageKm: 80000, paint: { color: '#fff', finish: 'gloss', wrap: false, stripe: null }, parts, diagnosed: true, owner: 'player', purchasePrice: 0, invested: 0, acquiredDay: 1 };
}

console.log(`Strecke: ${getTrack().length.toFixed(0)} m`);
console.log('Modell'.padEnd(22), 'Stufe', 'PS'.padStart(5), 'Nm'.padStart(5), 'kg'.padStart(6), '0-100'.padStart(6), 'Vmax'.padStart(5), 'Runde'.padStart(8), 'Wert'.padStart(10));
for (const m of CARS) {
  for (const t of [0, 1, 2, 3] as Tier[]) {
    const car = build(m.id, t);
    const s = perf.stats(car);
    const a = perf.accel(car);
    const l = perf.lap(car);
    console.log(`${m.brand} ${m.name}`.padEnd(22), String(t).padStart(5), s.powerPS.toFixed(0).padStart(5), peakTorque(s).nm.toFixed(0).padStart(5), s.massKg.toFixed(0).padStart(6), a.t0100.toFixed(2).padStart(6), a.topSpeedKmh.toFixed(0).padStart(5), formatLap(l.time).padStart(8), formatMoney(carValue(car)).padStart(10));
  }
}

const g = new Game(Game.newState(42));
for (let d = 0; d < 3; d++) g.endDay();
const flips: number[] = [];
console.log('\nMarkt Tag', g.state.day);
for (const l of g.state.market) console.log(' ', l.car.modelId.padEnd(10), l.car.year, String(l.car.mileageKm).padStart(7), 'km', formatMoney(l.price).padStart(10), 'Wert(real)', formatMoney(carValue(l.car)).padStart(10), l.sellerType);
console.log('\nAufträge');
for (const c of g.state.contracts) console.log(' ', c.type.padEnd(8), c.title.padEnd(24), formatMoney(c.reward).padStart(10), `+${c.repReward}`, '|', c.text);

console.log('\nFlip-Rechnung (Kauf → Komplettreparatur → Verkauf), Tag', g.state.day);
for (const l of g.state.market) {
  const car: OwnedCar = JSON.parse(JSON.stringify(l.car));
  for (const c of CATEGORIES) car.parts[c].hidden = 0;
  const rep = g.repairAllCost(car);
  for (const c of rep.cats) car.parts[c].condition = 1;
  const offer = g.saleOffer(car);
  console.log(' ', car.modelId.padEnd(10), 'Kauf', formatMoney(l.price).padStart(9), 'Rep', formatMoney(rep.cost).padStart(8), `${rep.hours.toFixed(1)}h`.padStart(6), 'Verkauf', formatMoney(offer).padStart(9), 'Gewinn', formatMoney(offer - l.price - rep.cost).padStart(9));
}

// Statistik über viele Angebote
const g2 = new Game(Game.newState(7));
g2.state.rep = 900;
let sum = 0, pos = 0, n = 0;
for (let d = 0; d < 60; d++) {
  g2.endDay();
  g2.state.money = 1e6;
  for (const l of g2.state.market) {
    const car: OwnedCar = JSON.parse(JSON.stringify(l.car));
    for (const c of CATEGORIES) car.parts[c].hidden = 0;
    const rep = g2.repairAllCost(car);
    for (const c of rep.cats) car.parts[c].condition = 1;
    const p = g2.saleOffer(car) - l.price - rep.cost;
    sum += p; n++; if (p > 0) pos++;
    flips.push(p);
  }
}
flips.sort((a, b) => a - b);
console.log(`\nFlip-Statistik: Ø ${formatMoney(sum / n)}, profitabel ${(100 * pos / n).toFixed(0)} %, Median ${formatMoney(flips[flips.length >> 1])}`);
