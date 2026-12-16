import { BALANCE } from '../data/balance';
import { CARS, getModel } from '../data/cars';
import { LISTING_NOTES, SELLER_NAMES } from '../data/contracts';
import { PART_CATEGORIES } from '../data/parts';
import { carValue, roundPrice } from './economy';
import { clamp, Rng } from './rng';
import type { Category, Listing, OwnedCar, PartState, Tier } from './types';
import { CATEGORIES } from './types';

export interface CarGenOptions {
  hiddenChance: number;
  tunedChance: number;
  wearBias: number; // >1 = verschlissener
}

/** Erzeugt ein gebrauchtes Fahrzeug mit realistisch verteilten Bauteilzuständen. */
export function generateCar(rng: Rng, uid: string, modelId: string, day: number, opts: CarGenOptions): OwnedCar {
  const m = getModel(modelId);
  const year = rng.int(m.yearRange[0], m.yearRange[1]);
  const age = Math.max(1, BALANCE.currentYear - year);
  const mileageKm = Math.round(clamp(age * rng.range(6000, 19000), 3000, 380000) / 100) * 100;
  const wear = clamp((mileageKm / 260000) * opts.wearBias, 0, 1);

  const parts = {} as Record<Category, PartState>;
  for (const def of PART_CATEGORIES) {
    let c = 1 - wear * rng.range(0.35, 1.0) - rng.range(0, 0.22);
    if (def.id === 'tires') c = rng.range(0.1, 0.95);
    if (def.id === 'paint') c = clamp(1 - age * rng.range(0.015, 0.05) - rng.range(0, 0.25), 0.15, 1);
    if (def.id === 'weight') c = 1;
    if (def.id === 'aero') c = rng.range(0.7, 1);
    parts[def.id] = { tier: 0, condition: clamp(c, 0.06, 1), hidden: 0 };
  }
  // Ein offensichtliches Problemteil
  if (rng.chance(0.4)) {
    const cat = rng.pick(CATEGORIES.filter((c) => c !== 'weight' && c !== 'aero'));
    parts[cat].condition = rng.range(0.08, 0.35);
  }
  // Verdeckte Schäden: tatsächlicher Zustand schlecht, angezeigt gut
  if (rng.chance(opts.hiddenChance)) {
    const candidates = PART_CATEGORIES.filter((d) => d.hiddenPossible).map((d) => d.id);
    const count = rng.chance(0.3) ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const cat = rng.pick(candidates);
      const real = rng.range(0.05, 0.3);
      const shown = rng.range(0.62, 0.9);
      parts[cat].condition = real;
      parts[cat].hidden = Math.max(0, shown - real);
    }
  }
  // Vorgetunte Fahrzeuge
  if (rng.chance(opts.tunedChance)) {
    const tunable: Category[] = ['exhaust', 'intake', 'suspension', 'wheels', 'aero', 'tires', 'engine'];
    const n = rng.int(1, 3);
    for (let i = 0; i < n; i++) {
      const cat = rng.pick(tunable);
      parts[cat].tier = rng.int(1, 2) as Tier;
    }
  }
  return {
    uid,
    modelId,
    year,
    mileageKm,
    paint: { color: rng.pick(m.defaultColors), finish: rng.chance(0.5) ? 'metallic' : 'gloss', wrap: false, stripe: null },
    parts,
    diagnosed: false,
    owner: 'player',
    purchasePrice: 0,
    invested: 0,
    acquiredDay: day,
  };
}

export function unlockedModels(level: number) {
  return CARS.filter((c) => c.repLevelRequired <= level);
}

export function generateListing(rng: Rng, id: string, day: number, level: number): Listing {
  const models = unlockedModels(level);
  // Günstige Modelle häufiger, neu freigeschaltete aber gut sichtbar
  const model = rng.weighted(models, (m) => 1 / Math.sqrt(m.newPrice / 15000) + (m.repLevelRequired === level ? 0.6 : 0));
  const sellerType = rng.weighted(['private', 'dealer', 'auction'] as const, (t) => (t === 'private' ? 5 : t === 'dealer' ? 3 : 2));
  const hiddenMult = sellerType === 'auction' ? 1.6 : sellerType === 'dealer' ? 0.6 : 1;
  const car = generateCar(rng, `c${id}`, model.id, day, {
    hiddenChance: BALANCE.hiddenDamageChance * hiddenMult,
    tunedChance: BALANCE.tunedListingChance,
    wearBias: sellerType === 'auction' ? 1.25 : 1,
  });
  const sellerMult = sellerType === 'dealer' ? 1.1 : sellerType === 'auction' ? 0.82 : 1;
  const price = roundPrice(carValue(car, true) * rng.range(BALANCE.marketPriceMin, BALANCE.marketPriceMax) * sellerMult);
  return {
    id,
    car,
    price: Math.max(500, price),
    seller: rng.pick(SELLER_NAMES[sellerType]),
    sellerType,
    note: rng.pick(LISTING_NOTES),
    expiresDay: day + rng.int(BALANCE.marketListingDays[0], BALANCE.marketListingDays[1]),
    inspected: false,
  };
}

export function marketSize(level: number): number {
  return BALANCE.marketBaseSize + Math.floor(level / 2);
}
