import * as THREE from 'three';
import { getModel } from '../data/cars';
import type { BodyStyle, CarModelDef, OwnedCar, PaintState, Tier } from '../sim/types';
import { applyPaint, makePaintMaterial, sharedMaterials } from './materials';
import { shadowBlobTexture, tireSidewallTexture } from './textures';

/**
 * Gemeinsame Schnittstelle für prozedurale Autos und (später) GLTF-Modelle.
 * Benannte Knoten (GLTF-Konvention):
 *   body, hood, hood_carbon, glass, roof, spoiler_1..3, splitter_2..3, skirts, diffuser,
 *   exhaust_0..3, wheel_FL|FR|RL|RR (mit Kindern rim_*, tire, caliper), lights_front, lights_rear.
 * Lack wird auf alle Meshes mit Material-Namen „paint“ angewendet.
 */
export interface CarVisual {
  readonly modelId: string;
  readonly root: THREE.Group;
  readonly shadow: THREE.Mesh;
  readonly length: number;
  readonly width: number;
  apply(car: OwnedCar): void;
  previewPaint(paint: Pick<PaintState, 'color' | 'finish' | 'wrap' | 'stripe'>): void;
  setWheelSpin(radPerSec: number): void;
  update(dt: number): void;
  dispose(): void;
}

type UV = [number, number];
interface StyleProfile {
  top: UV[];
  cabin: UV[];
  cabinWidth: number;
}

/** Seitenprofile (u = 0 Heck … 1 Front, v = Anteil der Gesamthöhe) */
const PROFILES: Record<BodyStyle, StyleProfile> = {
  hatch: {
    top: [[0, 0.42], [0.006, 0.6], [0.04, 0.645], [0.64, 0.66], [0.9, 0.585], [0.985, 0.53], [1, 0.46]],
    cabin: [[0.02, 0.62], [0.055, 0.93], [0.12, 1], [0.5, 1], [0.665, 0.645]],
    cabinWidth: 0.8,
  },
  roadster: {
    top: [[0, 0.45], [0.01, 0.66], [0.06, 0.7], [0.55, 0.7], [0.9, 0.6], [0.985, 0.52], [1, 0.44]],
    cabin: [[0.3, 0.69], [0.37, 0.95], [0.43, 1], [0.54, 0.99], [0.6, 0.68]],
    cabinWidth: 0.84,
  },
  coupe: {
    top: [[0, 0.45], [0.01, 0.63], [0.05, 0.665], [0.6, 0.66], [0.9, 0.58], [0.985, 0.51], [1, 0.43]],
    cabin: [[0.12, 0.655], [0.3, 0.96], [0.4, 1], [0.56, 0.99], [0.645, 0.645]],
    cabinWidth: 0.8,
  },
  sedan: {
    top: [[0, 0.45], [0.01, 0.62], [0.04, 0.655], [0.62, 0.66], [0.9, 0.6], [0.985, 0.52], [1, 0.44]],
    cabin: [[0.17, 0.65], [0.27, 0.96], [0.35, 1], [0.58, 1], [0.67, 0.645]],
    cabinWidth: 0.8,
  },
  muscle: {
    top: [[0, 0.5], [0.01, 0.64], [0.04, 0.68], [0.55, 0.685], [0.95, 0.645], [0.995, 0.6], [1, 0.48]],
    cabin: [[0.18, 0.675], [0.32, 0.97], [0.39, 1], [0.5, 1], [0.585, 0.675]],
    cabinWidth: 0.78,
  },
  gt: {
    top: [[0, 0.5], [0.01, 0.68], [0.06, 0.72], [0.27, 0.7], [0.62, 0.56], [0.85, 0.49], [0.98, 0.41], [1, 0.34]],
    cabin: [[0.26, 0.69], [0.37, 0.97], [0.45, 1], [0.55, 0.97], [0.66, 0.54]],
    cabinWidth: 0.78,
  },
};

const RIM_INCH_ADD = [0, 1, 1, 2];

let blobTex: THREE.Texture | null = null;
let sidewallTex: THREE.Texture | null = null;

export class ProceduralCar implements CarVisual {
  readonly modelId: string;
  readonly root = new THREE.Group();
  readonly shadow: THREE.Mesh;
  readonly length: number;
  readonly width: number;

