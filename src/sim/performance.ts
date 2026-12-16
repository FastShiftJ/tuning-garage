import { BALANCE } from '../data/balance';
import { TRACK } from '../data/track';
import { buildTorqueCurve, torqueAt, type TorqueCurve } from './dyno';
import type { CarStats } from './vehicle';

const P = BALANCE.physics;
const GEAR_SPREAD: Record<number, number> = { 4: 2.9, 5: 3.4, 6: 4.1, 7: 4.7, 8: 5.6 };
const WEIGHT_TRANSFER = 0.2; // Schwerpunkthöhe / Radstand

export interface Drive {
  stats: CarStats;
  curve: TorqueCurve;
  ratios: number[]; // Gesamtübersetzung je Gang (inkl. Achse)
  mass: number; // inkl. Fahrer
}

export function makeDrive(stats: CarStats): Drive {
  const curve = buildTorqueCurve(stats, 50);
  const r = P.wheelRadiusM;
  const vDesign = stats.topSpeedDesignKmh / 3.6;
  const top = (stats.redline * 0.96 * 2 * Math.PI * r) / (60 * vDesign);
  const spread = GEAR_SPREAD[stats.gears] ?? 4;
  const ratios: number[] = [];
  for (let i = 0; i < stats.gears; i++) {
    const f = (stats.gears - 1 - i) / (stats.gears - 1);
    // Progressive Abstufung: unten größere Sprünge
    ratios.push(top * Math.pow(spread, Math.pow(f, 0.9)));
  }
  return { stats, curve, ratios, mass: stats.massKg + P.driverMassKg };
}

export function rpmAt(d: Drive, v: number, gear: number): number {
  return (v / (2 * Math.PI * P.wheelRadiusM)) * 60 * d.ratios[gear];
}

export function wheelForce(d: Drive, rpm: number, gear: number): number {
  return (torqueAt(d.curve, rpm) * d.ratios[gear] * P.drivetrainEfficiency) / P.wheelRadiusM;
}

/** Beste Antriebskraft bei Geschwindigkeit v (ideale Gangwahl) */
export function bestDrive(d: Drive, v: number): { force: number; gear: number; rpm: number } {
  let best = { force: 0, gear: d.ratios.length - 1, rpm: d.stats.idleRpm };
  const launch = d.stats.peakPowerRpm * P.launchRpmFactor;
  for (let g = 0; g < d.ratios.length; g++) {
    let rpm = rpmAt(d, v, g);
    if (rpm > d.stats.redline) continue;
    if (g === 0) rpm = Math.max(rpm, launch);
    if (rpm < d.stats.idleRpm) continue;
    const f = wheelForce(d, rpm, g);
    if (f > best.force) best = { force: f, gear: g, rpm };
  }
  return best;
}

function drivenNormalForce(d: Drive, a: number, downforce: number): number {
  const m = d.mass;
  const s = d.stats;
  switch (s.drivetrain) {
    case 'FWD':
      return Math.max(0.2 * m * P.g, m * P.g * s.frontWeight - WEIGHT_TRANSFER * m * a) + downforce * 0.45;
    case 'RWD':
      return m * P.g * (1 - s.frontWeight) + WEIGHT_TRANSFER * m * a + downforce * 0.55;
    default:
      return m * P.g + downforce;
  }
}

const resist = (d: Drive, v: number) => 0.5 * P.airDensity * d.stats.cdA * v * v + P.rollingResistance * d.mass * P.g;
const downforceAt = (d: Drive, v: number) => 0.5 * P.airDensity * d.stats.clA * v * v;

export interface AccelSample { t: number; v: number; rpm: number; gear: number; }
export interface AccelResult {
  t0100: number;
  t0200: number | null;
  t400m: number;
  v400m: number;
  topSpeedKmh: number;
  brake1000: number; // Bremsweg 100–0 in m
  samples: AccelSample[];
}

