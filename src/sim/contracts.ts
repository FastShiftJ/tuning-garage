import { BALANCE } from '../data/balance';
import { getModel } from '../data/cars';
import { CLIENT_NAMES, CONTRACT_TEMPLATES, type ContractKind } from '../data/contracts';
import { CATEGORY_BY_ID } from '../data/parts';
import { perf } from './cache';
import { carValue, formatMoney, partPrice, repairCost, roundPrice } from './economy';
import { generateCar, unlockedModels } from './market';
import { formatLap } from './performance';
import type { Rng } from './rng';
import type { Category, Contract, OwnedCar, Requirements, Tier } from './types';
import { CATEGORIES } from './types';
import { minPartCondition } from './vehicle';

const KIND_CATS: Record<ContractKind, Category[]> = {
  deliverPower: ['engine', 'intake', 'exhaust'],
  customerPower: ['engine', 'intake', 'exhaust'],
  deliverAccel: ['engine', 'intake', 'exhaust', 'transmission', 'tires', 'weight'],
  customerAccel: ['engine', 'intake', 'exhaust', 'transmission', 'tires', 'weight'],
  deliverLap: ['engine', 'intake', 'exhaust', 'transmission', 'suspension', 'brakes', 'tires', 'wheels', 'aero', 'weight'],
  customerLap: ['engine', 'intake', 'exhaust', 'transmission', 'suspension', 'brakes', 'tires', 'wheels', 'aero', 'weight'],
  customerService: [],
};

/**
 * Günstigster Weg zum Ziel: wählt schrittweise das Teil mit dem besten Effekt pro Euro,
 * bis die Leistungsvorgabe erfüllt ist. Grundlage der Auftragsbelohnung, damit sie nicht
 * von einem überdimensionierten Referenz-Umbau ausgeht.
 */
function cheapestBuild(base: OwnedCar, req: Requirements): { cost: number; hours: number; reached: boolean } {
  const car: OwnedCar = JSON.parse(JSON.stringify(base));
  const metric = (x: OwnedCar) => (req.minPowerPS ? -perf.stats(x).powerPS : req.max0100S ? perf.accel(x).t0100 : req.maxLapS ? perf.lap(x).time : 0);
  const target = req.minPowerPS ? -req.minPowerPS : req.max0100S ?? req.maxLapS ?? 0;
  const cats: Category[] = ['engine', 'intake', 'exhaust', 'transmission', 'tires', 'weight', 'suspension', 'brakes', 'wheels', 'aero'];
  let cost = 0;
  let hours = 0;
  let cur = metric(car);
  // „Lazy Greedy“: Bewertungen werden nur für den aktuell besten Kandidaten neu gerechnet –
  // spart den Großteil der Rundenzeit-Simulationen, liefert praktisch dieselbe Auswahl.
  const scoreOf = (cat: Category) => {
    const t = car.parts[cat].tier;
    if (t >= 3) return null;
    const nt = (t + 1) as Tier;
    const test = { ...car, parts: { ...car.parts, [cat]: { tier: nt, condition: 1, hidden: 0 } } };
    const m = metric(test);
    const price = partPrice(base.modelId, cat, nt);
    return { cat, tier: nt, score: (cur - m) / price, price, m };
  };
  let queue = cats.map(scoreOf).filter((x): x is NonNullable<typeof x> => !!x);
  for (let guard = 0; guard < 60 && cur > target && queue.length; guard++) {
    queue.sort((x, y) => y.score - x.score);
    const top = scoreOf(queue[0].cat);
    if (!top || top.score <= 1e-9) { queue.shift(); continue; }
    if (queue.length > 1 && top.score < queue[1].score) { queue[0] = top; continue; }
    cost += top.price;
    hours += CATEGORY_BY_ID[top.cat].tiers[top.tier].hours;
    car.parts[top.cat] = { tier: top.tier, condition: 1, hidden: 0 };
    cur = top.m;
    const next = scoreOf(top.cat);
    queue = queue.slice(1);
    if (next) queue.push(next);
  }
  return { cost, hours, reached: metric(car) <= target };
}

function meets(car: OwnedCar, req: Requirements): boolean {
  if (req.minPowerPS && perf.stats(car).powerPS < req.minPowerPS) return false;
  if (req.max0100S && perf.accel(car).t0100 > req.max0100S) return false;
  if (req.maxLapS && perf.lap(car).time > req.maxLapS) return false;
  return true;
}

