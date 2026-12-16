import { BALANCE } from '../data/balance';
import { getModel, SEGMENT_PRICE_MULT } from '../data/cars';
import { CATEGORY_BY_ID, PAINT_FINISHES, PART_CATEGORIES } from '../data/parts';
import { clamp } from './rng';
import type { Category, Finish, OwnedCar, Tier } from './types';
import { avgCondition } from './vehicle';

const B = BALANCE;

export function partPrice(modelId: string, cat: Category, tier: Tier, discount = 0): number {
  const m = getModel(modelId);
  const base = CATEGORY_BY_ID[cat].tiers[tier].price * SEGMENT_PRICE_MULT[m.segment];
  return Math.round((base * (1 - discount)) / 10) * 10;
}

export function paintPrice(modelId: string, tier: Tier, finish: Finish, discount = 0): number {
  const f = PAINT_FINISHES.find((p) => p.id === finish)?.priceMult ?? 1;
  return Math.round((partPrice(modelId, 'paint', tier, discount) * f) / 10) * 10;
}

/** Reparatur: Anteil des fehlenden Zustands × Preis des eingebauten Teils × Faktor */
export function repairCost(car: OwnedCar, cat: Category, discount = 0): number {
  const p = car.parts[cat];
  const base = Math.max(partPrice(car.modelId, cat, 0, discount), partPrice(car.modelId, cat, p.tier, discount) * 0.7);
  return Math.round(((1 - p.condition) * base * B.repairCostFactor) / 5) * 5;
}

export function ageFactor(year: number): number {
  const age = Math.max(0, B.currentYear - year);
  return Math.max(B.minAgeFactor, Math.pow(B.depreciationPerYear, age));
}

export function kmFactor(km: number): number {
  return clamp(1 - (km / B.kmForZeroValue) * (1 - B.minKmFactor), B.minKmFactor, 1);
}

/**
 * Marktwert eines Fahrzeugs.
 * Wert = Neupreis × Alter × Kilometer × Zustand × Lackqualität + Restwert der Tuningteile
 */
export function carValue(car: OwnedCar, shown = false): number {
  const m = getModel(car.modelId);
  const cond = avgCondition(car, shown);
  const condF = B.conditionValueBase + (1 - B.conditionValueBase) * cond;
  const paintMult = CATEGORY_BY_ID.paint.tiers[car.parts.paint.tier].valueMult ?? 1;
  let tuning = 0;
  for (const def of PART_CATEGORIES) {
    const p = car.parts[def.id];
    if (p.tier > 0 && def.id !== 'paint') {
      const c = shown ? Math.min(1, p.condition + p.hidden) : p.condition;
      tuning += partPrice(car.modelId, def.id, p.tier) * B.tunedPartResale * (0.4 + 0.6 * c);
    }
  }
  return Math.round(m.newPrice * ageFactor(car.year) * kmFactor(car.mileageKm) * condF * paintMult + tuning);
}

export function roundPrice(v: number): number {
  if (v < 2000) return Math.round(v / 50) * 50;
  if (v < 20000) return Math.round(v / 100) * 100;
  return Math.round(v / 500) * 500;
}

export function formatMoney(v: number): string {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);
}