  private model: CarModelDef;
  private body = new THREE.Group();
  private paint: THREE.MeshPhysicalMaterial;
  private stripeMat: THREE.MeshPhysicalMaterial;
  private stripe = new THREE.Group();
  private hood!: THREE.Mesh;
  private hoodExtras = new THREE.Group();
  private aero: THREE.Group[] = [];
  private exhausts: THREE.Group[] = [];
  private wheels: { group: THREE.Group; spin: THREE.Group; rims: THREE.Group[]; caliper: THREE.Mesh; tire: THREE.Mesh }[] = [];
  private wheelSpin = 0;
  private geos: THREE.BufferGeometry[] = [];
  private lowerShape!: THREE.Shape;
  private roofShape!: THREE.Shape;
  private H: number;
  private L: number;
  private W: number;
  private yB: number;
  private tireR: number;
  private prof: StyleProfile;
  private lastKey = '';

  constructor(modelId: string, paint: PaintState) {
    this.modelId = modelId;
    this.model = getModel(modelId);
    const b = this.model.body;
    this.L = this.length = b.length;
    this.W = this.width = b.width;
    this.H = b.height;
    this.yB = b.groundClearance;
    this.tireR = b.wheelInch * 0.0127 + 0.1;
    this.prof = PROFILES[b.style];
    this.paint = makePaintMaterial(paint);
    this.stripeMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
    this.root.name = `car_${modelId}`;
    this.body.name = 'body_group';
    this.root.add(this.body);

    this.buildBody();
    this.buildDetails();
    this.buildAero();
    this.buildExhausts();
    this.buildWheels();

    blobTex ??= shadowBlobTexture();
    const blobGeo = this.geo(new THREE.PlaneGeometry(this.L * 1.25, this.W * 1.55));
    this.shadow = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.9 }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.rotation.z = Math.PI / 2;
    this.shadow.renderOrder = 2;

