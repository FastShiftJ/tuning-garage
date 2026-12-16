import { Game, SAVE_VERSION } from '../sim/game';
import type { GameState } from '../sim/types';
import type { Quality } from '../scene/stage';

const PREFIX = 'tuning-garage';
const SLOT_KEY = (slot: number) => `${PREFIX}:slot:${slot}`;
const SETTINGS_KEY = `${PREFIX}:settings`;
const LAST_SLOT_KEY = `${PREFIX}:lastSlot`;
export const SLOT_COUNT = 3;

export interface Settings {
  quality: Quality | 'auto';
  master: number;
  sfx: number;
  engine: number;
  showFps: boolean;
  autosave: boolean;
  reducedMotion: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'auto',
  master: 0.8,
  sfx: 0.8,
  engine: 0.7,
  showFps: false,
  autosave: true,
  reducedMotion: false,
};

export interface SlotMeta {
  slot: number;
  day: number;
  money: number;
  rep: number;
  cars: number;
  savedAt: number;
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function loadSettings(): Settings {
  const raw = safeGet(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings) {
  safeSet(SETTINGS_KEY, JSON.stringify(s));
}

/** Migration älterer Spielstände; ergänzt fehlende Felder mit Standardwerten. */
export function migrate(raw: unknown): GameState {
  if (!raw || typeof raw !== 'object') throw new Error('Ungültiger Spielstand');
  const s = raw as Partial<GameState>;
  if (typeof s.money !== 'number' || !Array.isArray(s.cars) || typeof s.day !== 'number') throw new Error('Spielstand unvollständig');
  const base = Game.newState(1);
  const merged: GameState = {
    ...base,
    ...s,
    upgrades: { ...base.upgrades, ...(s.upgrades ?? {}) },
    stats: { ...base.stats, ...(s.stats ?? {}) },
    // Ältere Spielstände: Tutorial nicht mehr aufdrängen
    tutorial: s.tutorial ?? { active: false, introSeen: true, flags: [] },
    version: SAVE_VERSION,
  } as GameState;
  return merged;
}

export function saveSlot(slot: number, state: GameState): boolean {
  state.savedAt = Date.now();
  const ok = safeSet(SLOT_KEY(slot), JSON.stringify(state));
  if (ok) safeSet(LAST_SLOT_KEY, String(slot));
  return ok;
}

export function loadSlot(slot: number): GameState | null {
  const raw = safeGet(SLOT_KEY(slot));
  if (!raw) return null;
  try {
    return migrate(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function deleteSlot(slot: number) {
  try {
    localStorage.removeItem(SLOT_KEY(slot));
  } catch {
    /* Speicher nicht verfügbar – nichts zu löschen */
  }
}

export function slotMeta(slot: number): SlotMeta | null {
  const raw = safeGet(SLOT_KEY(slot));
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as GameState;
    return { slot, day: s.day, money: s.money, rep: s.rep, cars: s.cars.length, savedAt: s.savedAt };
  } catch {
    return null;
  }
}

export function lastSlot(): number | null {
  const v = Number(safeGet(LAST_SLOT_KEY));
  return v >= 1 && v <= SLOT_COUNT ? v : null;
}

export function exportState(state: GameState) {
  const blob = new Blob([JSON.stringify({ format: 'tuning-garage-save', version: SAVE_VERSION, state }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tuning-garage-tag${state.day}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importStateFromFile(file: File): Promise<GameState> {
  const text = await file.text();
  const json = JSON.parse(text) as { format?: string; state?: unknown };
  return migrate(json.format === 'tuning-garage-save' ? json.state : json);
}
