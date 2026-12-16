/**
 * Auftragsvorlagen. Die Zielwerte werden in sim/contracts.ts aus einem
 * Referenz-Build (alle Teile auf `tier`) berechnet und mit `slack` entschärft,
 * damit jeder Auftrag garantiert erfüllbar ist.
 */
export type ContractKind = 'deliverPower' | 'deliverLap' | 'deliverAccel' | 'customerService' | 'customerPower' | 'customerLap' | 'customerAccel';

export interface ContractTemplate {
  kind: ContractKind;
  type: 'deliver' | 'customer';
  minRepLevel: number;
  weight: number;
  titles: string[];
  texts: string[];
}

export const CONTRACT_TEMPLATES: ContractTemplate[] = [
  {
    kind: 'customerService',
    type: 'customer',
    minRepLevel: 1,
    weight: 3,
    titles: ['Großer Service', 'Wieder fit machen', 'TÜV-Vorbereitung'],
    texts: [
      'Mein {model} ist ziemlich runter. Bitte alles auf mindestens {cond} bringen.',
      'Der {model} muss durch die Hauptuntersuchung. Alle Bauteile mindestens {cond}.',
    ],
  },
  {
    kind: 'customerPower',
    type: 'customer',
    minRepLevel: 1,
    weight: 3,
    titles: ['Mehr Dampf', 'Leistungskur', 'Stage-Upgrade'],
    texts: [
      'Mein {model} braucht mehr Leistung: mindestens {power} PS, bitte.',
      'Ich will {power} PS aus meinem {model}. Der Rest ist mir egal.',
    ],
  },
  {
    kind: 'customerAccel',
    type: 'customer',
    minRepLevel: 2,
    weight: 2,
    titles: ['Ampelsprinter', 'Launch-Paket'],
    texts: ['Mein {model} soll in unter {accel} auf 100 km/h sein.', 'Unter {accel} von 0 auf 100 – schaffst du das mit meinem {model}?'],
  },
  {
    kind: 'customerLap',
    type: 'customer',
    minRepLevel: 3,
    weight: 2,
    titles: ['Trackday-Vorbereitung', 'Rundenjäger'],
    texts: ['Ich fahre nächsten Monat Trackday. Der {model} soll die Teststrecke unter {lap} schaffen.', 'Rundenzeit unter {lap} mit meinem {model}. Budget steht.'],
  },
  {
    kind: 'deliverPower',
    type: 'deliver',
    minRepLevel: 1,
    weight: 3,
    titles: ['Suche Leistung', 'PS-Monster gesucht', 'Kraftpaket gesucht'],
    texts: [
      'Suche ein Auto mit mindestens {power} PS in gutem Zustand (Ø ≥ {cond}). Zahle {reward}.',
      'Mindestens {power} PS, technisch top (Ø ≥ {cond}) – ich zahle {reward}.',
    ],
  },
  {
    kind: 'deliverAccel',
    type: 'deliver',
    minRepLevel: 2,
    weight: 2,
    titles: ['Sprinter gesucht', 'Schnell von der Ampel'],
    texts: ['Brauche ein Auto, das in unter {accel} auf 100 ist. Zustand Ø ≥ {cond}. Zahle {reward}.'],
  },
  {
    kind: 'deliverLap',
    type: 'deliver',
    minRepLevel: 3,
    weight: 2,
    titles: ['Track-Tool gesucht', 'Rundenzeit-Auftrag'],
    texts: ['Suche ein Auto, das die Teststrecke unter {lap} umrundet. Zustand Ø ≥ {cond}. Zahle {reward}.'],
  },
];

export const CLIENT_NAMES = [
  'Jonas K.', 'Mira S.', 'Deniz A.', 'Lena W.', 'Tobias R.', 'Aylin B.', 'Felix H.', 'Sara M.', 'Kenji T.', 'Nina P.',
  'Marco V.', 'Elif Y.', 'Paul G.', 'Hannah L.', 'Ruben D.', 'Yuki O.', 'Clara F.', 'Leon N.', 'Ida Z.', 'Samir E.',
  'Racing Team Nordkurve', 'Autohaus Brandt', 'Trackday-Club Süd', 'Filmproduktion Blende 8', 'Kurierdienst Blitz',
];

export const SELLER_NAMES = {
  private: ['Privatverkauf', 'Rentnerfahrzeug', 'Erbstück', 'Student muss verkaufen', 'Zweitwagen', 'Scheunenfund'],
  dealer: ['Autohandel Ost', 'Gebrauchtwagen König', 'Car Center Hafen', 'Autoparadies West'],
  auction: ['Versteigerung Leasingrückläufer', 'Insolvenzmasse', 'Online-Auktion', 'Behördenauktion'],
};

export const LISTING_NOTES = [
  'Läuft und fährt.',
  'Scheckheft teilweise vorhanden.',
  'Unfallfrei laut Verkäufer.',
  'Ölwechsel neu (angeblich).',
  'Bastlerfahrzeug, ohne Gewähr.',
  'Garagenwagen, Nichtraucher.',
  'Kleine Mängel, siehe Bilder.',
  'Muss weg, Preis verhandelbar.',
  'Zahnriemen gemacht (Beleg fehlt).',
  'Sportlich gefahren, aber gepflegt.',
];
