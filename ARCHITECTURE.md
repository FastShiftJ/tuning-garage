# Tuning Garage – Architektur & Datenmodell

## 1. Schichten

```
src/
├─ data/      Reine Konfiguration (Balancing). Keine Logik, keine Three.js-Imports.
│  ├─ balance.ts     Wirtschaft, Zeit, Reputation, Physik-Konstanten
│  ├─ cars.ts        8 fiktive Modelle (Motor, Gewicht, Grip, Aero, Getriebe, Karosserie-Maße)
│  ├─ parts.ts       11 Kategorien × 4 Stufen (Serie/Street/Sport/Race) mit Modifikatoren
│  ├─ contracts.ts   Auftrags-Vorlagen + Kundennamen
│  ├─ upgrades.ts    Werkstatt-Ausbau (Hebebühne 2, Prüfstand, Lackierkabine, Werkzeug …)
│  └─ track.ts       Teststrecke als Segmentliste (Geraden / Kurven mit Radius)
├─ sim/       Deterministische Spiellogik, ohne DOM/Three.js → testbar in Node
│  ├─ types.ts       GameState, OwnedCar, InstalledPart, Contract …
│  ├─ rng.ts         Seedbarer Zufall (mulberry32) – Markt reproduzierbar im Save
│  ├─ vehicle.ts     computeStats(car): effektive Leistung, Gewicht, Grip, Aero, Zustand
│  ├─ dyno.ts        Drehmomentkurve → Leistungskurve (PS = Nm · U/min / 7023)
│  ├─ performance.ts 0–100-Simulation (Zeitschritt) + Rundenzeit-Simulation (Punkt-Masse)
│  ├─ economy.ts     Fahrzeugwert, Teilepreise, Reparaturkosten, Verkaufsangebote
│  ├─ market.ts      Gebrauchtwagen-Angebote inkl. versteckter Schäden
│  ├─ contracts.ts   Auftragsgenerierung + Prüfung der Anforderungen
│  └─ game.ts        Game-Klasse: alle Aktionen (kaufen, diagnostizieren, einbauen …), Events
├─ scene/     Three.js-Darstellung, liest nur den State
│  ├─ stage.ts       Renderer, Composer (Bloom, Bokeh), Qualitätsstufen, Render-Loop
│  ├─ garage.ts      Halle, Betonboden mit Reflexion, Neonröhren, Werkzeugwand, Regale
│  ├─ lift.ts        2-Säulen-Hebebühne mit animierter Hubhöhe
│  ├─ carModel.ts    Prozedurales Low-Poly-Auto mit benannten Meshes (CarVisual)
│  ├─ materials.ts   Lack (MeshPhysicalMaterial + Clearcoat), Felgen, Reifen …
│  └─ textures.ts    Prozedurale Canvas-Texturen (Beton, Lochwand)
├─ ui/        DOM-Oberfläche (Vanilla TS, keine Framework-Abhängigkeit)
│  ├─ app.ts         Shell: Topbar, Dock, Panel-Routing, Toasts
│  ├─ panels/*.ts    Dashboard, Markt, Fahrzeug, Prüfstand, Strecke, Aufträge, Ausbau, Lack, Foto, Speichern
│  ├─ charts.ts      Canvas-Diagramme (Leistung/Drehmoment, Vorher/Nachher, Tooltip)
│  └─ styles.css     Liquid-Glass-Design, Bento-Grid, Mobile-Layout
├─ audio/     Web-Audio, vollständig prozedural (Motor, Turbo, Werkzeuge, UI)
└─ save/      localStorage (3 Slots + Autosave), Einstellungen, Export/Import (JSON-Datei)
```

Regeln: `sim/` importiert nur `data/`. `scene/` und `ui/` beobachten das `Game`
über ein Event-System (`game.on('change')`). Dadurch lässt sich Balancing in
`data/` ändern, ohne Code anzufassen, und die Simulation ist in Node testbar
(`npm run simcheck`).

## 2. Datenmodell

### CarModelDef (data/cars.ts)
| Feld | Bedeutung |
|---|---|
| `id, name, segment` | z. B. `kestrel`, „Vela Kestrel GTi“, `hothatch` |
| `repRequired` | Reputation-Level, ab dem das Modell im Markt erscheint |
| `newPrice` | Referenzwert (Serie, Zustand 100 %, 0 km) |
| `engine` | `layout, cylinders, displacementL, aspiration (NA/turbo), basePowerPS, peakPowerRpm, peakTorqueRpm, redline, idle` |
| `massKg, drivetrain, frontWeight` | Gewicht, FWD/RWD/AWD, Achslastverteilung |
| `tireGrip` | Serien-Reibwert µ |
| `cdA, liftCoeff` | Luftwiderstand (Cd·A in m²), Abtrieb |
| `gears, topSpeedKmh, shiftTimeS` | Getriebe |
| `body` | Maße & Karosseriestil für das prozedurale Modell |

