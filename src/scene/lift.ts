import * as THREE from 'three';

/** 2-Säulen-Hebebühne. `height` wird weich auf `target` animiert; das Auto liest `height`. */
export class Lift {
  readonly group = new THREE.Group();
  height = 0;
  target = 0;
  private carriages: THREE.Group[] = [];
  private moving = false;
  onMoveChange?: (moving: boolean) => void;

  constructor(color = 0xff7a1a) {
    const postMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.3 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x3b3e44, roughness: 0.5, metalness: 0.7 });
    const pad = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    const warn = new THREE.MeshStandardMaterial({ color: 0xf2c300, roughness: 0.6 });
    this.group.name = 'lift';
    const postGeo = new THREE.BoxGeometry(0.28, 3.4, 0.32);
    const baseGeo = new THREE.BoxGeometry(0.6, 0.04, 0.7);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(side * 1.55, 1.7, 0);
      post.castShadow = true;
      this.group.add(post);
      const base = new THREE.Mesh(baseGeo, steel);
      base.position.set(side * 1.55, 0.02, 0);
      this.group.add(base);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.12, 0.33), warn);
      stripe.position.set(side * 1.55, 0.25, 0);
      this.group.add(stripe);
      // Schlitten mit zwei Tragarmen
      const car = new THREE.Group();
      const sled = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.38), steel);
      sled.position.y = 0.2;
      car.add(sled);
      for (const dir of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.1), steel);
        arm.position.set(-side * 0.5, 0.08, dir * 0.55);
        arm.rotation.y = dir * side * 0.45;
        car.add(arm);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12), pad);
        p.position.set(-side * 0.92, 0.12, dir * 0.95);
        car.add(p);
      }
      car.position.set(side * 1.55, 0.04, 0);
      car.traverse((o) => (o.castShadow = true));
      this.carriages.push(car);
      this.group.add(car);
    }
    // Querträger oben
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.22), postMat);
    top.position.y = 3.45;
    this.group.add(top);
  }

  update(dt: number) {
    const diff = this.target - this.height;
    const moving = Math.abs(diff) > 0.005;
    if (moving !== this.moving) {
      this.moving = moving;
      this.onMoveChange?.(moving);
    }
    if (moving) this.height += Math.sign(diff) * Math.min(Math.abs(diff), dt * 0.45);
    for (const c of this.carriages) c.position.y = 0.04 + this.height;
  }
}