    this.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = false;
      }
    });
  }

  /* ----------------------------- Geometrie-Helfer ----------------------------- */
  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }
  private x(u: number) {
    return -this.L / 2 + u * this.L;
  }
  private y(v: number) {
    return v * this.H;
  }
  /** Höhe der Oberkante (Gürtellinie/Haube) bei u */
  private topV(u: number): number {
    const t = this.prof.top;
    for (let i = 1; i < t.length; i++) {
      if (u <= t[i][0]) {
        const f = (u - t[i - 1][0]) / Math.max(1e-6, t[i][0] - t[i - 1][0]);
        return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * f;
      }
    }
    return t[t.length - 1][1];
  }
  private extrude(shape: THREE.Shape, width: number, bevel = 0.035): THREE.ExtrudeGeometry {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.01, width - bevel * 2),
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 10,
    });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    g.computeVertexNormals();
    return this.geo(g);
  }
  private mesh(g: THREE.BufferGeometry, m: THREE.Material, name: string, parent: THREE.Object3D = this.body): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }

  /* ---------------------------------- Karosserie ---------------------------------- */
  private buildBody() {
    const { L, yB } = this;
    const b = this.model.body;
    const x0 = -L / 2, x1 = L / 2;
    const R = this.tireR + 0.04;
    const yc = this.tireR;
    const xr = -b.wheelbase / 2, xf = b.wheelbase / 2;
    const s = new THREE.Shape();
    s.moveTo(x0 + 0.05, yB + 0.02);
    s.lineTo(xr - R, yB);
    s.lineTo(xr - R, yc);
    s.absarc(xr, yc, R, Math.PI, 0, true);
    s.lineTo(xr + R, yB);
    s.lineTo(xf - R, yB);
    s.lineTo(xf - R, yc);
    s.absarc(xf, yc, R, Math.PI, 0, true);
    s.lineTo(xf + R, yB);
    s.lineTo(x1 - 0.06, yB + 0.02);
    s.lineTo(x1, yB + 0.14);
    const top = this.prof.top;
    for (let i = top.length - 1; i >= 0; i--) s.lineTo(this.x(top[i][0]), this.y(top[i][1]));
    s.lineTo(x0, yB + 0.14);
    s.closePath();
    this.lowerShape = s;
    const lower = this.mesh(this.extrude(s, this.W, 0.05), this.paint, 'body');
    lower.userData.paint = true;

    // Kabine (Glas) mit eingezogener Breite
    const cabin = this.prof.cabin;
    const cs = new THREE.Shape();
    cs.moveTo(this.x(cabin[0][0]), this.y(cabin[0][1]) - 0.03);
    for (const [u, v] of cabin) cs.lineTo(this.x(u), this.y(v));
    cs.lineTo(this.x(cabin[cabin.length - 1][0]), this.y(cabin[cabin.length - 1][1]) - 0.03);
    cs.closePath();
    this.mesh(this.extrude(cs, this.W * this.prof.cabinWidth, 0.06), sharedMaterials().glass, 'glass');

    // Dach als lackiertes Blech
    const roofPts = cabin.filter(([, v]) => v >= 0.955);
    const rs = new THREE.Shape();
    const ext = 0.012;
    rs.moveTo(this.x(roofPts[0][0]) - 0.03, this.y(roofPts[0][1]) - 0.05);
    for (const [u, v] of roofPts) rs.lineTo(this.x(u), this.y(v) + ext);
    rs.lineTo(this.x(roofPts[roofPts.length - 1][0]) + 0.03, this.y(roofPts[roofPts.length - 1][1]) - 0.05);
    rs.closePath();
    this.roofShape = rs;
    const roof = this.mesh(this.extrude(rs, this.W * this.prof.cabinWidth + 0.02, 0.035), this.paint, 'roof');
    roof.userData.paint = true;

    // Motorhaube
    const wsU = cabin[cabin.length - 1][0] + 0.012;
    const endU = 0.965;
    const hs = new THREE.Shape();
    const steps = 6;
    hs.moveTo(this.x(wsU), this.y(this.topV(wsU)) - 0.01);
    for (let i = 0; i <= steps; i++) {
      const u = wsU + ((endU - wsU) * i) / steps;
      hs.lineTo(this.x(u), this.y(this.topV(u)) + 0.014);
    }
    hs.lineTo(this.x(endU), this.y(this.topV(endU)) - 0.01);
    hs.closePath();
    this.hood = this.mesh(this.extrude(hs, this.W * 0.74, 0.012), this.paint, 'hood');
    this.hood.userData.paint = true;
    this.body.add(this.hoodExtras);
    this.hoodExtras.name = 'hood_extras';

    // Rennstreifen (schmale Extrusion derselben Silhouette, minimal größer)
    this.stripe.name = 'stripe';
    const s1 = new THREE.Mesh(this.extrude(this.lowerShape, 0.3, 0.01), this.stripeMat);
    const s2 = new THREE.Mesh(this.extrude(this.roofShape, 0.3, 0.01), this.stripeMat);
    for (const m of [s1, s2]) m.scale.set(1.004, 1.006, 1);
    s1.position.y = 0.004;
    s2.position.y = 0.006;
    this.stripe.add(s1, s2);
    this.stripe.visible = false;
    this.body.add(this.stripe);
  }

  private buildDetails() {
    const mats = sharedMaterials();
    const { L, W, yB } = this;
    const frontTop = this.y(this.topV(0.99));
    const rearTop = this.y(this.topV(0.01));
    // Scheinwerfer
    const hlGeo = this.geo(new THREE.BoxGeometry(0.1, 0.07, 0.34));
    const lightsFront = new THREE.Group();
    lightsFront.name = 'lights_front';
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(hlGeo, mats.headlight);
      m.position.set(L / 2 - 0.035, frontTop - 0.07, side * (W / 2 - 0.27));
      lightsFront.add(m);
    }
    this.body.add(lightsFront);
    // Kühlergrill
    const grill = this.mesh(this.geo(new THREE.BoxGeometry(0.08, 0.14, W * 0.45)), mats.trim, 'grille');
    grill.position.set(L / 2 - 0.02, (frontTop + yB) / 2, 0);
    // Rückleuchten
    const tlGeo = this.geo(new THREE.BoxGeometry(0.08, 0.08, 0.38));
    const lightsRear = new THREE.Group();
    lightsRear.name = 'lights_rear';
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(tlGeo, mats.taillight);
      m.position.set(-L / 2 + 0.03, rearTop - 0.08, side * (W / 2 - 0.26));
      lightsRear.add(m);
    }
    this.body.add(lightsRear);
    // Kennzeichenfelder
    const plateGeo = this.geo(new THREE.BoxGeometry(0.02, 0.11, 0.52));
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
    const pf = this.mesh(plateGeo, plateMat, 'plate_front');
    pf.position.set(L / 2 + 0.01, yB + 0.2, 0);
    const pr = this.mesh(plateGeo, plateMat, 'plate_rear');
    pr.position.set(-L / 2 - 0.005, rearTop - 0.22, 0);
    // Unterboden / Schürzen
    const under = this.mesh(this.geo(new THREE.BoxGeometry(L * 0.92, 0.06, W * 0.9)), mats.plastic, 'underbody');
    under.position.set(0, yB + 0.05, 0);
    // Spiegel
    const wsU = this.prof.cabin[this.prof.cabin.length - 1][0];
    const mirGeo = this.geo(new THREE.BoxGeometry(0.12, 0.08, 0.14));
    for (const side of [-1, 1]) {
      const m = this.mesh(mirGeo, this.paint, `mirror_${side < 0 ? 'L' : 'R'}`);
      m.position.set(this.x(wsU) - 0.08, this.y(this.topV(wsU)) + 0.1, side * (W / 2 + 0.03));
    }
    // Türgriffe / Seitenlinie
    const lineGeo = this.geo(new THREE.BoxGeometry(L * 0.55, 0.012, 0.005));
    for (const side of [-1, 1]) {
      const m = this.mesh(lineGeo, mats.trim, 'doorline');
      m.position.set(0, this.y(this.topV(0.5)) - 0.18, side * (W / 2 + 0.002));
    }
  }

  /* ---------------------------------- Aerodynamik --------------------------------- */
  private buildAero() {
    const mats = sharedMaterials();
    const { L, W, yB } = this;
    const deckU = 0.03;
    const deckY = this.y(this.topV(deckU));
    const isHatch = this.model.body.style === 'hatch';
    for (let t = 0; t < 4; t++) {
      const g = new THREE.Group();
      g.name = `spoiler_${t}`;
      g.visible = false;
      this.aero.push(g);
      this.body.add(g);
    }
    // Stufe 1: Lippe + Dachspoiler / Abrisskante
    {
      const g = this.aero[1];
      if (isHatch) {
        const c = this.prof.cabin[2];
        const sp = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.22, 0.03, W * 0.76)), this.paint);
        sp.position.set(this.x(c[0]) - 0.1, this.y(c[1]) + 0.005, 0);
        sp.rotation.z = 0.12;
        sp.userData.paint = true;
        g.add(sp);
      } else {
        const sp = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.14, 0.035, W * 0.8)), this.paint);
        sp.position.set(-L / 2 + 0.1, deckY + 0.02, 0);
        sp.rotation.z = 0.25;
        sp.userData.paint = true;
        g.add(sp);
      }
      const lip = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.08, 0.02, W * 0.85)), mats.trim);
      lip.position.set(L / 2 - 0.02, yB + 0.005, 0);
      g.add(lip);
    }
    // Stufe 2: Ducktail + Splitter + Schweller
    {
      const g = this.aero[2];
      const duck = new THREE.Shape();
      duck.moveTo(0, 0);
      duck.lineTo(0.32, 0);
      duck.lineTo(0, 0.1);
      duck.closePath();
      const dm = new THREE.Mesh(this.extrude(duck, W * 0.86, 0.01), this.paint);
      dm.rotation.y = Math.PI;
      dm.position.set(-L / 2 + 0.36, deckY - 0.005, 0);
      dm.userData.paint = true;
      if (isHatch) {
        const c = this.prof.cabin[2];
        dm.position.set(this.x(c[0]) + 0.28, this.y(c[1]) - 0.02, 0);
      }
      g.add(dm);
      const split = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.16, 0.022, W * 0.92)), mats.carbon);
      split.position.set(L / 2 + 0.02, yB - 0.005, 0);
      g.add(split);
      const skirtGeo = this.geo(new THREE.BoxGeometry(this.model.body.wheelbase - (this.tireR + 0.06) * 2, 0.07, 0.05));
      for (const side of [-1, 1]) {
        const sk = new THREE.Mesh(skirtGeo, mats.carbon);
        sk.position.set(0, yB + 0.01, side * (W / 2 - 0.005));
        g.add(sk);
      }
    }
    // Stufe 3: GT-Flügel + großer Splitter + Diffusor
    {
      const g = this.aero[3];
      const wingY = Math.max(deckY, isHatch ? this.y(this.prof.cabin[2][1]) - 0.05 : deckY) + 0.32;
      const wingX = isHatch ? this.x(this.prof.cabin[1][0]) - 0.15 : -L / 2 + 0.2;
      const wing = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.32, 0.025, W * 0.98)), mats.carbon);
      wing.position.set(wingX, wingY, 0);
      wing.rotation.z = 0.12;
      g.add(wing);
      const plateGeo = this.geo(new THREE.BoxGeometry(0.4, 0.16, 0.012));
      for (const side of [-1, 1]) {
        const ep = new THREE.Mesh(plateGeo, mats.carbon);
        ep.position.set(wingX, wingY - 0.03, side * W * 0.49);
        g.add(ep);
        const up = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.08, wingY - deckY, 0.02)), mats.trim);
        up.position.set(wingX + 0.02, (wingY + deckY) / 2 - 0.01, side * W * 0.27);
        if (isHatch) {
          up.scale.y = 0.6;
          up.position.y = wingY - 0.1;
        }
        g.add(up);
      }
      const split = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.24, 0.025, W * 0.98)), mats.carbon);
      split.position.set(L / 2 + 0.06, yB - 0.01, 0);
      g.add(split);
      const finGeo = this.geo(new THREE.BoxGeometry(0.3, 0.12, 0.012));
      for (let i = -2; i <= 2; i++) {
        const fin = new THREE.Mesh(finGeo, mats.carbon);
        fin.position.set(-L / 2 + 0.1, yB + 0.04, i * W * 0.16);
        g.add(fin);
      }
      const skirtGeo = this.geo(new THREE.BoxGeometry(this.model.body.wheelbase - (this.tireR + 0.06) * 2, 0.09, 0.07));
      for (const side of [-1, 1]) {
        const sk = new THREE.Mesh(skirtGeo, mats.carbon);
        sk.position.set(0, yB, side * (W / 2));
        g.add(sk);
      }
    }
  }

  /* ---------------------------------- Auspuff ---------------------------------- */
  private buildExhausts() {
    const mats = sharedMaterials();
    const { L, W, yB } = this;
    const configs: { z: number; r: number; oval?: boolean }[][] = [
      [{ z: -W * 0.3, r: 0.028 }],
      [{ z: -W * 0.3, r: 0.042 }, { z: -W * 0.3 + 0.11, r: 0.042 }],
      [{ z: -W * 0.33, r: 0.05, oval: true }, { z: W * 0.33, r: 0.05, oval: true }],
      [{ z: -W * 0.36, r: 0.045 }, { z: -W * 0.25, r: 0.045 }, { z: W * 0.25, r: 0.045 }, { z: W * 0.36, r: 0.045 }],
    ];
    configs.forEach((tips, t) => {
      const g = new THREE.Group();
      g.name = `exhaust_${t}`;
      g.visible = false;
      for (const tip of tips) {
        const outer = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(tip.r, tip.r * 0.92, 0.16, 20, 1, true)), mats.exhaustTips[t]);
        outer.rotation.z = Math.PI / 2;
        (outer.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
        const inner = new THREE.Mesh(this.geo(new THREE.CircleGeometry(tip.r * 0.85, 20)), mats.exhaustInner);
        inner.rotation.y = -Math.PI / 2;
        inner.position.x = 0.03;
        const holder = new THREE.Group();
        holder.add(outer, inner);
        holder.position.set(-L / 2 - 0.02, yB + 0.075, tip.z);
        if (tip.oval) holder.scale.set(1, 0.75, 1.35);
        g.add(holder);
      }
      this.exhausts.push(g);
      this.body.add(g);
    });
  }

  /* ---------------------------------- Räder ---------------------------------- */
  private buildWheels() {
    const mats = sharedMaterials();
    const b = this.model.body;
    sidewallTex ??= tireSidewallTexture();
    const tireW = 0.2 + (b.wheelInch - 15) * 0.012;
    const sideMat = new THREE.MeshStandardMaterial({ map: sidewallTex, roughness: 0.9 });
    const tireGeo = this.geo(new THREE.CylinderGeometry(this.tireR, this.tireR, tireW, 36, 1, false));
    tireGeo.rotateX(Math.PI / 2);
    const positions: [string, number, number][] = [
      ['FL', b.wheelbase / 2, 1],
      ['FR', b.wheelbase / 2, -1],
      ['RL', -b.wheelbase / 2, 1],
      ['RR', -b.wheelbase / 2, -1],
    ];
    for (const [name, x, side] of positions) {
      const group = new THREE.Group();
      group.name = `wheel_${name}`;
      group.position.set(x, this.tireR, side * (b.track / 2));
      if (side < 0) group.rotation.y = Math.PI;
      const spin = new THREE.Group();
      group.add(spin);
      const tire = new THREE.Mesh(tireGeo, [mats.rubber, sideMat, sideMat]);
      tire.name = 'tire';
      spin.add(tire);
      const rims: THREE.Group[] = [];
      for (let t = 0; t < 4; t++) {
        const rim = this.buildRim(t as Tier, (b.wheelInch + RIM_INCH_ADD[t]) * 0.0127, tireW);
        rim.name = `rim_${t}`;
        rim.visible = t === 0;
        spin.add(rim);
        rims.push(rim);
      }
      // Bremse (dreht nicht mit)
      const discR = b.wheelInch * 0.0127 * 0.78;
      const disc = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(discR, discR, 0.025, 28)), mats.disc);
      disc.rotation.x = Math.PI / 2;
      disc.position.z = tireW * 0.1;
      spin.add(disc);
      const caliper = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.1, 0.16, 0.06)), mats.calipers[0]);
      caliper.name = 'caliper';
      caliper.position.set(-discR * 0.55, discR * 0.55, tireW * 0.18);
      caliper.rotation.z = Math.PI / 4;
      group.add(caliper);
      this.root.add(group);
      this.wheels.push({ group, spin, rims, caliper, tire });
    }
  }

  private buildRim(tier: Tier, rimR: number, tireW: number): THREE.Group {
    const mats = sharedMaterials();
    const g = new THREE.Group();
    const mat = mats.rims[tier];
    const faceZ = tireW / 2 - 0.015;
    const barrel = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(rimR, rimR, tireW * 0.92, 32, 1, true)), mat);
    barrel.rotation.x = Math.PI / 2;
    (barrel.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    g.add(barrel);
    const lip = new THREE.Mesh(this.geo(new THREE.TorusGeometry(rimR * 0.985, 0.012, 6, 36)), tier === 3 ? mats.rims[2] : mat);
    lip.position.z = faceZ + 0.01;
    g.add(lip);
    // Innerer dunkler Hintergrund (Felgenbett)
    const bed = new THREE.Mesh(this.geo(new THREE.CircleGeometry(rimR * 0.98, 28)), mats.trim);
    bed.position.z = -tireW * 0.1;
    g.add(bed);
    const hub = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(rimR * 0.2, rimR * 0.22, 0.05, 16)), mat);
    hub.rotation.x = Math.PI / 2;
    hub.position.z = faceZ;
    g.add(hub);
    const spokeLen = rimR * 0.8;
    const addSpoke = (angle: number, width: number, depth = 0.03, len = spokeLen, m: THREE.Material = mat) => {
      const sp = new THREE.Mesh(this.geo(new THREE.BoxGeometry(width, len, depth)), m);
      sp.position.set(Math.cos(angle) * (rimR * 0.18 + len / 2), Math.sin(angle) * (rimR * 0.18 + len / 2), faceZ - 0.005);
      sp.rotation.z = angle - Math.PI / 2;
      g.add(sp);
    };
    if (tier === 0) for (let i = 0; i < 5; i++) addSpoke((i / 5) * Math.PI * 2, rimR * 0.22);
    if (tier === 1) for (let i = 0; i < 10; i++) addSpoke((i / 10) * Math.PI * 2, rimR * 0.08);
    if (tier === 2) for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addSpoke(a - 0.09, rimR * 0.07);
      addSpoke(a + 0.09, rimR * 0.07);
    }
    if (tier === 3) {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        addSpoke(a, rimR * 0.1, 0.035);
        addSpoke(a + Math.PI / 7, rimR * 0.04, 0.02, spokeLen * 0.92);
      }
      const nut = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(rimR * 0.13, rimR * 0.13, 0.05, 6)), sharedMaterials().calipers[2]);
      nut.rotation.x = Math.PI / 2;
      nut.position.z = faceZ + 0.02;
      g.add(nut);
    }
    return g;
  }

  /* ---------------------------------- Zustand anwenden ---------------------------------- */
  apply(car: OwnedCar) {
    const key = JSON.stringify([car.paint, ...Object.values(car.parts).map((p) => p.tier)]);
    if (key === this.lastKey) return;
    this.lastKey = key;
    const p = car.parts;
    this.previewPaint(car.paint);
    // Tieferlegung
    const drop = [0, 0.025, 0.045, 0.065][p.suspension.tier];
    this.body.position.y = -drop;
    // Aero
    this.aero.forEach((g, i) => (g.visible = i === p.aero.tier && i > 0));
    if (p.aero.tier === 3) this.aero[2].visible = false;
    // Auspuff
    this.exhausts.forEach((g, i) => (g.visible = i === p.exhaust.tier));
    // Felgen & Bremsen
    for (const w of this.wheels) {
      w.rims.forEach((r, i) => (r.visible = i === p.wheels.tier));
      w.caliper.material = sharedMaterials().calipers[p.brakes.tier];
      const s = [1, 1.06, 1.12, 1.2][p.brakes.tier];
      w.caliper.scale.set(s, s, 1);
      w.tire.material = p.tires.tier === 3 ? [sharedMaterials().slick, (w.tire.material as THREE.Material[])[1], (w.tire.material as THREE.Material[])[2]] : [sharedMaterials().rubber, (w.tire.material as THREE.Material[])[1], (w.tire.material as THREE.Material[])[2]];
    }
    // Haube: Carbon ab Gewichtsreduktion Sport
    this.hood.material = p.weight.tier >= 2 ? sharedMaterials().carbon : this.paint;
    this.rebuildHoodExtras(p.intake.tier, p.engine.tier);
  }

  private rebuildHoodExtras(intakeTier: Tier, engineTier: Tier) {
    this.hoodExtras.clear();
    const mats = sharedMaterials();
    const cabin = this.prof.cabin;
    const wsU = cabin[cabin.length - 1][0];
    const midU = wsU + (0.965 - wsU) * 0.45;
    const y = this.y(this.topV(midU));
    const slope = Math.atan2(this.y(this.topV(midU + 0.05)) - this.y(this.topV(midU - 0.05)), this.L * 0.1);
    if (engineTier >= 2) {
      const ventGeo = new THREE.BoxGeometry(0.28, 0.012, 0.05);
      this.geos.push(ventGeo);
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        const v = new THREE.Mesh(ventGeo, mats.trim);
        v.position.set(this.x(midU) + 0.12, y + 0.022, side * (0.22 + i * 0.07));
        v.rotation.z = slope;
        this.hoodExtras.add(v);
      }
    }
    if (intakeTier === 3) {
      const scoop = new THREE.Shape();
      scoop.moveTo(0, 0);
      scoop.lineTo(0.5, 0);
      scoop.lineTo(0.5, 0.02);
      scoop.lineTo(0.05, 0.1);
      scoop.lineTo(0, 0.1);
      scoop.closePath();
      const g = new THREE.ExtrudeGeometry(scoop, { depth: 0.36, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
      g.translate(0, 0, -0.18);
      this.geos.push(g);
      const m = new THREE.Mesh(g, this.hood.material as THREE.Material);
      m.position.set(this.x(midU) - 0.25, y + 0.005, 0);
      m.rotation.z = slope;
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.3), mats.exhaustInner);
      this.geos.push(mouth.geometry);
      mouth.position.set(0.04, 0.055, 0);
      m.add(mouth);
      this.hoodExtras.add(m);
    }
  }

  previewPaint(paint: Pick<PaintState, 'color' | 'finish' | 'wrap' | 'stripe'>) {
    applyPaint(this.paint, paint);
    this.stripe.visible = !!paint.stripe;
    if (paint.stripe) this.stripeMat.color.set(paint.stripe);
    this.stripeMat.roughness = this.paint.roughness;
    this.stripeMat.clearcoat = this.paint.clearcoat;
  }

  setWheelSpin(radPerSec: number) {
    this.wheelSpin = radPerSec;
  }

  update(dt: number) {
    if (this.wheelSpin !== 0) for (const w of this.wheels) w.spin.rotation.z -= this.wheelSpin * dt * (w.group.rotation.y !== 0 ? -1 : 1);
  }

  dispose() {
    for (const g of this.geos) g.dispose();
    this.paint.dispose();
    this.stripeMat.dispose();
    (this.shadow.material as THREE.Material).dispose();
    this.root.removeFromParent();
    this.shadow.removeFromParent();
  }
}

