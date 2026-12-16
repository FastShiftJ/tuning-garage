import type { Category, CategoryDef } from '../sim/types';

/**
 * Teilekatalog: 11 Kategorien × 4 Stufen (0 Serie, 1 Street, 2 Sport, 3 Race).
 * Preise sind Basispreise für einen Hot Hatch; sie werden mit SEGMENT_PRICE_MULT skaliert.
 * Stufe 0 (Serie) beschreibt das Original-Ersatzteil – sein Preis ist auch Basis für Reparaturen.
 */
export const PART_CATEGORIES: CategoryDef[] = [
  {
    id: 'engine',
    name: 'Motor',
    short: 'Motor',
    icon: 'M4 9h3l2-2h6l2 2h3v7h-3l-2 2H9l-2-2H4z M9 11h6',
    hiddenPossible: true,
    conditionWeight: 3,
    tiers: [
      { name: 'Serienmotor', description: 'Originaler Motor-Rumpf, neu abgedichtet.', price: 3200, hours: 6 },
      { name: 'Street-Software & Nockenwellen', description: 'Kennfeld-Optimierung, schärfere Nockenwellen.', price: 1900, hours: 3, powerMult: 1.08, redlineAdd: 200 },
      { name: 'Sport-Rumpf', description: 'Geschmiedete Kolben, Pleuel, Ventiltrieb.', price: 6200, hours: 7, powerMult: 1.17, redlineAdd: 500, massDelta: -4 },
      { name: 'Race-Motor', description: 'Vollständig aufgebauter Rennmotor, hochdrehend.', price: 15500, hours: 10, powerMult: 1.25, redlineAdd: 900, massDelta: -10, torqueLowEndMult: 0.92 },
    ],
  },
  {
    id: 'intake',
    name: 'Turbo / Ansaugung',
    short: 'Turbo',
    icon: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z M12 4v4 M20 12h-4',
    hiddenPossible: true,
    conditionWeight: 2,
    tiers: [
      { name: 'Serien-Ansaugung', description: 'Originaler Luftweg bzw. Serienlader.', price: 1100, hours: 2 },
      { name: 'Offener Luftfilter & LLK', description: 'Mehr Luft, kühlere Ansaugluft.', price: 900, hours: 1.5, powerMultNA: 1.04, powerMultTurbo: 1.08 },
      { name: 'Sport-Lader / Ansaugbrücke', description: 'Größerer Lader bzw. Einzeldrosselklappen.', price: 3600, hours: 4, powerMultNA: 1.1, powerMultTurbo: 1.17, boostShiftRpm: 300 },
      { name: 'Race-Turbokit', description: 'Großer Turbo. Bei Saugern: kompletter Turbo-Umbau.', price: 8800, hours: 8, powerMultNA: 1.3, powerMultTurbo: 1.34, boostShiftRpm: 900, convertsToTurbo: true },
    ],
  },
  {
    id: 'exhaust',
    name: 'Auspuff',
    short: 'Auspuff',
    icon: 'M3 14h10l3-3h5v6h-5l-3-3 M6 14v3',
    hiddenPossible: false,
    conditionWeight: 1,
    tiers: [
      { name: 'Serienanlage', description: 'Leise und zulassungsfreundlich.', price: 700, hours: 1.5 },
      { name: 'Street-Endschalldämpfer', description: 'Sportlicher Klang, Doppelendrohr.', price: 650, hours: 1, powerMult: 1.02, massDelta: -5 },
      { name: 'Sport-Komplettanlage', description: 'Edelstahl, größerer Querschnitt.', price: 1900, hours: 2, powerMult: 1.05, massDelta: -10 },
      { name: 'Race-Titananlage', description: 'Titan, Rennkat, sehr laut.', price: 4600, hours: 2.5, powerMult: 1.08, massDelta: -16 },
    ],
  },
  {
    id: 'transmission',
    name: 'Getriebe',
    short: 'Getriebe',
    icon: 'M6 5v14 M12 5v14 M18 5v7 M6 12h12',
    hiddenPossible: true,
    conditionWeight: 2,
    tiers: [
      { name: 'Seriengetriebe', description: 'Originalgetriebe und Kupplung.', price: 2200, hours: 5 },
      { name: 'Street-Kupplung', description: 'Verstärkte Kupplung, Kurzschaltung.', price: 1100, hours: 3, shiftTimeMult: 0.8, massDelta: -3 },
      { name: 'Sport-Sperrdifferenzial', description: 'Mechanische Sperre, schnellere Schaltwege.', price: 3200, hours: 4, shiftTimeMult: 0.65, gripAdd: 0.02, massDelta: -6 },
      { name: 'Race-Sequenziell', description: 'Sequenzielles Renngetriebe mit Sperre.', price: 11000, hours: 7, shiftTimeMult: 0.35, gripAdd: 0.04, massDelta: -14 },
    ],
  },
  {
    id: 'suspension',
    name: 'Fahrwerk',
    short: 'Fahrwerk',
    icon: 'M12 3v3 M8 6h8 M9 6l6 3l-6 3l6 3l-6 3 M8 18h8 M12 18v3',
    hiddenPossible: true,
    conditionWeight: 2,
    tiers: [
      { name: 'Serienfahrwerk', description: 'Originale Dämpfer und Federn.', price: 1300, hours: 3 },
      { name: 'Street-Tieferlegung', description: 'Sportfedern, −25 mm.', price: 900, hours: 2.5, gripAdd: 0.035, rideDrop: 0.025 },
      { name: 'Sport-Gewindefahrwerk', description: 'Höhen- und härteverstellbar, −45 mm.', price: 2600, hours: 3.5, gripAdd: 0.07, rideDrop: 0.045, massDelta: -4 },
      { name: 'Race-Fahrwerk', description: 'Mehrwege-Dämpfer, Uniball-Lager, −65 mm.', price: 6400, hours: 5, gripAdd: 0.11, rideDrop: 0.065, massDelta: -8 },
    ],
  },
  {
    id: 'brakes',
    name: 'Bremsen',
    short: 'Bremsen',
    icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M17 6l2-1',
    hiddenPossible: true,
    conditionWeight: 2,
    tiers: [
      { name: 'Serienbremse', description: 'Originale Scheiben und Beläge.', price: 650, hours: 1.5 },
      { name: 'Street-Beläge & Leitungen', description: 'Stahlflex, Performance-Beläge.', price: 600, hours: 1.5, brakeAdd: 0.04 },
      { name: 'Sport-Bremsanlage', description: '6-Kolben-Festsättel vorn, größere Scheiben.', price: 2400, hours: 2.5, brakeAdd: 0.08, massDelta: -2 },
      { name: 'Race-Carbon-Keramik', description: 'Fadingfrei und leicht.', price: 7800, hours: 3, brakeAdd: 0.12, massDelta: -14 },
    ],
  },
  {
    id: 'tires',
    name: 'Reifen',
    short: 'Reifen',
    icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z',
    hiddenPossible: false,
    conditionWeight: 1.5,
    tiers: [
      { name: 'Serienreifen', description: 'Ganzjahrestaugliche Allrounder.', price: 480, hours: 1 },
      { name: 'Street-UHP-Reifen', description: 'Ultra-High-Performance-Sommerreifen.', price: 720, hours: 1, gripAdd: 0.07 },
      { name: 'Sport-Semislicks', description: 'Straßenzugelassene Semislicks.', price: 1150, hours: 1, gripAdd: 0.13 },
      { name: 'Race-Slicks', description: 'Rennreifen – maximale Haftung.', price: 1900, hours: 1, gripAdd: 0.22 },
    ],
  },
  {
    id: 'wheels',
    name: 'Felgen',
    short: 'Felgen',
    icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 12l0-8 M12 12l7 4 M12 12l-7 4',
    hiddenPossible: false,
    conditionWeight: 0.8,
    tiers: [
      { name: 'Serienfelgen', description: 'Originale Leichtmetallfelgen.', price: 600, hours: 0.5 },
      { name: 'Street-Felgen (+1 Zoll)', description: 'Gegossen, breiter.', price: 1100, hours: 0.5, massDelta: -6, gripAdd: 0.01 },
      { name: 'Sport-Flowforming (+1 Zoll)', description: 'Leichter und steifer.', price: 2300, hours: 0.5, massDelta: -12, gripAdd: 0.02 },
      { name: 'Race-Schmiedefelgen (+2 Zoll)', description: 'Geschmiedet, Zentralverschluss-Look.', price: 4800, hours: 0.75, massDelta: -20, gripAdd: 0.03 },
    ],
  },
  {
    id: 'aero',
    name: 'Aerodynamik',
    short: 'Aero',
    icon: 'M3 15c4-1 8-5 18-6 M3 19h18 M14 9v4',
    hiddenPossible: false,
    conditionWeight: 0.5,
    tiers: [
      { name: 'Serien-Karosserie', description: 'Keine Anbauteile.', price: 400, hours: 1 },
      { name: 'Street-Lippe & Dachspoiler', description: 'Frontlippe und kleiner Heckspoiler.', price: 900, hours: 1.5, clAAdd: 0.12, cdADelta: 0.0 },
      { name: 'Sport-Bodykit & Ducktail', description: 'Splitter, Seitenschweller, Ducktail.', price: 2600, hours: 3, clAAdd: 0.3, cdADelta: 0.015 },
      { name: 'Race-GT-Flügel & Diffusor', description: 'Großer Heckflügel, Splitter, Diffusor.', price: 6200, hours: 4, clAAdd: 0.65, cdADelta: 0.05, massDelta: 8 },
    ],
  },
  {
    id: 'weight',
    name: 'Gewichtsreduktion',
    short: 'Gewicht',
    icon: 'M6 8h12l2 12H4z M9 8a3 3 0 0 1 6 0',
    hiddenPossible: false,
    conditionWeight: 0.3,
    tiers: [
      { name: 'Serienausstattung', description: 'Volle Ausstattung.', price: 0, hours: 0.5 },
      { name: 'Street-Leichtbau', description: 'Leichtbatterie, Reserverad raus.', price: 700, hours: 1.5, massMult: 0.975 },
      { name: 'Sport-Carbon-Haube', description: 'Carbon-Motorhaube, Schalensitze, Rücksitze raus.', price: 3200, hours: 3.5, massMult: 0.94 },
      { name: 'Race-Vollcarbon', description: 'Carbon-Teile, Lexan-Scheiben, Käfig statt Dämmung.', price: 9800, hours: 6, massMult: 0.88 },
    ],
  },
  {
    id: 'paint',
    name: 'Lack / Folierung',
    short: 'Lack',
    icon: 'M4 20l4-1l10-10l-3-3L5 16z M14 7l3 3 M19 3l2 2',
    hiddenPossible: false,
    conditionWeight: 1.5,
    tiers: [
      { name: 'Serienlack', description: 'Originalfarbe.', price: 1800, hours: 6, valueMult: 1.0 },
      { name: 'Folierung', description: 'Vollfolierung in Wunschfarbe.', price: 1600, hours: 4, valueMult: 1.02 },
      { name: 'Premium-Lackierung', description: 'Neuaufbau mit Mehrschicht-Klarlack.', price: 3400, hours: 7, valueMult: 1.05 },
      { name: 'Show-Lackierung', description: 'Spiegelglatter Showlack für Ausstellungen.', price: 6500, hours: 9, valueMult: 1.09 },
    ],
  },
];

export const CATEGORY_BY_ID = Object.fromEntries(PART_CATEGORIES.map((c) => [c.id, c])) as Record<Category, CategoryDef>;

/** Lack-Finishes mit Aufpreis-Faktor (auf den Stufenpreis) */
export const PAINT_FINISHES = [
  { id: 'gloss', name: 'Glanz', priceMult: 1.0 },
  { id: 'metallic', name: 'Metallic', priceMult: 1.15 },
  { id: 'pearl', name: 'Perleffekt', priceMult: 1.3 },
  { id: 'satin', name: 'Seidenmatt', priceMult: 1.2 },
  { id: 'matte', name: 'Matt', priceMult: 1.25 },
] as const;

export const PAINT_PRESETS = [
  '#ff7a1a', '#d01818', '#f2c300', '#2bb673', '#1e5aa8', '#0b3d91', '#5f2eea', '#e94b9a',
  '#f4f4f4', '#9aa0a6', '#4a4d52', '#111111', '#7a1f1f', '#c0a060', '#00a3a3', '#a6e22e',
];