/** Zeitschritt-Simulation 0–100 / 0–200 / Viertelmeile inkl. Traktion, Schaltpausen und Luftwiderstand. */
export function simulateAccel(stats: CarStats): AccelResult {
  const d = makeDrive(stats);
  const dt = 0.005;
  let t = 0, v = 0, x = 0, gear = 0, shiftTimer = 0, a = 0;
  let t0100 = NaN, t0200: number | null = null, t400m = NaN, v400m = 0;
  const samples: AccelSample[] = [];
  const launch = stats.peakPowerRpm * P.launchRpmFactor;
  let nextSample = 0;
  while (t < 60) {
    let rpm = rpmAt(d, v, gear);
    if (gear === 0) rpm = Math.max(rpm, launch);
    let drive = 0;
    if (shiftTimer > 0) {
      shiftTimer -= dt;
      rpm = Math.max(rpmAt(d, v, gear), stats.idleRpm);
    } else {
      drive = wheelForce(d, Math.min(rpm, stats.redline), gear);
      const df = downforceAt(d, v);
      const traction = stats.grip * drivenNormalForce(d, a, df);
      drive = Math.min(drive, traction);
      // Schaltlogik: am Begrenzer oder wenn der nächste Gang mehr Zugkraft hat
      if (gear < d.ratios.length - 1) {
        const rpmNext = rpmAt(d, v, gear + 1);
        const fNext = rpmNext > stats.idleRpm ? wheelForce(d, rpmNext, gear + 1) : 0;
        if (rpm >= stats.redline * 0.985 || (rpmAt(d, v, gear) > launch && fNext > wheelForce(d, rpm, gear))) {
          gear++;
          shiftTimer = stats.shiftTime;
        }
      }
      if (rpm >= stats.redline && gear === d.ratios.length - 1) drive = 0;
    }
    a = (drive - resist(d, v)) / d.mass;
    v = Math.max(0, v + a * dt);
    x += v * dt;
    t += dt;
    if (t >= nextSample) {
      samples.push({ t, v, rpm: Math.min(rpm, stats.redline), gear: gear + 1 });
      nextSample += 0.05;
    }
    if (isNaN(t0100) && v >= 100 / 3.6) t0100 = t;
    if (t0200 === null && v >= 200 / 3.6) t0200 = t;
    if (isNaN(t400m) && x >= 402.3) { t400m = t; v400m = v * 3.6; }
    if (!isNaN(t0100) && !isNaN(t400m) && (t0200 !== null || t > 40)) break;
  }
  return {
    t0100: isNaN(t0100) ? 99 : t0100,
    t0200,
    t400m: isNaN(t400m) ? 99 : t400m,
    v400m,
    topSpeedKmh: topSpeed(d),
    brake1000: brakingDistance(d, 100 / 3.6),
    samples,
  };
}

export function topSpeed(d: Drive): number {
  let vTop = 0;
  for (let v = 10; v < 140; v += 0.25) {
    const f = bestDrive(d, v).force;
    if (f > resist(d, v)) vTop = v;
    else if (vTop > 0 && v > vTop + 5) break;
  }
  return vTop * 3.6;
}

function brakeDecel(d: Drive, v: number): number {
  const df = downforceAt(d, v);
  return (d.stats.grip * d.stats.brake * (d.mass * P.g + df) + resist(d, v)) / d.mass;
}

export function brakingDistance(d: Drive, v0: number): number {
  let v = v0, x = 0;
  const dt = 0.002;
  while (v > 0) {
    v -= brakeDecel(d, v) * dt;
    x += Math.max(0, v) * dt;
  }
  return x;
}

/* ------------------------------------------------------------------ */
/*                        Teststrecke (Lap-Sim)                        */
/* ------------------------------------------------------------------ */

export interface TrackGeo {
  ds: number;
  n: number;
  x: Float32Array;
  y: Float32Array;
  k: Float32Array; // Krümmung (1/R), vorzeichenbehaftet
  length: number;
}

let trackCache: TrackGeo | null = null;

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function getTrack(): TrackGeo {
  if (trackCache) return trackCache;
  const pts = TRACK.points.map(([x, y]) => [x * TRACK.scale, y * TRACK.scale]);
  const dense: number[][] = [];
  const N = pts.length;
  for (let i = 0; i < N; i++) {
    const p0 = pts[(i - 1 + N) % N], p1 = pts[i], p2 = pts[(i + 1) % N], p3 = pts[(i + 2) % N];
    for (let s = 0; s < 40; s++) {
      const t = s / 40;
      dense.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  // Bogenlänge
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[cum.length - 1];
  const ds = 2;
  const n = Math.floor(length / ds);
  const x = new Float32Array(n), y = new Float32Array(n), k = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    while (cum[j + 1] < s) j++;
    const a = dense[j], b = dense[(j + 1) % dense.length];
    const f = (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
    x[i] = a[0] + (b[0] - a[0]) * f;
    y[i] = a[1] + (b[1] - a[1]) * f;
  }
  // Krümmung über Umkreis aus Punkten i-3, i, i+3
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - 3 + n) % n, c = (i + 3) % n;
    const ax = x[a], ay = y[a], bx = x[i], by = y[i], cx = x[c], cy = y[c];
    const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const la = Math.hypot(bx - ax, by - ay), lb = Math.hypot(cx - bx, cy - by), lc = Math.hypot(cx - ax, cy - ay);
    raw[i] = (2 * cross) / Math.max(1e-6, la * lb * lc);
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let o = -3; o <= 3; o++) s += raw[(i + o + n) % n];
    k[i] = s / 7;
  }
  trackCache = { ds, n, x, y, k, length };
  return trackCache;
}