/**
 * Adapter für spätere GLTF-Modelle. Erwartet die oben dokumentierten Knotennamen.
 * Verwendung: `new GltfCar(modelId, gltf.scene)` – Laden übernimmt der Aufrufer (GLTFLoader).
 */
export class GltfCar implements CarVisual {
  readonly root = new THREE.Group();
  readonly shadow: THREE.Mesh;
  readonly length: number;
  readonly width: number;
  private paintMats: THREE.MeshPhysicalMaterial[] = [];
  private spinNodes: THREE.Object3D[] = [];
  private spin = 0;

  constructor(readonly modelId: string, scene: THREE.Object3D) {
    this.root.add(scene);
    const box = new THREE.Box3().setFromObject(scene);
    this.length = box.max.x - box.min.x;
    this.width = box.max.z - box.min.z;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        const mat = m.material as THREE.Material;
        if (mat?.name === 'paint') {
          const pm = new THREE.MeshPhysicalMaterial({ name: 'paint' });
          m.material = pm;
          this.paintMats.push(pm);
        }
      }
      if (/^wheel_(FL|FR|RL|RR)$/.test(o.name)) this.spinNodes.push(o);
    });
    blobTex ??= shadowBlobTexture();
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(this.length * 1.25, this.width * 1.55), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
    this.shadow.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  }

  private toggle(prefix: string, tier: number) {
    this.root.traverse((o) => {
      const m = o.name.match(new RegExp(`^${prefix}_(\\d)$`));
      if (m) o.visible = Number(m[1]) === tier;
    });
  }

  apply(car: OwnedCar) {
    this.previewPaint(car.paint);
    this.toggle('spoiler', car.parts.aero.tier);
    this.toggle('exhaust', car.parts.exhaust.tier);
    this.toggle('rim', car.parts.wheels.tier);
    const carbon = this.root.getObjectByName('hood_carbon');
    const hood = this.root.getObjectByName('hood');
    if (carbon && hood) {
      carbon.visible = car.parts.weight.tier >= 2;
      hood.visible = !carbon.visible;
    }
    const drop = [0, 0.025, 0.045, 0.065][car.parts.suspension.tier];
    const body = this.root.getObjectByName('body');
    if (body) body.position.y = -drop;
  }

  previewPaint(paint: Pick<PaintState, 'color' | 'finish' | 'wrap' | 'stripe'>) {
    for (const m of this.paintMats) applyPaint(m, paint);
  }

  setWheelSpin(v: number) {
    this.spin = v;
  }

  update(dt: number) {
    for (const n of this.spinNodes) n.rotation.z -= this.spin * dt;
  }

  dispose() {
    this.root.removeFromParent();
    this.shadow.removeFromParent();
    this.shadow.geometry.dispose();
    for (const m of this.paintMats) m.dispose();
  }
}

export function createCarVisual(car: OwnedCar): CarVisual {
  const v = new ProceduralCar(car.modelId, car.paint);
  v.apply(car);
  return v;
}
