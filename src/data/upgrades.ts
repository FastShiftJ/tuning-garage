import type { UpgradeId } from '../sim/types';

export interface UpgradeLevel {
  price: number;
  repLevel: number; // benötigtes Reputationslevel (1-basiert)
  upkeep: number; // zusätzliche Kosten pro Tag
  effect: string;
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  description: string;
  icon: string;
  levels: UpgradeLevel[];
}

/** Werkstatt-Ausbau. Werte der Effekte werden in sim/game.ts über die Hilfsfunktionen unten gelesen. */
export const UPGRADES: UpgradeDef[] = [
  {
    id: 'scanner',
    name: 'Diagnose-Scanner',
    description: 'OBD-Tester und Endoskop: Diagnosen gehen deutlich schneller.',
    icon: 'M4 5h16v11H4z M8 20h8 M12 16v4 M7 12l3-3l2 2l4-4',
    levels: [{ price: 3500, repLevel: 1, upkeep: 5, effect: 'Diagnose 0,4 h statt 1,5 h' }],
  },
  {
    id: 'dyno',
    name: 'Leistungsprüfstand',
    description: 'Allrad-Rollenprüfstand mit Messrechner. Pflicht für ernsthaftes Tuning.',
    icon: 'M4 18h16 M6 18a3 3 0 0 1 6 0 M12 18a3 3 0 0 1 6 0 M4 13l5-5l4 3l7-6',
    levels: [{ price: 9000, repLevel: 1, upkeep: 25, effect: 'Leistungsmessung freigeschaltet' }],
  },
  {
    id: 'tools',
    name: 'Werkzeug',
    description: 'Druckluft, Akkuschrauber, Spezialwerkzeug: weniger Arbeitszeit für alles.',
    icon: 'M14 6a4 4 0 0 0-5 5l-6 6l3 3l6-6a4 4 0 0 0 5-5l-3 3l-3-3z',
    levels: [
      { price: 4500, repLevel: 1, upkeep: 5, effect: 'Arbeitszeit −15 %' },
      { price: 14000, repLevel: 3, upkeep: 15, effect: 'Arbeitszeit −30 %' },
      { price: 32000, repLevel: 5, upkeep: 30, effect: 'Arbeitszeit −45 %' },
    ],
  },
  {
    id: 'lift2',
    name: 'Zweite Hebebühne',
    description: 'Zweiter Arbeitsplatz inkl. Mechaniker: doppelte Arbeitszeit pro Tag.',
    icon: 'M5 4v16 M19 4v16 M5 12h14 M8 12v-3h8v3',
    levels: [{ price: 22000, repLevel: 2, upkeep: 160, effect: '+8 Arbeitsstunden pro Tag' }],
  },
  {
    id: 'storage',
    name: 'Stellplätze',
    description: 'Mehr Platz in der Halle und auf dem Hof.',
    icon: 'M3 20V9l9-5l9 5v11 M7 20v-6h10v6',
    levels: [
      { price: 6000, repLevel: 1, upkeep: 20, effect: '+2 Stellplätze' },
      { price: 15000, repLevel: 3, upkeep: 40, effect: '+2 Stellplätze' },
      { price: 30000, repLevel: 5, upkeep: 60, effect: '+3 Stellplätze' },
    ],
  },
  {
    id: 'paintBooth',
    name: 'Lackierkabine',
    description: 'Staubfreie Kabine mit Trocknung: Lackieren und Folieren im eigenen Haus.',
    icon: 'M4 20V8l8-4l8 4v12z M9 20v-6h6v6 M12 8v3',
    levels: [{ price: 14000, repLevel: 2, upkeep: 35, effect: 'Lack-Editor freigeschaltet' }],
  },
  {
    id: 'warehouse',
    name: 'Teile-Lager',
    description: 'Großabnahme beim Großhändler: Rabatt auf alle Teile.',
    icon: 'M3 7l9-4l9 4v10l-9 4l-9-4z M3 7l9 4l9-4 M12 11v10',
    levels: [
      { price: 10000, repLevel: 3, upkeep: 30, effect: '−8 % auf Teile' },
      { price: 26000, repLevel: 5, upkeep: 50, effect: '−16 % auf Teile' },
    ],
  },
  {
    id: 'trackPass',
    name: 'Streckenmitgliedschaft',
    description: 'Dauerhafte Nutzung der Teststrecke ohne Miete.',
    icon: 'M5 21V4 M5 4h12l-3 4l3 4H5',
    levels: [{ price: 12000, repLevel: 3, upkeep: 20, effect: 'Teststrecke kostenlos' }],
  },
  {
    id: 'showroom',
    name: 'Showroom',
    description: 'Verglaster Verkaufsraum mit Licht: Käufer zahlen mehr.',
    icon: 'M3 21h18 M5 21V9h14v12 M9 13h6 M12 3l7 6H5z',
    levels: [
      { price: 25000, repLevel: 4, upkeep: 60, effect: 'Verkaufspreise +6 %' },
      { price: 60000, repLevel: 6, upkeep: 120, effect: 'Verkaufspreise +12 %' },
    ],
  },
];

export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<UpgradeId, UpgradeDef>;

/** Effekt-Tabellen (Index = ausgebaute Stufe) */
export const UPGRADE_EFFECTS = {
  toolsHourMult: [1, 0.85, 0.7, 0.55],
  storageExtra: [0, 2, 4, 7],
  warehouseDiscount: [0, 0.08, 0.16],
  showroomBonus: [0, 0.06, 0.12],
  scannerDiagnosisHours: [1.5, 0.4],
  baseCarCapacity: 3,
};
