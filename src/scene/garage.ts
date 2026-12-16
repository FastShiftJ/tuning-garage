import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { concreteTextures, pegboardTexture, shutterTexture, signTexture } from './textures';

export const ROOM = { w: 22, d: 16, h: 5 };
export const BAYS = {
  dyno: new THREE.Vector3(-4.8, 0, -1.6),
  lift1: new THREE.Vector3(0, 0, -1.6),
  lift2: new THREE.Vector3(4.8, 0, -1.6),
  booth: new THREE.Vector3(-8.6, 0, 3.2),
};
/** Stellplätze vorn in der Halle (Autos schauen zur Rückwand) */
export const PARKING = [
  new THREE.Vector3(-6.4, 0, 4.6),
  new THREE.Vector3(-2.2, 0, 4.6),
  new THREE.Vector3(2.2, 0, 4.6),
  new THREE.Vector3(6.4, 0, 4.6),
  new THREE.Vector3(9.4, 0, 0.6),
  new THREE.Vector3(9.4, 0, -4.4),
];

export interface GarageObjects {
  root: THREE.Group;
  dyno: THREE.Group;
  dynoRollers: THREE.Mesh[];
  booth: THREE.Group;
  lift2Spot: THREE.Group;
  toolChests: THREE.Group[];
  showroom: THREE.Group;
  scanner: THREE.Group;
  warehouse: THREE.Group;
  neon: THREE.Mesh[];
  setReflections(on: boolean, renderer: THREE.WebGLRenderer): void;
}

