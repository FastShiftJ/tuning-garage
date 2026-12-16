/**
 * Teststrecke „Hafenring“: geschlossene Catmull-Rom-Kurve durch diese Kontrollpunkte (Meter).
 * Die Kurvenradien ergeben sich automatisch aus der Geometrie – zum Umbauen einfach Punkte verschieben.
 */
export const TRACK = {
  name: 'Hafenring',
  scale: 1.42,
  points: [
    [0, 0],
    [180, 0],
    [330, 4],
    [395, 40],
    [400, 105],
    [350, 135],
    [285, 150],
    [262, 200],
    [300, 245],
    [385, 262],
    [440, 310],
    [425, 375],
    [340, 395],
    [210, 392],
    [130, 360],
    [118, 300],
    [150, 250],
    [120, 205],
    [40, 190],
    [-30, 160],
    [-62, 100],
    [-55, 35],
  ] as [number, number][],
};
