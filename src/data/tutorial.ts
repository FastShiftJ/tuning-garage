/**
 * Texte für Tutorial und Spielanleitung. Reine Konfiguration – Reihenfolge und Wortlaut
 * lassen sich hier ändern, ohne die UI-Logik anzufassen.
 */

/** Ereignisse, die ein Tutorial-Schritt abwartet (werden von ui/tutorial.ts gesetzt). */
export type TutorialFlag =
  | 'openCar'
  | 'diagnose'
  | 'repair'
  | 'install'
  | 'test'
  | 'openContracts'
  | 'endDay'
  | 'earn'
  | 'buy';

/** Bereich bzw. Schaltfläche, die hervorgehoben wird (data-id im Dock, data-tut im Panel). */
export interface TutorialStep {
  flag: TutorialFlag;
  title: string;
  text: string;
  /** Dock-Bereich, der pulsiert, solange er nicht offen ist */
  dock?: string;
  /** Schaltfläche im Panel bzw. in der Kopfleiste (Attribut data-tut) */
  target?: string;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    flag: 'openCar',
    title: 'Dein erstes Projekt',
    text: 'Auf der Hebebühne steht ein abgerockter Fiora Piccolo. Öffne den Bereich „Fahrzeug“, um ihn dir anzusehen.',
    dock: 'car',
  },
  {
    flag: 'diagnose',
    title: 'Diagnose',
    text: 'Gebrauchte Autos haben oft versteckte Schäden. Starte die Diagnose – sie zeigt den echten Zustand jedes Bauteils.',
    dock: 'car',
    target: 'diagnose',
  },
  {
    flag: 'repair',
    title: 'Reparieren',
    text: 'Rote und gelbe Balken sind verschlissene Teile. „Alles reparieren“ bringt sie auf 100 % – das steigert den Wert deutlich.',
    dock: 'car',
    target: 'repair',
  },
  {
    flag: 'install',
    title: 'Tunen',
    text: 'Tippe bei einer Kategorie auf „Teile“ und baue eine Street-Stufe ein – z. B. Felgen oder Auspuff. Änderungen siehst du direkt am Auto.',
    dock: 'car',
    target: 'parts',
  },
  {
    flag: 'test',
    title: 'Testen',
    text: 'Auf der Teststrecke misst du 0–100 km/h und die Rundenzeit. Kunden fordern solche Werte in ihren Aufträgen.',
    dock: 'track',
    target: 'track-start',
  },
  {
    flag: 'openContracts',
    title: 'Kundenaufträge',
    text: 'Hier warten Kunden: Sie wollen mehr PS, schnellere Zeiten oder eine Reparatur. Aufträge bringen Geld und vor allem Reputation.',
    dock: 'contracts',
  },
  {
    flag: 'endDay',
    title: 'Arbeitszeit',
    text: 'Jede Arbeit kostet Stunden – pro Tag hast du 8. Wenn sie aufgebraucht sind, beende den Tag. Dann kommen neue Angebote, und die Miete wird fällig.',
    target: 'endday',
  },
  {
    flag: 'earn',
    title: 'Geld verdienen',
    text: 'Verkaufe ein fertiges Auto (Bereich „Fahrzeug“ → Verkaufen) oder schließe einen Kundenauftrag ab. Jeder Gewinn bringt auch Reputation.',
    dock: 'car',
    target: 'sell',
  },
  {
    flag: 'buy',
    title: 'Das nächste Projekt',
    text: 'Auf dem Gebrauchtwagenmarkt findest du neue Projekte. Günstig kaufen, reparieren, mit Gewinn verkaufen – ein Gutachten schützt vor bösen Überraschungen.',
    dock: 'market',
    target: 'buy',
  },
];

export const TUTORIAL_GOAL =
  'Mach aus deiner Hinterhofwerkstatt eine High-End-Tuningschmiede: Sammle Reputation, bis du Level 8 „Legende“ erreichst.';

/** Abschnitte der Spielanleitung (Hilfe-Fenster). */
export const GUIDE_SECTIONS: { title: string; items: string[] }[] = [
  {
    title: 'Ziel',
    items: [
      TUTORIAL_GOAL,
      'Reputation bekommst du für abgeschlossene Aufträge und für Verkäufe mit Gewinn. Jedes Level schaltet neue Fahrzeugklassen, bessere Aufträge und Werkstatt-Ausbauten frei.',
      'Behalte dein Geld im Blick: Miete und Betriebskosten werden jeden Tag fällig. Rutschst du ins Minus, kostet das Dispozinsen.',
    ],
  },
  {
    title: 'Der Ablauf',
    items: [
      'Kaufen: Auf dem Gebrauchtwagenmarkt sind Zustandswerte nur Schätzungen. Ein Gutachten deckt versteckte Schäden vor dem Kauf auf.',
      'Diagnose: Auf der Hebebühne siehst du den echten Zustand aller Bauteile (0–100 %).',
      'Reparieren und Tunen: Verschlissene Teile reparieren, dann Teile in vier Stufen einbauen – Serie, Street, Sport, Race.',
      'Testen: Prüfstand (nach dem Ausbau) für PS- und Drehmomentkurven, Teststrecke für 0–100 km/h und Rundenzeit.',
      'Verkaufen oder liefern: Ein guter Zustand bringt den höchsten Preis. Tuningteile zahlen sich vor allem bei Aufträgen aus.',
    ],
  },
  {
    title: 'Aufträge',
    items: [
      'Kundenfahrzeug: Der Kunde bringt sein Auto, du erfüllst das Ziel (z. B. „mindestens 260 PS“) und bekommst die Belohnung. Teile und Reparaturen zahlst du vorher selbst.',
      'Fahrzeug liefern: Der Kunde nimmt jedes Auto, das die Werte erfüllt – ein günstiges Modell clever umgebaut bringt am meisten.',
      'Achte auf die Frist: Verpasste Aufträge kosten Reputation.',
    ],
  },
  {
    title: 'Werkstatt ausbauen',
    items: [
      'Besseres Werkzeug verkürzt jede Arbeit, eine zweite Hebebühne verdoppelt die Arbeitszeit pro Tag.',
      'Mehr Stellplätze, Prüfstand, Lackierkabine, Teilelager (Rabatt) und Showroom (höhere Verkaufspreise) kosten Geld und täglich Betriebskosten – kauf sie, wenn sich die Arbeit lohnt.',
    ],
  },
  {
    title: 'Tipps',
    items: [
      'Alte Kleinwagen bringen wenig Gewinn – sie eignen sich zum Lernen. Später lohnen sich Hot Hatches und JDM-Sportwagen.',
      'Repariere zuerst, was am schlechtesten ist: Das steigert den Wert am stärksten.',
      'Nimm nur so viele Aufträge an, wie du in der Frist schaffst.',
    ],
  },
];
