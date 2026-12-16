import { getModel } from '../data/cars';
import { CATEGORY_BY_ID, PART_CATEGORIES } from '../data/parts';
import type { Aspiration, CarModelDef, Category, Drivetrain, OwnedCar, PartTierDef } from './types';
import { CATEGORIES } from './types';

export interface CarStats {
  powerPS: number;
  massKg: number;
  grip: number;
  cdA: number;
  clA: number;
  brake: number;
  shiftTime: number;
  redline: number;
  peakPowerRpm: number;
  peakTorqueRpm: number;
  idleRpm: number;
  boostShiftRpm: number;
  lowEndMult: number;
  aspiration: Aspiration;
  drivetrain: Drivetrain;
  frontWeight: number;
  gears: number;
  topSpeedDesignKmh: number;
  cylinders: number;
  rideDrop: number;
  avgCondition: number;
  minCondition: number;
  powerToWeight: number; // PS pro Tonne
}

function tierDef(car: OwnedCar, cat: Category): PartTierDef {
  return CATEGORY_BY_ID[cat].tiers[car.parts[cat].tier];
}

/** Zustand, wie ihn der Spieler sieht (vor Diagnose inkl. verdecktem Schaden). */
export function shownCondition(car: OwnedCar, cat: Category): number {
  const p = car.parts[cat];
  return Math.min(1, p.condition + p.hidden);
}

export function avgCondition(car: OwnedCar, shown = false): number {
  let sum = 0;
  let w = 0;
  for (const def of PART_CATEGORIES) {
    const c = shown ? shownCondition(car, def.id) : car.parts[def.id].condition;
    sum += c * def.conditionWeight;
    w += def.conditionWeight;
  }
  return sum / w;
}

export function minPartCondition(car: OwnedCar): number {
  return Math.min(...CATEGORIES.map((c) => car.parts[c].condition));
}

/** Kern-Formel: setzt Basiswerte, Teile-Modifikatoren und Bauteilzustand zu effektiven Fahrzeugwerten zusammen. */
export function computeStats(car: OwnedCar, model: CarModelDef = getModel(car.modelId)): CarStats {
  const e = model.engine;
  const cond = (c: Category) => car.parts[c].condition;

  const intake = tierDef(car, 'intake');
  const aspiration: Aspiration = e.aspiration === 'NA' && intake.convertsToTurbo ? 'turbo' : e.aspiration;
  const intakeMult = e.aspiration === 'NA' ? intake.powerMultNA ?? 1 : intake.powerMultTurbo ?? 1;

  let powerMult = intakeMult;
  let redlineAdd = 0;
  let massDelta = 0;
  let massMult = 1;
  let gripAdd = 0;
  let cdADelta = 0;
  let clAAdd = 0;
  let shiftMult = 1;
  let brakeAdd = 0;
  let rideDrop = 0;
  let boostShift = 0;
  let lowEnd = 1;

  for (const cat of CATEGORIES) {
    const t = tierDef(car, cat);
    if (cat !== 'intake') powerMult *= t.powerMult ?? 1;
    redlineAdd += t.redlineAdd ?? 0;
    massDelta += t.massDelta ?? 0;
    massMult *= t.massMult ?? 1;
    gripAdd += t.gripAdd ?? 0;
    cdADelta += t.cdADelta ?? 0;
    clAAdd += t.clAAdd ?? 0;
    shiftMult *= t.shiftTimeMult ?? 1;
    brakeAdd += t.brakeAdd ?? 0;
    rideDrop += t.rideDrop ?? 0;
    boostShift += t.boostShiftRpm ?? 0;
    lowEnd *= t.torqueLowEndMult ?? 1;
  }

  // Zustand: ein verschlissener Motor liefert spürbar weniger Leistung
  const conditionPower = (0.55 + 0.45 * cond('engine')) * (0.82 + 0.18 * cond('intake')) * (0.93 + 0.07 * cond('exhaust'));
  const powerPS = e.basePowerPS * powerMult * conditionPower;

  const massKg = (model.massKg + massDelta) * massMult;
  const grip = (model.tireGrip + gripAdd) * (0.7 + 0.3 * cond('tires')) * (0.88 + 0.12 * cond('suspension')) * (0.96 + 0.04 * cond('wheels'));
  const brake = Math.min(1.08, model.brakeFactor + brakeAdd) * (0.68 + 0.32 * cond('brakes'));
  const shiftTime = model.shiftTimeS * shiftMult * (1 + (1 - cond('transmission')) * 0.9);
  const clA = (model.clA + clAAdd) * (0.7 + 0.3 * cond('aero'));

  return {
    powerPS,
    massKg,
    grip,
    cdA: model.cdA + cdADelta,
    clA,
    brake,
    shiftTime,
    redline: e.redline + redlineAdd,
    peakPowerRpm: e.peakPowerRpm + redlineAdd * 0.8,
    peakTorqueRpm: e.peakTorqueRpm + (aspiration === 'turbo' && e.aspiration === 'NA' ? 1200 : 0),
    idleRpm: e.idleRpm,
    boostShiftRpm: boostShift,
    lowEndMult: lowEnd,
    aspiration,
    drivetrain: model.drivetrain,
    frontWeight: model.frontWeight,
    gears: model.gears,
    topSpeedDesignKmh: model.topSpeedKmh,
    cylinders: e.cylinders,
    rideDrop,
    avgCondition: avgCondition(car),
    minCondition: minPartCondition(car),
    powerToWeight: powerPS / (massKg / 1000),
  };
}

/** Stabiler Schlüssel für Caches (Teile + Zustände) */
export function carSignature(car: OwnedCar): string {
  return car.modelId + '|' + CATEGORIES.map((c) => `${car.parts[c].tier}${Math.round(car.parts[c].condition * 1000)}`).join(',');
}