/** Referenzauto: alle relevanten Teile auf `tier`, Zustand 100 %. */
function referenceCar(base: OwnedCar, cats: Category[], tier: Tier): OwnedCar {
  const ref: OwnedCar = JSON.parse(JSON.stringify(base));
  for (const c of CATEGORIES) {
    ref.parts[c].condition = 1;
    ref.parts[c].hidden = 0;
  }
  for (const c of cats) ref.parts[c].tier = Math.max(ref.parts[c].tier, tier) as Tier;
  return ref;
}

function fill(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? k);
}

export function generateContract(rng: Rng, id: string, day: number, level: number): Contract {
  const templates = CONTRACT_TEMPLATES.filter((t) => t.minRepLevel <= level);
  const tpl = rng.weighted(templates, (t) => t.weight);
  const models = unlockedModels(level);
  const model = rng.pick(models);
  const maxTier = Math.min(3, 1 + Math.floor(level / 2));
  const tier = rng.int(1, maxTier) as Tier;
  const base = generateCar(rng, `k${id}`, model.id, day, { hiddenChance: 0.3, tunedChance: 0.05, wearBias: 1 });
  const cats = KIND_CATS[tpl.kind];
  const ref = referenceCar(base, cats, tier);
  const req: Requirements = {};
  const vars: Record<string, string> = { model: `${model.brand} ${model.name}` };

  const isLap = tpl.kind === 'customerLap' || tpl.kind === 'deliverLap';
  const isAccel = tpl.kind === 'customerAccel' || tpl.kind === 'deliverAccel';
  const isPower = tpl.kind === 'customerPower' || tpl.kind === 'deliverPower';
  if (isPower) {
    req.minPowerPS = Math.floor((perf.stats(ref).powerPS * 0.96) / 5) * 5;
    vars.power = String(req.minPowerPS);
  }
  if (isAccel) {
    req.max0100S = Math.ceil(perf.accel(ref).t0100 * 1.04 * 10) / 10;
    vars.accel = `${req.max0100S.toFixed(1).replace('.', ',')} s`;
  }
  if (isLap) {
    req.maxLapS = Math.ceil(perf.lap(ref).time * 1.015 * 2) / 2;
    vars.lap = formatLap(req.maxLapS).replace(/\.00$/, '');
  }

  // Kosten des günstigsten Umbaus (mit Teilen in 100 % Zustand) als Grundlage für die Belohnung
  const fresh: OwnedCar = JSON.parse(JSON.stringify(base));
  for (const c of CATEGORIES) fresh.parts[c] = { ...fresh.parts[c], condition: 1, hidden: 0 };
  const build = cheapestBuild(fresh, req);
  const partsCost = build.cost;
  let hours = build.hours;
  let reward = 0;
  let repReward = 0;
  let customerCar: OwnedCar | undefined;
  const duration = rng.int(BALANCE.contractDeadlineDays[0], BALANCE.contractDeadlineDays[1]) + (isLap ? 2 : 0);

  if (tpl.type === 'customer') {
    customerCar = base;
    customerCar.owner = 'customer';
    customerCar.contractId = id;
    let repairs = 0;
    const minCond = tpl.kind === 'customerService' ? rng.pick([0.7, 0.75, 0.8, 0.85]) : 0.5;
    req.minCondition = minCond;
    for (const c of CATEGORIES) {
      if (base.parts[c].condition < minCond) {
        repairs += repairCost(base, c);
        hours += CATEGORY_BY_ID[c].tiers[0].hours * 0.6;
      }
    }
    vars.cond = `${Math.round(minCond * 100)} %`;
    reward = roundPrice((partsCost + repairs) * BALANCE.customerMarkup + hours * BALANCE.customerLaborRate + 250);
    repReward = Math.round(10 + tier * 9 + (isLap ? 12 : isAccel ? 8 : isPower ? 5 : 0));
  } else {
    const minCond = rng.pick([0.65, 0.7, 0.75]);
    req.minCondition = minCond;
    vars.cond = `${Math.round(minCond * 100)} %`;
    // Der Kunde nimmt jedes passende Auto. Bewertet wird deshalb der günstigste Weg über alle
    // freigeschalteten Modelle: typischer Gebrauchter (Zustand knapp über Vorgabe) + günstigster Umbau.
    // Günstigste Modelle zuerst; sobald schon der Wagen allein teurer ist als die beste Lösung, abbrechen.
    const cands = models.map((m) => {
      const cand = referenceCar(base, [], 0);
      cand.modelId = m.id;
      cand.year = Math.round((m.yearRange[0] + m.yearRange[1]) / 2);
      for (const c of CATEGORIES) cand.parts[c] = { tier: 0, condition: Math.min(1, minCond + 0.1), hidden: 0 };
      return { cand, carCost: carValue(cand) * BALANCE.deliverCarMarkup };
    }).sort((a, b) => a.carCost - b.carCost);
    let cheapest = Infinity;
    for (const { cand, carCost } of cands) {
      if (carCost >= cheapest) break;
      const full: OwnedCar = JSON.parse(JSON.stringify(cand));
      for (const c of CATEGORIES) full.parts[c] = { tier: 3, condition: 1, hidden: 0 };
      if (!meets(full, req)) continue; // selbst voll aufgebaut zu langsam
      const fresh: OwnedCar = JSON.parse(JSON.stringify(cand));
      for (const c of CATEGORIES) fresh.parts[c].condition = 1;
      const b = cheapestBuild(fresh, req);
      if (!b.reached) continue;
      cheapest = Math.min(cheapest, carCost + b.cost * BALANCE.deliverPartsMarkup + b.hours * BALANCE.customerLaborRate);
    }
    if (!Number.isFinite(cheapest)) cheapest = carValue(base) * BALANCE.deliverCarMarkup + partsCost * BALANCE.deliverPartsMarkup + hours * BALANCE.customerLaborRate;
    reward = roundPrice(cheapest);
    vars.reward = formatMoney(reward);
    repReward = Math.round(18 + tier * 10 + (isLap ? 14 : isAccel ? 8 : 0));
  }
  vars.reward = formatMoney(reward);

  return {
    id,
    type: tpl.type,
    client: rng.pick(CLIENT_NAMES),
    title: rng.pick(tpl.titles),
    text: fill(rng.pick(tpl.texts), vars),
    req,
    reward,
    repReward,
    offerExpiresDay: day + BALANCE.contractOfferDays,
    deadlineDay: 0,
    durationDays: duration,
    status: 'offer',
    customerCar,
  };
}

