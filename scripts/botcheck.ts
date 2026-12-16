/**
 * Balancing-Bot: spielt viele Partien mit einer einfachen, vernünftigen Strategie
 * und misst Fortschritt (Tage bis Level X), Kontostand und Pleiten.  Aufruf: npm run botcheck
 */
import { BALANCE } from '../src/data/balance';
import { CATEGORY_BY_ID } from '../src/data/parts';
import { UPGRADES } from '../src/data/upgrades';
import { perf } from '../src/sim/cache';
import { carValue, partPrice, repairCost } from '../src/sim/economy';
import { Game } from '../src/sim/game';
import type { Category, Contract, OwnedCar, Tier, UpgradeId } from '../src/sim/types';
import { CATEGORIES } from '../src/sim/types';

const DAYS = Number(process.env.DAYS ?? 90);
const SEEDS = Number(process.env.SEEDS ?? 40);
(BALANCE as { logLimit: number }).logLimit = 100000;
const VERBOSE = !!process.env.VERBOSE;

function clone<T>(x: T): T { return JSON.parse(JSON.stringify(x)); }

/** Erwarteter Gewinn eines Angebots nach Komplettreparatur (Bot kennt nur den angezeigten Zustand). */
function expectedFlip(g: Game, car: OwnedCar, price: number) {
  const c = clone(car);
  for (const k of CATEGORIES) { c.parts[k].condition = Math.min(1, c.parts[k].condition + c.parts[k].hidden); c.parts[k].hidden = 0; }
  const rep = g.repairAllCost(c);
  const hours = rep.hours;
  for (const k of rep.cats) c.parts[k].condition = 1;
  return { profit: g.saleOffer(c) - price - rep.cost, hours };
}

/** Teile für Leistungs-/Zeit-Aufträge: günstigstes Upgrade mit dem besten Effekt pro Euro, bis Ziel erfüllt. */
function workOnContract(g: Game, c: Contract, car: OwnedCar): void {
  for (let guard = 0; guard < 20; guard++) {
    const checks = g.contractCheck(c, car);
    if (checks.every((x) => x.ok)) return;
    const condFail = checks.find((x) => !x.ok && (x.label === 'Jedes Bauteil' || x.label === 'Ø-Zustand'));
    if (condFail) {
      const before = g.state.hoursUsed;
      g.repairAll(car.uid);
      if (g.state.hoursUsed === before) return;
      continue;
    }
    // Leistung/Zeit: bestes Teil pro Euro suchen
    let best: { cat: Category; tier: Tier; score: number } | null = null;
    const cats: Category[] = ['engine', 'intake', 'exhaust', 'transmission', 'tires', 'weight', 'suspension', 'brakes', 'wheels', 'aero'];
    const metric = (x: OwnedCar) => (c.req.minPowerPS ? -perf.stats(x).powerPS : c.req.max0100S ? perf.accel(x).t0100 : perf.lap(x).time);
    const cur = metric(car);
    for (const cat of cats) {
      const t = car.parts[cat].tier;
      if (t >= 3) continue;
      const nt = (t + 1) as Tier;
      const test = { ...car, parts: { ...car.parts, [cat]: { tier: nt, condition: 1, hidden: 0 } } };
      const gain = cur - metric(test);
      if (gain <= 1e-6) continue;
      const score = gain / partPrice(car.modelId, cat, nt);
      if (!best || score > best.score) best = { cat, tier: nt, score };
    }
    if (!best) return;
    const before = g.state.hoursUsed;
    g.installPart(car.uid, best.cat, best.tier);
    if (g.state.hoursUsed === before) return;
  }
}

