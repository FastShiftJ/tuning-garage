# Tuning Garage

3D-Werkstatt-Simulation mit Tycoon-Elementen für **Fast-Shift_J Studios**.
Gebrauchtwagen kaufen, diagnostizieren, reparieren, tunen, auf Prüfstand und Teststrecke messen,
mit Gewinn verkaufen oder Kundenaufträge erledigen – und die Hinterhofwerkstatt zur High-End-Tuningschmiede ausbauen.

Rein statisch (Vite + TypeScript + Three.js), keine Server, keine Accounts. Spielstände liegen im `localStorage`.

## Entwicklung

```bash
npm install
npm run dev        # Dev-Server
npm run build      # Typecheck + Produktions-Build nach dist/
npm run preview    # Build lokal ansehen
npm run simcheck   # Balancing-Report (Leistung, 0–100, Rundenzeiten, Flip-Gewinne) in der Konsole
npm run botcheck   # Bot spielt 40 Partien × 90 Tage: Level-Tempo, Kontostand, Pleiten (dauert einige Minuten)
```

## Cloudflare Pages

- Build command: `npm run build`
- Build output directory: `dist`
- `public/_headers` setzt lange Cache-Zeiten für die gehashten Assets.
- `base: './'` – das Spiel funktioniert auch in einem Unterordner deiner Plattform.

## Projektstruktur

Siehe [ARCHITECTURE.md](ARCHITECTURE.md) für Datenmodell und Formeln.

| Ordner | Inhalt |
|---|---|
| `src/data/` | **Balancing**: Autos, Teile, Aufträge, Ausbau, Strecke, Wirtschaftskonstanten (`balance.ts`) |
| `src/sim/` | Spiellogik ohne DOM/Three.js: Fahrzeugwerte, Drehmomentkurve, 0–100- und Rundenzeit-Simulation, Markt, Aufträge, `Game` |
| `src/scene/` | Three.js: Garage, Hebebühne, prozedurale Autos (`CarVisual`), Renderer/Postprocessing |
| `src/ui/` | Oberfläche (Vanilla TS), Diagramme, Panels |
| `src/audio/` | Prozeduraler Motor-Sound und Werkzeuggeräusche (Web Audio) |
| `src/save/` | 3 Speicherplätze, Autosave, Einstellungen, Export/Import |

## Balancing anpassen

Alle Zahlen stehen in `src/data/`. Nach Änderungen `npm run simcheck` laufen lassen – das zeigt für jedes
Modell Serie/Street/Sport/Race-Werte und die durchschnittliche Gewinnspanne beim Fahrzeug-Flip.
`npm run botcheck` prüft die ganze Progression: Ab welchem Tag ein Bot welches Level erreicht, wie sich der
Kontostand entwickelt und ob Partien pleitegehen. Zielwerte (Bot spielt effizienter als Menschen):
Level 3 ≈ Tag 18, Level 5 ≈ Tag 45, Level 7 ≈ Tag 80, keine Pleiten.

## Eigene 3D-Modelle (GLTF)

`src/scene/carModel.ts` definiert die Schnittstelle `CarVisual` und den Adapter `GltfCar`.
Ein GLTF-Auto braucht diese Knotennamen (Fahrtrichtung +X, Boden bei y = 0):

`body`, `hood`, `hood_carbon`, `spoiler_0..3`, `exhaust_0..3`, `rim_0..3`, `wheel_FL|FR|RL|RR`.
Lackierte Teile bekommen das Material mit dem Namen `paint`. Laden per `GLTFLoader`, dann
`new GltfCar(modelId, gltf.scene)` statt `createCarVisual()` in `GarageView` verwenden.

## Steuerung

Maus/Touch: Kamera drehen, zoomen, verschieben · `1–0` Bereiche · `L` Hebebühne · `F` Kamera zentrieren · `H` Spielanleitung · `Esc` schließen.

Beim neuen Spiel erklärt ein Begrüßungsfenster das Ziel, danach führt ein Tutorial in 9 Schritten durch die erste Runde (Texte in `src/data/tutorial.ts`). Die Spielanleitung ist jederzeit über „Anleitung“ im Menü erreichbar.