export interface LapResult {
  time: number;
  vMaxKmh: number;
  vMinKmh: number;
  avgKmh: number;
  t: Float32Array; // Zeit an jedem Streckenpunkt
  v: Float32Array; // m/s
  rpm: Float32Array;
  gear: Uint8Array;
  sectors: number[];
}

/** Punktmassen-Rundenzeitsimulation: Kurvenlimit → Vorwärts (Beschleunigen) → Rückwärts (Bremsen). */
export function simulateLap(stats: CarStats): LapResult {
  const d = makeDrive(stats);
  const tr = getTrack();
  const n = tr.n, ds = tr.ds;
  const m = d.mass;
  const mu = stats.grip;
  const kAero = 0.5 * P.airDensity * stats.clA;

  // 1) Kurvengrenzgeschwindigkeit: m v² k = µ (m g + kAero v²)
  const vCorner = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.abs(tr.k[i]);
    const denom = m * k - mu * kAero;
    vCorner[i] = denom <= 1e-6 ? 120 : Math.min(120, Math.sqrt((mu * m * P.g) / denom));
  }
  const latUse = (v: number, i: number) => {
    const aLat = v * v * Math.abs(tr.k[i]);
    const aLatMax = mu * (P.g + (kAero * v * v) / m);
    const r = Math.min(1, aLat / aLatMax);
    return Math.sqrt(Math.max(0.05, 1 - r * r));
  };

  // 2) Vorwärts über zwei Runden (fliegender Start)
  const total = n * 2;
  const vf = new Float32Array(total);
  vf[0] = vCorner[0] * 0.8;
  for (let i = 1; i < total; i++) {
    const idx = (i - 1) % n;
    const v = vf[i - 1];
    const df = kAero * v * v;
    const drive = bestDrive(d, Math.max(v, 1)).force;
    const traction = mu * 1.05 * drivenNormalForce(d, 0, df) * latUse(v, idx);
    const a = (Math.min(drive, traction) - resist(d, v)) / m;
    vf[i] = Math.min(vCorner[i % n], Math.sqrt(Math.max(1, v * v + 2 * a * ds)));
  }
  // 3) Rückwärts (Bremsen)
  const vb = new Float32Array(total);
  vb[total - 1] = vf[total - 1];
  for (let i = total - 2; i >= 0; i--) {
    const idx = (i + 1) % n;
    const v = vb[i + 1];
    const dec = brakeDecel(d, v) * latUse(v, idx);
    vb[i] = Math.min(vf[i], Math.sqrt(v * v + 2 * dec * ds));
  }
  // zweite Runde auswerten
  const v = new Float32Array(n), t = new Float32Array(n), rpm = new Float32Array(n);
  const gear = new Uint8Array(n);
  let time = 0, vMax = 0, vMin = 999;
  for (let i = 0; i < n; i++) {
    v[i] = vb[n + i];
    const vNext = i + 1 < n ? vb[n + i + 1] : vb[n];
    t[i] = time;
    time += ds / Math.max(0.5, (v[i] + vNext) / 2);
    vMax = Math.max(vMax, v[i]);
    vMin = Math.min(vMin, v[i]);
    const bd = bestDrive(d, Math.max(v[i], 1));
    rpm[i] = Math.min(stats.redline, Math.max(stats.idleRpm, rpmAt(d, v[i], bd.gear)));
    gear[i] = bd.gear + 1;
  }
  const sectors = [Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1].map((i, s, arr) => (i === n - 1 ? time : t[i]) - (s > 0 ? t[arr[s - 1]] : 0));
  return { time, vMaxKmh: vMax * 3.6, vMinKmh: vMin * 3.6, avgKmh: (tr.length / time) * 3.6, t, v, rpm, gear, sectors };
}

export function formatLap(s: number): string {
  if (!isFinite(s) || s >= 600) return '–';
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest.toFixed(2).padStart(5, '0')}`;
}
