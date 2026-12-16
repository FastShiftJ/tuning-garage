export const CATEGORIES = [
  'engine',
  'intake',
  'exhaust',
  'transmission',
  'suspension',
  'brakes',
  'tires',
  'wheels',
  'aero',
  'weight',
  'paint',
] as const;
export type Category = (typeof CATEGORIES)[number];
export type Tier = 0 | 1 | 2 | 3;

export type Segment = 'compact' | 'hothatch' | 'roadster' | 'jdm' | 'rally' | 'sedan' | 'muscle' | 'gt';
export type Drivetrain = 'FWD' | 'RWD' | 'AWD';
export type Aspiration = 'NA' | 'turbo';
export type BodyStyle = 'hatch' | 'roadster' | 'coupe' | 'sedan' | 'muscle' | 'gt';
export type Finish = 'gloss' | 'metallic' | 'matte' | 'pearl' | 'satin';

export interface EngineDef {
  layout: string; // z. B. "R4", "V8"
  cylinders: number;
  displacementL: number;
  aspiration: Aspiration;
  basePowerPS: number;
  peakPowerRpm: number;
  peakTorqueRpm: number;
  redline: number;
  idleRpm: number;
}

export interface BodyDef {
  style: BodyStyle;
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  track: number;
  wheelInch: number;
  groundClearance: number;
}

export interface CarModelDef {
  id: string;
  brand: string;
  name: string;
  segment: Segment;
  description: string;
  repLevelRequired: number; // 1-basiert
  newPrice: number;
  yearRange: [number, number];
  engine: EngineDef;
  massKg: number;
  frontWeight: number; // Anteil Vorderachse 0..1
  drivetrain: Drivetrain;
  tireGrip: number; // µ der Serienreifen
  cdA: number; // Cd × Stirnfläche in m²
  clA: number; // Abtriebsbeiwert × Fläche (m²), Serie
  gears: number;
  topSpeedKmh: number; // Auslegungs-Vmax (bestimmt die Getriebeübersetzung)
  shiftTimeS: number;
  brakeFactor: number; // Serienbremse: Anteil des Reifenlimits, der nutzbar ist
  body: BodyDef;
  defaultColors: string[];
}

export interface PartTierDef {
  name: string;
  description: string;
  price: number; // Basispreis, wird mit dem Segment-Multiplikator skaliert
  hours: number;
  powerMult?: number;
  powerMultNA?: number; // nur für Saugmotoren (Ansaugung)
  powerMultTurbo?: number; // nur für Turbomotoren
  torqueLowEndMult?: number; // Drehmoment im unteren Drehzahlbereich
  redlineAdd?: number;
  boostShiftRpm?: number; // verschiebt den Ladedruckaufbau (Turbo-Loch)
  convertsToTurbo?: boolean;
  massDelta?: number; // kg absolut
  massMult?: number; // relativ
  gripAdd?: number;
  cdADelta?: number;
  clAAdd?: number;
  shiftTimeMult?: number;
  brakeAdd?: number;
  rideDrop?: number; // Meter
  valueMult?: number; // Einfluss auf Verkaufswert (Lack)
}

export interface CategoryDef {
  id: Category;
  name: string;
  short: string;
  icon: string; // SVG path
  hiddenPossible: boolean; // Schäden können versteckt sein
  conditionWeight: number; // Gewicht für Ø-Zustand und Wert
  tiers: [PartTierDef, PartTierDef, PartTierDef, PartTierDef];
}

export interface PartState {
  tier: Tier;
  condition: number; // 0..1 (tatsächlich)
  hidden: number; // verdeckter Schaden: angezeigter Zustand = condition + hidden (bis Diagnose)
}

export interface PaintState {
  color: string;
  finish: Finish;
  wrap: boolean;
  stripe: string | null;
}

export interface DynoResult {
  rpm: number[];
  powerPS: number[];
  torqueNm: number[];
  peakPS: number;
  peakPSRpm: number;
  peakNm: number;
  peakNmRpm: number;
  day: number;
}

export interface OwnedCar {
  uid: string;
  modelId: string;
  year: number;
  mileageKm: number;
  paint: PaintState;
  parts: Record<Category, PartState>;
  diagnosed: boolean;
  owner: 'player' | 'customer';
  contractId?: string;
  purchasePrice: number;
  invested: number;
  acquiredDay: number;
  baselineDyno?: DynoResult;
  lastDyno?: DynoResult;
  best0100?: number;
  bestLap?: number;
}

export interface Listing {
  id: string;
  car: OwnedCar;
  price: number;
  seller: string;
  sellerType: 'private' | 'dealer' | 'auction';
  note: string;
  expiresDay: number;
  inspected: boolean;
}

export interface Requirements {
  minPowerPS?: number;
  maxLapS?: number;
  max0100S?: number;
  minCondition?: number; // Ø-Zustand 0..1
  minTopSpeedKmh?: number;
  modelId?: string;
  segment?: Segment;
}

export interface Contract {
  id: string;
  type: 'deliver' | 'customer';
  client: string;
  title: string;
  text: string;
  req: Requirements;
  reward: number;
  repReward: number;
  offerExpiresDay: number;
  deadlineDay: number;
  durationDays: number;
  status: 'offer' | 'active' | 'done' | 'failed';
  customerCar?: OwnedCar;
  carUid?: string;
}

export type UpgradeId =
  | 'lift2'
  | 'dyno'
  | 'paintBooth'
  | 'tools'
  | 'storage'
  | 'warehouse'
  | 'scanner'
  | 'trackPass'
  | 'showroom';

export interface LogEntry {
  day: number;
  text: string;
  amount: number;
}

export interface GameState {
  version: number;
  seed: number;
  day: number;
  hoursUsed: number;
  money: number;
  rep: number;
  cars: OwnedCar[];
  activeCarUid: string | null;
  market: Listing[];
  contracts: Contract[];
  upgrades: Record<UpgradeId, number>;
  stats: { carsBought: number; carsSold: number; profit: number; contractsDone: number; partsInstalled: number };
  history: { day: number; money: number }[];
  log: LogEntry[];
  nextId: number;
  createdAt: number;
  savedAt: number;
  /** Fortschritt im Tutorial; fehlt bei alten Spielständen */
  tutorial?: TutorialState;
}

export interface TutorialState {
  /** Tutorial-Karte sichtbar */
  active: boolean;
  /** Begrüßung mit Spielziel wurde gezeigt */
  introSeen: boolean;
  /** Erledigte Schritte (Flags aus data/tutorial.ts) */
  flags: string[];
}
