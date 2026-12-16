import { clamp, smoothstep } from './rng';
import type { DynoResult } from './types';
import type { CarStats } from './vehicle';

/** PS = Nm × U/min / 7023 */
export const PS_FACTOR = 7023;

export interface TorqueCurve {
  rpm: Float32Array;
  torque: Float32Array; // Nm
  step: number;
  min: number;
  max: number;
}

/** Normierte Drehmomentform 0..1 je Drehzahl (Saug- bzw. Turbocharakteristik). */
function shape(s: CarStats, rpm: number): number {
  const { idleRpm, peakTorqueRpm, peakPowerRpm, redline } = s;
  let t: number;
  if (s.aspiration === 'NA') {
    if (rpm < peakTorqueRpm) t = 0.66 + 0.34 * smoothstep(idleRpm, peakTorqueRpm, rpm);
    else if (rpm < peakPowerRpm) t = 1 - 0.1 * ((rpm - peakTorqueRpm) / Math.max(1, peakPowerRpm - peakTorqueRpm));
    else t = 0.9 - 0.28 * Math.pow((rpm - peakPowerRpm) / Math.max(1, redline - peakPowerRpm), 1.4);
  } else {
    const spoolStart = Math.max(idleRpm + 300, peakTorqueRpm * 0.55 + s.boostShiftRpm * 0.6);
    const fullBoost = Math.max(spoolStart + 400, peakTorqueRpm + s.boostShiftRpm);
    const plateauEnd = Math.max(fullBoost + 300, peakPowerRpm * 0.72);
    if (rpm < spoolStart) t = 0.4 + 0.1 * smoothstep(idleRpm, spoolStart, rpm);
    else if (rpm < fullBoost) t = 0.5 + 0.5 * smoothstep(spoolStart, fullBoost, rpm);
    else if (rpm < plateauEnd) t = 1 - 0.03 * ((rpm - fullBoost) / Math.max(1, plateauEnd - fullBoost));
    else if (rpm < peakPowerRpm) t = 0.97 - 0.2 * ((rpm - plateauEnd) / Math.max(1, peakPowerRpm - plateauEnd));
    else t = 0.77 - 0.25 * Math.pow((rpm - peakPowerRpm) / Math.max(1, redline - peakPowerRpm), 1.3);
  }
  if (rpm < peakTorqueRpm) t *= s.lowEndMult + (1 - s.lowEndMult) * smoothstep(idleRpm, peakTorqueRpm, rpm);
  return clamp(t, 0.05, 1.05);
}

/** Erzeugt die Drehmomentkurve und skaliert sie so, dass die Spitzenleistung exakt `powerPS` beträgt. */
export function buildTorqueCurve(s: CarStats, step = 50): TorqueCurve {
  const min = Math.round(s.idleRpm / step) * step;
  const max = s.redline;
  const n = Math.floor((max - min) / step) + 1;
  const rpm = new Float32Array(n);
  const torque = new Float32Array(n);
  let maxP = 0;
  for (let i = 0; i < n; i++) {
    rpm[i] = min + i * step;
    torque[i] = shape(s, rpm[i]);
    maxP = Math.max(maxP, torque[i] * rpm[i]);
  }
  const scale = (s.powerPS * PS_FACTOR) / maxP;
  for (let i = 0; i < n; i++) torque[i] *= scale;
  return { rpm, torque, step, min, max };
}

export function torqueAt(c: TorqueCurve, rpm: number): number {
  if (rpm <= c.min) return c.torque[0];
  if (rpm >= c.max) return c.torque[c.torque.length - 1];
  const f = (rpm - c.min) / c.step;
  const i = Math.floor(f);
  const t = f - i;
  return c.torque[i] * (1 - t) + c.torque[Math.min(i + 1, c.torque.length - 1)] * t;
}

/** Prüfstandslauf: liefert Leistung/Drehmoment in 100er-Schritten inklusive leichter Messstreuung. */
export function runDyno(s: CarStats, day: number, seed = 1): DynoResult {
  const curve = buildTorqueCurve(s, 50);
  const rpm: number[] = [];
  const powerPS: number[] = [];
  const torqueNm: number[] = [];
  const start = Math.max(1500, Math.ceil(s.idleRpm / 100) * 100 + 700);
  let peakPS = 0, peakPSRpm = 0, peakNm = 0, peakNmRpm = 0;
  for (let r = start; r <= s.redline; r += 100) {
    // Messrauschen ±0,6 %, deterministisch
    const noise = 1 + 0.006 * Math.sin(r * 0.0131 + seed * 1.7) * Math.cos(r * 0.0047 + seed);
    const tq = torqueAt(curve, r) * noise;
    const p = (tq * r) / PS_FACTOR;
    rpm.push(r);
    torqueNm.push(tq);
    powerPS.push(p);
    if (p > peakPS) { peakPS = p; peakPSRpm = r; }
    if (tq > peakNm) { peakNm = tq; peakNmRpm = r; }
  }
  return { rpm, powerPS, torqueNm, peakPS, peakPSRpm, peakNm, peakNmRpm, day };
}

export function peakTorque(s: CarStats): { nm: number; rpm: number } {
  const c = buildTorqueCurve(s, 50);
  let nm = 0, rpm = 0;
  for (let i = 0; i < c.rpm.length; i++) if (c.torque[i] > nm) { nm = c.torque[i]; rpm = c.rpm[i]; }
  return { nm, rpm };
}