export function buildGarage(scene: THREE.Scene, quality: 'low' | 'medium' | 'high'): GarageObjects {
  RectAreaLightUniformsLib.init();
  const root = new THREE.Group();
  root.name = 'garage';
  scene.add(root);
  const { w, d, h } = ROOM;

  /* ---------------- Boden ---------------- */
  const conc = concreteTextures(quality === 'low' ? 512 : 1024);
  conc.map.repeat.set(w / 5, d / 5);
  conc.rough.repeat.set(w / 3, d / 3);
  const floorMat = new THREE.MeshStandardMaterial({
    map: conc.map,
    roughnessMap: conc.rough,
    roughness: 0.55,
    metalness: 0.05,
    transparent: false,
    opacity: 1,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.name = 'floor';
  root.add(floor);

  let reflector: Reflector | null = null;
  const setReflections = (on: boolean, renderer: THREE.WebGLRenderer) => {
    if (on && !reflector) {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      reflector = new Reflector(new THREE.PlaneGeometry(w, d), {
        textureWidth: Math.round(size.x * 0.5),
        textureHeight: Math.round(size.y * 0.5),
        color: 0x8a8a8a,
        clipBias: 0.003,
      });
      reflector.rotation.x = -Math.PI / 2;
      reflector.position.y = -0.002;
      reflector.name = 'floor_reflection';
      root.add(reflector);
    }
    if (reflector) reflector.visible = on;
    floorMat.transparent = on;
    floorMat.opacity = on ? 0.86 : 1;
    floorMat.roughness = on ? 0.45 : 0.55;
    floorMat.needsUpdate = true;
  };

  // Bodenmarkierungen
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xf2c300, roughness: 0.6 });
  const addLine = (x: number, z: number, lw: number, ld: number) => {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(lw, ld), lineMat);
    l.rotation.x = -Math.PI / 2;
    l.position.set(x, 0.003, z);
    l.receiveShadow = true;
    root.add(l);
  };
  for (const bay of [BAYS.dyno, BAYS.lift1, BAYS.lift2]) {
    addLine(bay.x - 2.1, bay.z, 0.08, 6);
    addLine(bay.x + 2.1, bay.z, 0.08, 6);
  }
  for (const p of PARKING.slice(0, 4)) addLine(p.x - 2.05, p.z, 0.06, 5);
  addLine(PARKING[3].x + 2.05, PARKING[3].z, 0.06, 5);

  /* ---------------- Wände & Decke ---------------- */
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.92 });
  const wallLower = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.85 });
  const mkWall = (width: number, pos: THREE.Vector3, rotY: number) => {
    const g = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.PlaneGeometry(width, h - 1.2), wallMat);
    upper.position.y = 1.2 + (h - 1.2) / 2;
    const lower = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.2), wallLower);
    lower.position.y = 0.6;
    g.add(upper, lower);
    g.position.copy(pos);
    g.rotation.y = rotY;
    upper.receiveShadow = lower.receiveShadow = true;
    root.add(g);
    return g;
  };
  mkWall(w, new THREE.Vector3(0, 0, -d / 2), 0);
  mkWall(d, new THREE.Vector3(-w / 2, 0, 0), Math.PI / 2);
  mkWall(d, new THREE.Vector3(w / 2, 0, 0), -Math.PI / 2);
  // Front mit Rolltor
  const front = mkWall(w, new THREE.Vector3(0, 0, d / 2), Math.PI);
  const shutter = new THREE.Mesh(new THREE.PlaneGeometry(5, 4), new THREE.MeshStandardMaterial({ map: shutterTexture(), metalness: 0.6, roughness: 0.5 }));
  (shutter.material as THREE.MeshStandardMaterial).map!.repeat.set(1, 6);
  shutter.position.set(0, 2, 0.02);
  front.add(shutter);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 1 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = h;
  root.add(ceiling);
  // Deckenträger
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x23252a, roughness: 0.7, metalness: 0.4 });
  for (let x = -w / 2 + 2; x < w / 2; x += 4) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.4, d), beamMat);
    beam.position.set(x, h - 0.2, 0);
    root.add(beam);
  }

  /* ---------------- Licht ---------------- */
  scene.add(new THREE.HemisphereLight(0x9aa4b8, 0x1a1410, 0.35));
  const neonMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 3.2 });
  const neon: THREE.Mesh[] = [];
  const tubeGeo = new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8);
  tubeGeo.rotateX(Math.PI / 2);
  const housingGeo = new THREE.BoxGeometry(0.22, 0.06, 2.7);
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.6, roughness: 0.4 });
  const neonPositions: [number, number][] = [];
  for (const bx of [BAYS.dyno.x, BAYS.lift1.x, BAYS.lift2.x]) for (const o of [-0.9, 0.9]) neonPositions.push([bx + o, BAYS.lift1.z]);
  for (const p of PARKING.slice(0, 4)) neonPositions.push([p.x, p.z]);
  for (const [x, z] of neonPositions) {
    const housing = new THREE.Mesh(housingGeo, housingMat);
    housing.position.set(x, h - 0.45, z);
    const tube = new THREE.Mesh(tubeGeo, neonMat);
    tube.position.set(x, h - 0.5, z);
    root.add(housing, tube);
    neon.push(tube);
  }
  // Flächenlichter imitieren die Neonröhren (kein Schatten, sehr weich)
  for (const bx of [BAYS.dyno.x, BAYS.lift1.x, BAYS.lift2.x]) {
    const ral = new THREE.RectAreaLight(0xeef4ff, bx === 0 ? 5 : 3.2, 2.2, 3.2);
    ral.position.set(bx, h - 0.55, BAYS.lift1.z);
    ral.lookAt(bx, 0, BAYS.lift1.z);
    root.add(ral);
  }
  const frontRal = new THREE.RectAreaLight(0xeef4ff, 2.2, 12, 2.5);
  frontRal.position.set(0, h - 0.55, 4.6);
  frontRal.lookAt(0, 0, 4.6);
  root.add(frontRal);
  // Hauptlicht mit Schatten
  const key = new THREE.SpotLight(0xfff3e6, quality === 'low' ? 60 : 90, 14, Math.PI / 4.2, 0.6, 1.6);
  key.position.set(1.5, h - 0.3, 1.5);
  key.target.position.set(0, 0, -1.6);
  key.castShadow = quality !== 'low';
  key.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  root.add(key, key.target);
  // Orangefarbener Akzent (LED-Streifen an der Rückwand)
  const ledMat = new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff7a1a, emissiveIntensity: 2.5 });
  const led = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.03, 0.03), ledMat);
  led.position.set(0, 1.22, -d / 2 + 0.03);
  root.add(led);
  const accent = new THREE.PointLight(0xff7a1a, 6, 9, 1.8);
  accent.position.set(0, 1.4, -d / 2 + 0.8);
  root.add(accent);

  /* ---------------- Werkzeugwand ---------------- */
  const peg = pegboardTexture();
  peg.repeat.set(8, 2.2);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(8, 2.2), new THREE.MeshStandardMaterial({ map: peg, roughness: 0.8 }));
  board.position.set(0, 2.6, -d / 2 + 0.02);
  root.add(board);
  const toolMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.9, roughness: 0.3 });
  const handleMats = [0xff7a1a, 0xc8102e, 0x1e5aa8, 0x2a2a2a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }));
  // Schraubenschlüssel-Reihe
  for (let i = 0; i < 14; i++) {
    const len = 0.18 + i * 0.018;
    const wrench = new THREE.Mesh(new THREE.BoxGeometry(0.025, len, 0.012), toolMat);
    wrench.position.set(-3.6 + i * 0.12, 3.25 - len / 2, -d / 2 + 0.04);
    root.add(wrench);
    const head = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.008, 4, 8), toolMat);
    head.position.set(wrench.position.x, 3.25 + 0.01, -d / 2 + 0.04);
    root.add(head);
  }
  // Schraubendreher & Zangen
  for (let i = 0; i < 10; i++) {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.11, 8), handleMats[i % 4]);
    handle.position.set(-1.6 + i * 0.13, 3.18, -d / 2 + 0.05);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 6), toolMat);
    shaft.position.set(handle.position.x, 3.04, -d / 2 + 0.05);
    root.add(handle, shaft);
  }
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.012), handleMats[(i + 1) % 4]);
    const b = a.clone();
    a.rotation.z = 0.12;
    b.rotation.z = -0.12;
    a.position.x = -0.015;
    b.position.x = 0.015;
    g.add(a, b);
    g.position.set(0.3 + i * 0.16, 3.1, -d / 2 + 0.05);
    root.add(g);
  }
  // Hammer, Ratschen, Kabeltrommel
  for (let i = 0; i < 5; i++) {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.02), handleMats[3]);
    handle.position.set(1.5 + i * 0.22, 2.25, -d / 2 + 0.05);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.04), toolMat);
    head.position.set(handle.position.x, 2.42, -d / 2 + 0.05);
    root.add(handle, head);
  }
  const reel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 8, 20), handleMats[0]);
  reel.position.set(3.4, 2.4, -d / 2 + 0.1);
  root.add(reel);

  // Schild
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.25), new THREE.MeshBasicMaterial({ map: signTexture('TUNING GARAGE', 'FAST-SHIFT_J STUDIOS'), transparent: true, toneMapped: false }));
  sign.position.set(0, 4.15, -d / 2 + 0.04);
  root.add(sign);

  /* ---------------- Werkbank & Möbel ---------------- */
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x3d2f24, roughness: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.5, metalness: 0.6 });
  const bench = new THREE.Mesh(new THREE.BoxGeometry(4, 0.06, 0.8), benchMat);
  bench.position.set(0, 0.92, -d / 2 + 0.45);
  bench.castShadow = bench.receiveShadow = true;
  root.add(bench);
  for (const x of [-1.9, 1.9]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.7), metal);
    leg.position.set(x, 0.45, -d / 2 + 0.45);
    root.add(leg);
  }
  const vise = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.15), handleMats[1]);
  vise.position.set(-1.5, 1.03, -d / 2 + 0.3);
  root.add(vise);

  // Werkzeugwagen (Anzahl wächst mit dem Werkzeug-Ausbau)
  const chestMat = new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.35, metalness: 0.4 });
  const toolChests: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 0.55), i === 0 ? chestMat : new THREE.MeshStandardMaterial({ color: [0xc8102e, 0x1e1f22, 0xff7a1a, 0x1e5aa8][i], roughness: 0.35, metalness: 0.4 }));
    box.position.y = 0.55;
    box.castShadow = true;
    g.add(box);
    for (let k = 0; k < 6; k++) {
      const drawer = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.01, 0.01), toolMat);
      drawer.position.set(0, 0.2 + k * 0.14, 0.28);
      g.add(drawer);
    }
    for (const sx of [-0.45, 0.45]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10), metal);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(sx, 0.05, 0);
      g.add(wheel);
    }
    g.position.set(-5.5 - i * 1.25, 0, -d / 2 + 0.5);
    if (i > 0) g.visible = false;
    toolChests.push(g);
    root.add(g);
  }

  // Reifenstapel & Regal
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  const tireGeo = new THREE.TorusGeometry(0.3, 0.11, 8, 18);
  for (let s = 0; s < 3; s++) for (let i = 0; i < 4 - (s % 2); i++) {
    const t = new THREE.Mesh(tireGeo, tireMat);
    t.rotation.x = Math.PI / 2;
    t.position.set(5.6 + s * 0.8, 0.12 + i * 0.22, -d / 2 + 0.6);
    t.castShadow = true;
    root.add(t);
  }
  const shelf = new THREE.Group();
  for (let lvl = 0; lvl < 4; lvl++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(3, 0.04, 0.6), metal);
    plank.position.y = 0.3 + lvl * 0.75;
    shelf.add(plank);
    for (let b = 0; b < 4; b++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.45), new THREE.MeshStandardMaterial({ color: [0x8a6a44, 0x9b7b50, 0x6e5537][(lvl + b) % 3], roughness: 0.9 }));
      box.position.set(-1.1 + b * 0.72, plank.position.y + 0.2, 0);
      shelf.add(box);
    }
  }
  for (const x of [-1.5, 1.5]) {
    const up = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.7, 0.6), metal);
    up.position.set(x, 1.35, 0);
    shelf.add(up);
  }
  shelf.position.set(-w / 2 + 0.4, 0, -4.4);
  shelf.rotation.y = Math.PI / 2;
  root.add(shelf);

  // Teile-Lager (zweites, großes Regal; sichtbar mit Ausbau)
  const warehouse = shelf.clone();
  warehouse.position.set(-w / 2 + 0.4, 0, -1.2);
  warehouse.visible = false;
  root.add(warehouse);

  // Diagnose-Scanner (Rollwagen mit Bildschirm)
  const scanner = new THREE.Group();
  const cart = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.45), metal);
  cart.position.y = 0.45;
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.04), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, emissive: 0x2aa3ff, emissiveIntensity: 0.9 }));
  screen.position.set(0, 1.15, 0);
  screen.rotation.x = -0.2;
  scanner.add(cart, screen);
  scanner.position.set(2.2, 0, -4.6);
  scanner.visible = false;
  root.add(scanner);

  /* ---------------- Prüfstand ---------------- */
  const dyno = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.03, 6.2), new THREE.MeshStandardMaterial({ color: 0x24262a, metalness: 0.7, roughness: 0.45 }));
  plate.position.y = 0.015;
  plate.receiveShadow = true;
  dyno.add(plate);
  const rollerMat = new THREE.MeshStandardMaterial({ color: 0x9a9da3, metalness: 0.9, roughness: 0.25 });
  const dynoRollers: THREE.Mesh[] = [];
  const rollerGeo = new THREE.CylinderGeometry(0.16, 0.16, 2.3, 20);
  rollerGeo.rotateZ(Math.PI / 2);
  for (const axle of [-1, 1]) for (const o of [-0.22, 0.22]) {
    const r = new THREE.Mesh(rollerGeo, rollerMat);
    r.position.set(0, -0.07, axle * 1.35 + o);
    dyno.add(r);
    dynoRollers.push(r);
  }
  const fan = new THREE.Group();
  const fanBox = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 0.4), metal);
  fanBox.position.y = 0.8;
  const fanRing = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.05, 8, 24), handleMats[0]);
  fanRing.position.set(0, 0.8, 0.21);
  fan.add(fanBox, fanRing);
  fan.position.set(0, 0, 3.9);
  fan.rotation.y = Math.PI;
  dyno.add(fan);
  const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.05), new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xff7a1a, emissiveIntensity: 0.5 }));
  monitor.position.set(-2.1, 1.5, 1.2);
  monitor.rotation.y = Math.PI / 2.5;
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 0.06), metal);
  stand.position.set(-2.1, 0.6, 1.2);
  dyno.add(monitor, stand);
  dyno.position.copy(BAYS.dyno);
  dyno.visible = false;
  root.add(dyno);

  /* ---------------- Lackierkabine ---------------- */
  const booth = new THREE.Group();
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xbfd7ff, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xdcdcdc, roughness: 0.4, metalness: 0.4 });
  const bw = 3.2, bd = 5.6, bh = 3.2;
  const glassGeo = new THREE.BoxGeometry(bw, bh, bd);
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.y = bh / 2;
  booth.add(glass);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, bh, 0.1), frameMat);
    post.position.set((sx * bw) / 2, bh / 2, (sz * bd) / 2);
    booth.add(post);
  }
  const boothLight = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.4, 0.05, bd - 0.4), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.8 }));
  boothLight.position.y = bh - 0.05;
  booth.add(boothLight);
  booth.position.copy(BAYS.booth);
  booth.visible = false;
  root.add(booth);

  /* ---------------- Zweite Hebebühne (Markierung) ---------------- */
  const lift2Spot = new THREE.Group();
  root.add(lift2Spot);

  /* ---------------- Showroom-Akzent ---------------- */
  const showroom = new THREE.Group();
  const spotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe2c4, emissiveIntensity: 2 });
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.2, 12), spotMat);
    s.position.set(PARKING[i].x, h - 0.75, PARKING[i].z + 1.2);
    showroom.add(s);
  }
  const showSign = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), new THREE.MeshBasicMaterial({ map: signTexture('SHOWROOM', 'FOR SALE'), transparent: true, toneMapped: false }));
  showSign.position.set(w / 2 - 0.05, 3.4, 2.5);
  showSign.rotation.y = -Math.PI / 2;
  showroom.add(showSign);
  showroom.visible = false;
  root.add(showroom);

  return { root, dyno, dynoRollers, booth, lift2Spot, toolChests, showroom, scanner, warehouse, neon, setReflections };
}
