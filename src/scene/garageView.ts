import * as THREE from 'three';
import { getModel } from '../data/cars';
import type { Game } from '../sim/game';
import type { OwnedCar, PaintState } from '../sim/types';
import { createCarVisual, type CarVisual } from './carModel';
import { BAYS, buildGarage, PARKING, type GarageObjects } from './garage';
import { Lift } from './lift';
import type { Quality, Stage } from './stage';

interface Slot {
  pos: THREE.Vector3;
  rotY: number;
  lift?: Lift;
}

/** Bildet den Spielzustand in der 3D-Garage ab. */
export class GarageView {
  private garage: GarageObjects;
  readonly lift1 = new Lift(0xff7a1a);
  readonly lift2 = new Lift(0x8e8e93);
  private visuals = new Map<string, { v: CarVisual; slot: Slot; bounce: number }>();
  private mode: 'idle' | 'dyno' = 'idle';
  private dynoSpin = 0;
  private previewUid: string | null = null;
  onLiftMove?: (moving: boolean) => void;

  constructor(private stage: Stage, private game: Game) {
    this.garage = buildGarage(stage.scene, stage.quality);
    this.garage.setReflections(stage.quality === 'high', stage.renderer);
    this.lift1.group.position.copy(BAYS.lift1);
    this.lift2.group.position.copy(BAYS.lift2);
    stage.scene.add(this.lift1.group, this.lift2.group);
    this.lift1.onMoveChange = (m) => this.onLiftMove?.(m);
    this.lift2.onMoveChange = (m) => this.onLiftMove?.(m);
    stage.onFrame((dt, t) => this.update(dt, t));
    this.unsub = game.on('change', () => this.sync());
    this.sync();
  }

  private unsub: () => void;

  /** Anderes Spiel anzeigen (z. B. nach dem Startbildschirm) */
  setGame(game: Game) {
    this.unsub();
    for (const e of this.visuals.values()) e.v.dispose();
    this.visuals.clear();
    this.game = game;
    this.unsub = game.on('change', () => this.sync());
    this.sync();
  }

  setQuality(q: Quality) {
    this.garage.setReflections(q === 'high', this.stage.renderer);
  }

  /** Welche Autos stehen wo? Aktives Auto: Hebebühne 1 (bzw. Prüfstand), zweites: Hebebühne 2, Rest: Stellplätze. */
  sync() {
    const s = this.game.state;
    const g = this.garage;
    g.dyno.visible = this.game.hasUpgrade('dyno');
    g.booth.visible = this.game.hasUpgrade('paintBooth');
    g.scanner.visible = this.game.hasUpgrade('scanner');
    g.warehouse.visible = this.game.hasUpgrade('warehouse');
    g.showroom.visible = this.game.hasUpgrade('showroom');
    g.toolChests.forEach((c, i) => (c.visible = i <= s.upgrades.tools));
    this.lift2.group.visible = this.game.hasUpgrade('lift2');

    const active = this.game.activeCar;
    const others = s.cars.filter((c) => c !== active);
    const wanted = new Map<string, Slot>();
    if (active) {
      wanted.set(active.uid, this.mode === 'dyno' ? { pos: BAYS.dyno.clone(), rotY: -Math.PI / 2 } : { pos: BAYS.lift1.clone(), rotY: -Math.PI / 2, lift: this.lift1 });
    }
    let parkIdx = 0;
    for (const car of others) {
      if (this.game.hasUpgrade('lift2') && ![...wanted.values()].some((w) => w.lift === this.lift2)) {
        wanted.set(car.uid, { pos: BAYS.lift2.clone(), rotY: -Math.PI / 2, lift: this.lift2 });
        continue;
      }
      if (parkIdx >= PARKING.length) break;
      const p = PARKING[parkIdx++];
      wanted.set(car.uid, { pos: p.clone(), rotY: parkIdx > 4 ? Math.PI : Math.PI / 2 });
    }
    // Entfernen
    for (const [uid, entry] of this.visuals) {
      const car = s.cars.find((c) => c.uid === uid);
      if (!wanted.has(uid) || !car || car.modelId !== entry.v.modelId) {
        entry.v.dispose();
        this.visuals.delete(uid);
      }
    }
    // Hinzufügen / aktualisieren
    for (const [uid, slot] of wanted) {
      const car = s.cars.find((c) => c.uid === uid)!;
      let entry = this.visuals.get(uid);
      if (!entry) {
        const v = createCarVisual(car);
        this.stage.scene.add(v.root, v.shadow);
        entry = { v, slot, bounce: 0 };
        this.visuals.set(uid, entry);
      }
      entry.slot = slot;
      if (this.previewUid !== uid) entry.v.apply(car);
      entry.v.root.position.copy(slot.pos);
      entry.v.root.rotation.y = slot.rotY;
      entry.v.shadow.position.set(slot.pos.x, 0.006, slot.pos.z);
      entry.v.shadow.rotation.z = slot.rotY + Math.PI / 2;
    }
    if (this.mode === 'dyno' && active) this.alignRollers(active);
    if (!this.game.hasUpgrade('lift2')) this.lift2.target = 0;
    else if (![...wanted.values()].some((w) => w.lift === this.lift2)) this.lift2.target = 0;
    else if (this.lift2.target === 0) this.lift2.target = 1.1;
  }