### PartDef (data/parts.ts)
Pro Kategorie (`engine, intake, exhaust, transmission, suspension, brakes, tires,
wheels, aero, weight, paint`) vier Stufen `stock|street|sport|race` mit:
`powerMult, torqueMult, massDelta, gripAdd, cdADelta, downforceAdd, shiftTimeMult,
brakeMult, rideHeightDrop, price (Basis), hours (Arbeitszeit), visual`.
Der tatsächliche Preis = `price × segment.priceMult` (Klein-/Sportwagen).

### OwnedCar (sim/types.ts)
```ts
{ uid, modelId, mileageKm, year, color, finish, wrap,
  parts: Record<Category, { tier, condition, hiddenDamage, revealed }>,
  purchasePrice, invested, diagnosed, owner: 'player' | 'customer', contractId? }
```

### Leistungsformeln (sim/vehicle.ts, sim/performance.ts)
- **Leistung** `P = basePS × Π powerMult × f(Zustand Motor/Ansaugung/Auspuff)`,
  `f(c) = 0.55 + 0.45·c` (ein kaputter Motor liefert ~55 %).
- **Gewicht** `m = massKg + Σ massDelta`.
- **Grip** `µ = tireGrip + Σ gripAdd`, skaliert mit Reifen- und Fahrwerkszustand.
- **Beschleunigung** pro Zeitschritt (dt = 10 ms):
  `F = min(T(rpm)·i_gang·i_achs·η / r_rad, µ·m_antrieb·g) − ½ρ·cdA·v² − c_rr·m·g`,
  Schaltpausen = `shiftTime`.
- **Kurvengeschwindigkeit** `v = √(µ·g·R / (1 − µ·k_abtrieb·R/m))`.
- **Rundenzeit**: Vorwärts-/Rückwärts-Integration über die diskretisierte Strecke
  (Beschleunigungs- und Bremsgrenze), klassischer Punktmassen-Lap-Sim.

### Wirtschaft (sim/economy.ts)
- **Fahrzeugwert** = `newPrice × Alterfaktor × Kilometerfaktor × Zustandsfaktor + 55 % der Tuningteile`.
- **Marktpreis** = Wert (mit *geschätztem*, also ohne versteckte Schäden) × Zufall 0,8–1,1.
- **Reparatur** = `(1 − Zustand) × Teilewert × 0,45` + Arbeitszeit.
- **Verkauf**: Händlerangebot 85–105 % des Werts, + Reputationsbonus.
- **Tagesablauf**: Arbeitsstunden pro Tag (8 pro Hebebühne), Miete pro Tag, neuer Markt.

### Aufträge (sim/contracts.ts)
- `deliver`: „Auto mit ≥ 400 PS, Zustand Ø ≥ 70 %“ – du lieferst ein beliebiges eigenes Auto.
- `customer`: Kunde bringt sein Auto, Ziel z. B. „Rundenzeit < 1:20“; Budget = Lohn.
Belohnung: Geld + Reputation; Fristablauf kostet Reputation.

Die Belohnung richtet sich nach dem **günstigsten Weg zum Ziel** (`cheapestBuild`: schrittweise das Teil
mit dem besten Effekt pro Euro, „lazy greedy“). Bei Lieferaufträgen wird über alle freigeschalteten Modelle
gesucht, weil der Kunde jedes passende Auto nimmt. Aufschläge: `customerMarkup`, `customerLaborRate`,
`deliverCarMarkup`, `deliverPartsMarkup` in `data/balance.ts`.

### Balancing-Werkzeuge
- `npm run simcheck` – Tabellen für alle Modelle/Stufen, Markt- und Flip-Stichprobe.
- `npm run botcheck` – ein Bot spielt 40 Partien × 90 Tage (Flip, Kunden- und Lieferaufträge, Ausbau) und
  meldet Level-Tempo, Kontostand-Median, Pleiten und Margen je Auftragstyp/Level.
  Optionen: `SEEDS=20 DAYS=60`, `FLOWS=1` (Geldflüsse), `WHY=1` (Ursache bei Pleite), `VERBOSE=1`.

## 3. Meilensteine
1. Garage-Szene, ein Auto, Orbit-Kamera, Grund-UI
2. Datenmodell + Leistungsberechnung, Teiletausch mit sichtbaren Änderungen
3. Markt, Diagnose, Reparatur, Verkauf
4. Prüfstand (Kurven, Vorher/Nachher) + 0–100 + Teststrecke
5. Aufträge, Reputation, Werkstatt-Ausbau
6. Lack-Editor, Fotomodus (Bokeh), Sound, Mobile, Performance

## 4. GLTF-Austausch
`CarVisual` erwartet benannte Knoten: `body`, `hood`, `spoiler_*`, `wheel_FL|FR|RL|RR`
(jeweils mit `rim` + `tire`), `exhaust_tip_*`, `glass`, `lights_front`, `lights_rear`.
Ein GLTF mit diesen Namen kann per `CarVisual.fromGLTF()` eingesetzt werden; Lack wird auf
alle Meshes mit `userData.paint = true` (bzw. Materialname `paint`) angewendet.