/** Schätzt, was ein Auto kostet, bis es einen Lieferauftrag erfüllt (Reparatur + Teile), oder null. */
function planDeliver(g: Game, c: Contract, car0: OwnedCar): number | null {
  const car = clone(car0);
  for (const k of CATEGORIES) { car.parts[k].condition = Math.min(1, car.parts[k].condition + car.parts[k].hidden); car.parts[k].hidden = 0; }
  let cost = 0;
  const cats: Category[] = ['engine', 'intake', 'exhaust', 'transmission', 'tires', 'weight', 'suspension', 'brakes', 'wheels', 'aero'];
  const metric = (x: OwnedCar) => (c.req.minPowerPS ? -perf.stats(x).powerPS : c.req.max0100S ? perf.accel(x).t0100 : perf.lap(x).time);
  for (let guard = 0; guard < 25; guard++) {
    const checks = g.contractCheck(c, car);
    if (checks.every((x) => x.ok)) return cost;
    if (checks.some((x) => !x.ok && x.label === 'Ø-Zustand')) {
      const worst = CATEGORIES.reduce((a, b) => (car.parts[a].condition < car.parts[b].condition ? a : b));
      cost += repairCost(car, worst);
      car.parts[worst].condition = 1;
      continue;
    }
    const cur = metric(car);
    let best: { cat: Category; tier: Tier; score: number; price: number } | null = null;
    for (const cat of cats) {
      const t = car.parts[cat].tier;
      if (t >= 3) continue;
      const nt = (t + 1) as Tier;
      const test = { ...car, parts: { ...car.parts, [cat]: { tier: nt, condition: 1, hidden: 0 } } };
      const gain = cur - metric(test);
      if (gain <= 1e-6) continue;
      const price = partPrice(car.modelId, cat, nt);
      if (!best || gain / price > best.score) best = { cat, tier: nt, score: gain / price, price };
    }
    if (!best) return null;
    cost += best.price;
    car.parts[best.cat] = { tier: best.tier, condition: 1, hidden: 0 };
  }
  return null;
}
const margins: Record<string, number[]> = {};
function addM(k: string, v: number) { (margins[k] ??= []).push(v); }
const reserved = new Map<string, string>(); // contractId -> carUid
const flows = new Map<string, number>();
interface RunResult { levelDays: (number | null)[]; money: number[]; bankrupt: boolean; sold: number; contracts: number; failed: number; profit: number }