export interface ReqCheck {
  label: string;
  target: string;
  actual: string;
  ok: boolean;
}

/** Prüft ein Fahrzeug gegen die Auftragsanforderungen (nutzt die tatsächlichen Werte). */
export function checkRequirements(car: OwnedCar, req: Requirements, isService: boolean): ReqCheck[] {
  const out: ReqCheck[] = [];
  const s = perf.stats(car);
  if (req.minPowerPS !== undefined) {
    out.push({ label: 'Leistung', target: `≥ ${req.minPowerPS} PS`, actual: `${Math.round(s.powerPS)} PS`, ok: s.powerPS >= req.minPowerPS });
  }
  if (req.max0100S !== undefined) {
    const a = perf.accel(car).t0100;
    out.push({ label: '0–100 km/h', target: `≤ ${req.max0100S.toFixed(1)} s`, actual: `${a.toFixed(2)} s`, ok: a <= req.max0100S });
  }
  if (req.maxLapS !== undefined) {
    const l = perf.lap(car).time;
    out.push({ label: 'Rundenzeit', target: `≤ ${formatLap(req.maxLapS)}`, actual: formatLap(l), ok: l <= req.maxLapS });
  }
  if (req.minCondition !== undefined) {
    if (isService) {
      const mc = minPartCondition(car);
      out.push({ label: 'Jedes Bauteil', target: `≥ ${Math.round(req.minCondition * 100)} %`, actual: `${Math.round(mc * 100)} %`, ok: mc >= req.minCondition - 1e-6 });
    } else {
      const ac = s.avgCondition;
      out.push({ label: 'Ø-Zustand', target: `≥ ${Math.round(req.minCondition * 100)} %`, actual: `${Math.round(ac * 100)} %`, ok: ac >= req.minCondition - 1e-6 });
    }
  }
  if (req.modelId) {
    const m = getModel(req.modelId);
    out.push({ label: 'Modell', target: m.name, actual: getModel(car.modelId).name, ok: car.modelId === req.modelId });
  }
  return out;
}