  private alignRollers(car: OwnedCar) {
    const wb = getModel(car.modelId).body.wheelbase;
    const r = this.garage.dynoRollers;
    r[0].position.z = -wb / 2 - 0.2;
    r[1].position.z = -wb / 2 + 0.2;
    r[2].position.z = wb / 2 - 0.2;
    r[3].position.z = wb / 2 + 0.2;
  }

  /** Hebebühne 1 heben/senken */
  setLift(up: boolean) {
    this.lift1.target = up ? 1.55 : 0;
  }
  get liftUp() {
    return this.lift1.target > 0;
  }

  bounce(uid?: string) {
    const e = this.visuals.get(uid ?? this.game.state.activeCarUid ?? '');
    if (e) e.bounce = 1;
  }

  /* ---------------------------- Prüfstand ---------------------------- */
  enterDyno() {
    this.mode = 'dyno';
    this.lift1.target = 0;
    this.lift1.height = 0;
    this.sync();
    const p = BAYS.dyno;
    this.stage.flyTo(new THREE.Vector3(p.x + 4.2, 1.6, p.z + 3.6), new THREE.Vector3(p.x, 0.6, p.z));
  }
  exitDyno() {
    this.mode = 'idle';
    this.dynoSpin = 0;
    this.sync();
    this.focusActive();
  }
  /** Raddrehzahl in rad/s auf dem Prüfstand */
  setDynoSpin(rad: number) {
    this.dynoSpin = rad;
  }

  /* ---------------------------- Lack-Vorschau ---------------------------- */
  previewPaint(paint: Pick<PaintState, 'color' | 'finish' | 'wrap' | 'stripe'>) {
    const uid = this.game.state.activeCarUid;
    if (!uid) return;
    this.previewUid = uid;
    this.visuals.get(uid)?.v.previewPaint(paint);
  }
  endPreview() {
    const uid = this.previewUid;
    this.previewUid = null;
    const car = uid ? this.game.car(uid) : null;
    const e = uid ? this.visuals.get(uid) : null;
    if (car && e) e.v.previewPaint(car.paint);
  }

  /* ---------------------------- Kamera ---------------------------- */
  activePosition(): THREE.Vector3 {
    const uid = this.game.state.activeCarUid;
    const e = uid ? this.visuals.get(uid) : null;
    return e ? e.v.root.position.clone() : BAYS.lift1.clone();
  }

  focusActive() {
    const p = this.activePosition();
    const portrait = this.stage.camera.aspect < 0.8;
    const dist = portrait ? 8.5 : 7.2;
    this.stage.flyTo(new THREE.Vector3(p.x + dist * 0.75, 2.4, p.z + dist * 0.7), new THREE.Vector3(p.x, 0.75 + p.y, p.z));
  }

  photoAngles(): { name: string; pos: THREE.Vector3; target: THREE.Vector3 }[] {
    const p = this.activePosition();
    const t = new THREE.Vector3(p.x, p.y + 0.6, p.z);
    return [
      { name: 'Front ¾', pos: new THREE.Vector3(p.x + 3.6, p.y + 1.1, p.z + 4.2), target: t },
      { name: 'Heck ¾', pos: new THREE.Vector3(p.x - 3.4, p.y + 1.0, p.z - 3.9), target: t },
      { name: 'Seite', pos: new THREE.Vector3(p.x + 5.6, p.y + 0.8, p.z + 0.01), target: t },
      { name: 'Tief', pos: new THREE.Vector3(p.x + 2.6, p.y + 0.25, p.z + 3.1), target: new THREE.Vector3(p.x, p.y + 0.5, p.z) },
      { name: 'Felge', pos: new THREE.Vector3(p.x + 1.9, p.y + 0.45, p.z + 1.9), target: new THREE.Vector3(p.x + 0.85, p.y + 0.35, p.z + 1.3) },
      { name: 'Vogel', pos: new THREE.Vector3(p.x + 0.01, p.y + 6.5, p.z + 2.5), target: t },
    ];
  }

  /* ---------------------------- Frame ---------------------------- */
  private update(dt: number, t: number) {
    this.lift1.update(dt);
    this.lift2.update(dt);
    for (const r of this.garage.dynoRollers) r.rotation.x += this.dynoSpin * dt * 2;
    for (const [uid, e] of this.visuals) {
      const lift = e.slot.lift;
      let y = e.slot.pos.y + (lift ? lift.height : 0);
      if (e.bounce > 0) {
        e.bounce = Math.max(0, e.bounce - dt * 1.6);
        y += Math.sin((1 - e.bounce) * Math.PI * 5) * 0.03 * e.bounce;
      }
      if (this.mode === 'dyno' && uid === this.game.state.activeCarUid) {
        e.v.setWheelSpin(this.dynoSpin);
        y += Math.sin(t * 60) * 0.0015 * Math.min(1, this.dynoSpin / 50);
      } else e.v.setWheelSpin(0);
      e.v.root.position.y = y;
      const mat = e.v.shadow.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.9 * Math.max(0.15, 1 - (y - e.slot.pos.y) * 0.6);
      e.v.update(dt);
    }
  }
}
