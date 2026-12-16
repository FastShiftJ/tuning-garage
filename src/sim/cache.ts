import { simulateAccel, simulateLap, type AccelResult, type LapResult } from './performance';
import type { OwnedCar } from './types';
import { carSignature, computeStats, type CarStats } from './vehicle';

/** Kleine LRU-Caches, damit UI und Auftragsprüfung Simulationen nicht ständig wiederholen. */
class Lru<T> {
  private map = new Map<string, T>();
  constructor(private max: number) {}
  get(key: string, make: () => T): T {
    const hit = this.map.get(key);
    if (hit !== undefined) {
      this.map.delete(key);
      this.map.set(key, hit);
      return hit;
    }
    const v = make();
    this.map.set(key, v);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
    return v;
  }
}

const statsCache = new Lru<CarStats>(200);
const accelCache = new Lru<AccelResult>(80);
const lapCache = new Lru<LapResult>(60);

export const perf = {
  stats: (car: OwnedCar) => statsCache.get(carSignature(car), () => computeStats(car)),
  accel: (car: OwnedCar) => accelCache.get(carSignature(car), () => simulateAccel(perf.stats(car))),
  lap: (car: OwnedCar) => lapCache.get(carSignature(car), () => simulateLap(perf.stats(car))),
};
