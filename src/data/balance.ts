/**
 * Zentrale Balancing-Konstanten. Alles, was Wirtschaft, Zeit und Physik global
 * beeinflusst, steht hier – Werte ändern, Spiel neu laden, fertig.
 */
export const BALANCE = {
  startMoney: 22000,
  startRep: 0,
  logLimit: 80, // Einträge im Buchungsjournal
  currentYear: 2026,

  /** Arbeitszeit */
  hoursPerLift: 8,
  diagnosisHours: 1.5,
  dynoHours: 0.5,
  trackHours: 1,
  repairHourFactor: 0.8, // Reparaturzeit = Einbauzeit × (1 − Zustand) × Faktor + 0.25 h

  /** Laufende Kosten */
  baseRentPerDay: 90,

  /** Wert & Preise */
  depreciationPerYear: 0.9, // Wertverlust pro Jahr (multiplikativ)
  minAgeFactor: 0.28,
  kmForZeroValue: 420000, // Kilometerstand, bei dem der Kilometerfaktor auf das Minimum fällt
  minKmFactor: 0.4,
  conditionValueBase: 0.15, // Wert = … × (base + (1 − base) × Ø-Zustand)
  tunedPartResale: 0.55, // Anteil des Teilepreises, der beim Verkauf zurückkommt
  repairCostFactor: 0.22, // Reparatur = (1 − Zustand) × Serienteilpreis × Faktor
  laborRatePerHour: 0, // Arbeitszeit kostet dich keine Euros (nur Zeit) – Kundenaufträge rechnen sie ein
  saleBaseFactor: 0.95, // Händlerangebot = Wert × (Basis + Level-Bonus)
  saleLevelBonus: 0.012,
  saleNoise: 0.05,
  saleRepBase: 4, // Reputation pro Verkauf …
  saleRepPerEuro: 600, // … + 1 pro X € Gewinn …
  saleRepTopCondition: 5, // … + Bonus bei Ø-Zustand > 90 %
  marketPriceMin: 0.74,
  marketPriceMax: 1.08,
  inspectionBaseFee: 150,
  inspectionPriceShare: 0.01,
  trackRentalFee: 300,

  /** Markt */
  marketBaseSize: 5,
  marketListingDays: [2, 5] as [number, number],
  hiddenDamageChance: 0.32,
  tunedListingChance: 0.15,

  /** Aufträge */
  contractOffersBase: 3,
  maxActiveContracts: 3,
  contractOfferDays: 3,
  contractDeadlineDays: [4, 8] as [number, number],
  contractFailRepPenalty: 25,
  customerMarkup: 1.4, // Kundenauftrag: (günstigste Teile + Reparaturen) × Aufschlag …
  customerLaborRate: 85, // … + Arbeitsstunden × Stundensatz + 250 € Pauschale
  deliverCarMarkup: 1.12, // Lieferauftrag: Wert eines passenden Serienwagens × Aufschlag …
  deliverPartsMarkup: 1.35, // … + günstigste Teile × Aufschlag

  /** Reputation – Schwellen für Level 1..8 */
  repLevels: [0, 50, 150, 320, 540, 820, 1180, 1650],
  repLevelNames: [
    'Hinterhof-Schrauber',
    'Feierabend-Werkstatt',
    'Freie Werkstatt',
    'Tuning-Garage',
    'Performance-Shop',
    'Tuningschmiede',
    'High-End-Tuningschmiede',
    'Legende',
  ],

  /** Physik */
  physics: {
    g: 9.81,
    airDensity: 1.2,
    rollingResistance: 0.013,
    drivetrainEfficiency: 0.86,
    wheelRadiusM: 0.315,
    launchRpmFactor: 0.55, // Launch-Drehzahl als Anteil der Drehzahl bei Spitzenleistung
    driverMassKg: 75,
  },
} as const;

export const TIER_NAMES = ['Serie', 'Street', 'Sport', 'Race'] as const;
export const TIER_COLORS = ['#8e8e93', '#5ac8fa', '#bf5af2', '#ff7a1a'] as const;
