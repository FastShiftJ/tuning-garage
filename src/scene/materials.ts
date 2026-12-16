import * as THREE from 'three';
import type { Finish, PaintState } from '../sim/types';
import { carbonTexture } from './textures';

/** Lackparameter je Finish (MeshPhysicalMaterial mit Clearcoat) */
export const FINISH_PARAMS: Record<Finish, { metalness: number; roughness: number; clearcoat: number; clearcoatRoughness: number; iridescence?: number }> = {
  gloss: { metalness: 0.05, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03 },
  metallic: { metalness: 0.65, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05 },
  pearl: { metalness: 0.35, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 0.7 },
  satin: { metalness: 0.4, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.45 },
  matte: { metalness: 0.15, roughness: 0.82, clearcoat: 0, clearcoatRoughness: 1 },
};

export function makePaintMaterial(paint: PaintState): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ name: 'paint' });
  applyPaint(m, paint);
  return m;
}

export function applyPaint(m: THREE.MeshPhysicalMaterial, paint: Pick<PaintState, 'color' | 'finish' | 'wrap'>) {
  const p = FINISH_PARAMS[paint.finish];
  m.color.set(paint.color);
  m.metalness = p.metalness;
  m.roughness = paint.wrap ? Math.min(1, p.roughness + 0.08) : p.roughness;
  m.clearcoat = paint.wrap ? p.clearcoat * 0.6 : p.clearcoat;
  m.clearcoatRoughness = p.clearcoatRoughness;
  m.iridescence = p.iridescence ?? 0;
  m.iridescenceIOR = 1.6;
  m.envMapIntensity = 1.1;
  m.needsUpdate = true;
}

let shared: ReturnType<typeof createShared> | null = null;

function createShared() {
  const carbonMap = carbonTexture();
  return {
    glass: new THREE.MeshPhysicalMaterial({ color: 0x05070a, metalness: 0.0, roughness: 0.08, clearcoat: 0.6, clearcoatRoughness: 0.05, envMapIntensity: 0.45 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.55, metalness: 0.2 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.75 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.12 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x141415, roughness: 0.92 }),
    slick: new THREE.MeshStandardMaterial({ color: 0x19191a, roughness: 0.6 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x8c8f94, metalness: 0.85, roughness: 0.35 }),
    carbon: new THREE.MeshPhysicalMaterial({ map: carbonMap, color: 0xffffff, roughness: 0.35, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }),
    headlight: new THREE.MeshStandardMaterial({ color: 0xe8f1ff, emissive: 0xdfeaff, emissiveIntensity: 1.6, roughness: 0.2 }),
    taillight: new THREE.MeshStandardMaterial({ color: 0x660000, emissive: 0xff1a1a, emissiveIntensity: 1.2, roughness: 0.3 }),
    exhaustInner: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 }),
    rims: [
      new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.9, roughness: 0.3 }),
      new THREE.MeshStandardMaterial({ color: 0x4a4d52, metalness: 0.8, roughness: 0.35 }),
      new THREE.MeshStandardMaterial({ color: 0x9a7a4a, metalness: 0.9, roughness: 0.3 }),
      new THREE.MeshStandardMaterial({ color: 0x1a1a1c, metalness: 0.7, roughness: 0.3 }),
    ],
    calipers: [
      new THREE.MeshStandardMaterial({ color: 0x55585e, metalness: 0.5, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.35, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.35, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0xf2c300, roughness: 0.35, metalness: 0.2 }),
    ],
    exhaustTips: [
      new THREE.MeshStandardMaterial({ color: 0x8a8d92, metalness: 0.9, roughness: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0xd8dadd, metalness: 1, roughness: 0.15 }),
      new THREE.MeshStandardMaterial({ color: 0x2a2b2e, metalness: 0.9, roughness: 0.3 }),
      new THREE.MeshStandardMaterial({ color: 0x7f6ad8, metalness: 1, roughness: 0.2, emissive: 0x1a0f40, emissiveIntensity: 0.4 }),
    ],
  };
}

export function sharedMaterials() {
  return (shared ??= createShared());
}