function play(seed: number): RunResult {
  const g = new Game(Game.newState(seed));
  g.on('toast', ({ text, kind }) => VERBOSE && kind !== 'error' && console.log(`  T${g.state.day} ${text}`));
  const levelDays: (number | null)[] = BALANCE.repLevels.map(() => null);
  levelDays[0] = 1;
  const money: number[] = [];
  let failed = 0;
  let bankrupt = false;
  for (let day = 1; day <= DAYS; day++) {
    const s = g.state;
    // 1) Aufträge bearbeiten / abgeben
    for (const c of g.activeContracts()) {
      if (c.type === 'customer') {
        const car = g.car(c.carUid!);
        if (!car) continue;
        if (!car.diagnosed) g.diagnose(car.uid);
        workOnContract(g, c, car);
        if (g.contractCheck(c, car).every((x) => x.ok)) { addM(`customer L${g.level}`, c.reward - car.invested); g.completeContract(c.id); }
      } else {
        const rc = reserved.get(c.id);
        const own = rc ? g.car(rc) : undefined;
        if (own) { if (!own.diagnosed) g.diagnose(own.uid); workOnContract(g, c, own); }
        const car = (own && g.contractCheck(c, own).every((k) => k.ok)) ? own : g.playerCars().find((x) => ![...reserved.values()].includes(x.uid) && g.contractCheck(c, x).every((k) => k.ok));
        if (car) { addM(`deliver L${g.level}`, c.reward - car.purchasePrice - car.invested); g.completeContract(c.id, car.uid); reserved.delete(c.id); }
      }
    }
    // 2) Eigene Autos: diagnostizieren, reparieren, verkaufen
    for (const car of [...g.playerCars()]) {
      if ([...reserved.values()].includes(car.uid)) continue;
      if (!car.diagnosed) g.diagnose(car.uid);
      const rep = g.repairAllCost(car);
      if (rep.cats.length) {
        // Lohnt die Reparatur? Sonst direkt verkaufen
        const c = clone(car);
        for (const k of rep.cats) c.parts[k].condition = 1;
        const worth = g.saleOffer(c) - g.saleOffer(car) > rep.cost;
        if (worth && g.state.money > rep.cost) g.repairAll(car.uid);
        else if (!worth || g.state.money < 0) g.sellCar(car.uid);
      } else g.sellCar(car.uid);
    }
    // 3) Aufträge annehmen: Service immer, Leistung wenn Budget reicht
    for (const c of s.contracts.filter((x) => x.status === 'offer')) {
      if (g.activeContracts().length >= BALANCE.maxActiveContracts) break;
      if (c.type === 'customer' && s.cars.length < g.capacity && c.reward < s.money * 1.5) g.acceptContract(c.id);
      else if (c.type === 'deliver' && s.cars.length < g.capacity) {
        let bestL: { id: string; margin: number; price: number } | null = null;
        for (const l of s.market) {
          const need = planDeliver(g, c, l.car);
          if (need === null) continue;
          const margin = c.reward - l.price - need;
          if (margin > 800 && l.price + need < s.money - 2000 && (!bestL || margin > bestL.margin)) bestL = { id: l.id, margin, price: l.price };
        }
        if (bestL) {
          const uid = s.market.find((l) => l.id === bestL!.id)!.car.uid;
          g.acceptContract(c.id);
          g.buyListing(bestL.id);
          const bought = g.playerCars().find((x) => x.uid === uid) ?? g.playerCars()[g.playerCars().length - 1];
          reserved.set(c.id, bought.uid);
        }
      }
    }
    // 4) Kaufen
    const cands = s.market.map((l) => ({ l, e: expectedFlip(g, l.car, l.price) })).filter((x) => x.e.profit > 300 && x.l.price < s.money - 3000).sort((a, b) => b.e.profit - a.e.profit);
    for (const { l } of cands) {
      if (s.cars.length >= g.capacity) break;
      if (l.price > 6000) g.inspectListing(l.id);
      const again = expectedFlip(g, l.car, l.price);
      if (again.profit > 300 && l.price < s.money - 3000) g.buyListing(l.id);
    }
    // 5) Ausbau: Werkzeug, Stellplätze, Hebebühne 2 wenn genug Polster
    const prio: UpgradeId[] = ['tools', 'lift2', 'storage', 'scanner', 'warehouse', 'showroom'];
    for (const id of prio) {
      const def = UPGRADES.find((u) => u.id === id)!;
      const next = def.levels[s.upgrades[id]];
      if (next && g.level >= next.repLevel && s.money > next.price * 2.5 + 10000) g.buyUpgrade(id);
    }
    const failsBefore = s.contracts.filter((c) => c.status === 'failed').length;
    g.endDay();
    failed += Math.max(0, g.state.contracts.filter((c) => c.status === 'failed').length - failsBefore);
    for (let i = 0; i < BALANCE.repLevels.length; i++) if (g.level >= i + 1 && levelDays[i] === null) levelDays[i] = g.state.day;
    if (day % 10 === 0) money.push(g.state.money);
    if (g.state.money < -5000 && !bankrupt) { bankrupt = true; if (process.env.WHY) console.log(JSON.stringify({money: g.state.money, cars: g.state.cars.map((c) => ({m: c.modelId, owner: c.owner ?? (c as any).customer, uid: c.uid, cond: CATEGORIES.map((k) => Math.round(c.parts[k].condition*100)).join(',')})), contracts: g.activeContracts().map((c) => ({type: c.type, req: c.req, reward: c.reward, dl: c.deadlineDay, car: c.carUid}))})); if (process.env.WHY) console.log(`seed ${seed} pleite T${g.state.day} Level ${g.level} Autos ${g.state.cars.length}`, g.state.log.slice(0, 14).map((l) => `${l.text} ${l.amount}`).join(' | ')); }
  }
  for (const l of g.state.log) {
    const key = l.text.split(/[ (:]/)[0];
    flows.set(key, (flows.get(key) ?? 0) + l.amount);
  }
  return { levelDays, money, bankrupt, sold: g.state.stats.carsSold, contracts: g.state.stats.contractsDone, failed, profit: g.state.stats.profit };
}

const results: RunResult[] = [];
for (let s = 1; s <= SEEDS; s++) results.push(play(s * 7919));
const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[a.length >> 1] : NaN; };
console.log(`Bot: ${SEEDS} Partien × ${DAYS} Tage`);
console.log('Level  erreicht  Median-Tag');
for (let i = 1; i < BALANCE.repLevels.length; i++) {
  const ds = results.map((r) => r.levelDays[i]).filter((d): d is number => d !== null);
  console.log(`  ${i + 1}     ${String(Math.round((100 * ds.length) / SEEDS)).padStart(3)} %    ${ds.length ? median(ds) : '–'}`);
}
console.log('Kontostand (Median) alle 10 Tage:', results[0].money.map((_, i) => Math.round(median(results.map((r) => r.money[i])) / 1000) + 'k').join('  '));
console.log(`Pleite: ${results.filter((r) => r.bankrupt).length}/${SEEDS} · verkauft Ø ${(results.reduce((a, r) => a + r.sold, 0) / SEEDS).toFixed(1)} · Aufträge Ø ${(results.reduce((a, r) => a + r.contracts, 0) / SEEDS).toFixed(1)} · gescheitert Ø ${(results.reduce((a, r) => a + r.failed, 0) / SEEDS).toFixed(1)} · Flip-Gewinn Ø ${Math.round(results.reduce((a, r) => a + r.profit, 0) / SEEDS)}`);
console.log('Ø-Marge je Auftrag (Belohnung − Ausgaben):');
for (const k of Object.keys(margins).sort()) { const a = margins[k]; console.log(k.padEnd(12), 'n', String(a.length).padStart(5), 'Ø-Marge', Math.round(a.reduce((x, y) => x + y, 0) / a.length)); }
if (process.env.FLOWS) console.log([...flows].sort((a, b) => a[1] - b[1]).map(([k, v]) => `${k}: ${Math.round(v / SEEDS)}`).join('\n'));
void carValue; void repairCost; void CATEGORY_BY_ID;
