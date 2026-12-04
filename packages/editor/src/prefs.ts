import { useSyncExternalStore } from 'react';

/**
 * Per-browser preferences. Everything lives in `localStorage` under `lme-` keys;
 * when storage is missing or refuses the write, the value is kept in memory for
 * the session instead, so nothing here can throw.
 */

type Listener = () => void;

const memory = new Map<string, string>();
const listeners = new Map<string, Set<Listener>>();

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readRaw(key: string): string | null {
  const kept = memory.get(key);
  if (kept !== undefined) return kept;
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeRaw(key: string, value: string | null): void {
  let stored = false;
  try {
    const target = storage();
    if (target) {
      if (value === null) target.removeItem(key);
      else target.setItem(key, value);
      stored = true;
    }
  } catch {
    stored = false;
  }
  if (stored || value === null) memory.delete(key);
  else memory.set(key, value);
  for (const listener of [...(listeners.get(key) ?? [])]) listener();
}

export interface Pref<T> {
  readonly key: string;
  get(): T;
  set(next: T | ((current: T) => T)): void;
  subscribe(listener: Listener): () => void;
}

/**
 * A stored value with change notification. `parse` turns whatever was stored
 * (possibly by an older version, possibly edited by hand) into a valid value.
 * `get()` returns the same object until the stored text changes, so it can be
 * used as a `useSyncExternalStore` snapshot.
 */
export function createPref<T>(key: string, fallback: T, parse: (value: unknown, fallback: T) => T = (value) => value as T): Pref<T> {
  let lastRaw: string | null | undefined;
  let lastValue = fallback;
  const get = (): T => {
    const raw = readRaw(key);
    if (raw === lastRaw) return lastValue;
    lastRaw = raw;
    if (raw === null) {
      lastValue = fallback;
      return lastValue;
    }
    try {
      lastValue = parse(JSON.parse(raw), fallback);
    } catch {
      lastValue = fallback;
    }
    return lastValue;
  };
  return {
    key,
    get,
    set(next) {
      const value = typeof next === 'function' ? (next as (current: T) => T)(get()) : next;
      let text: string | null = null;
      try {
        text = JSON.stringify(value) ?? null;
      } catch {
        return;
      }
      writeRaw(key, text);
    },
    subscribe(listener) {
      let set = listeners.get(key);
      if (!set) {
        set = new Set();
        listeners.set(key, set);
      }
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
  };
}

export function usePref<T>(pref: Pref<T>): T {
  return useSyncExternalStore(pref.subscribe, pref.get, pref.get);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

// ---------------------------------------------------------------------------
// Palette: collapsed categories, favourites, recently used, density
// ---------------------------------------------------------------------------

export interface PalettePrefs {
  collapsed: string[];
  favourites: string[];
  recents: string[];
  density: 'grid' | 'list';
}

export const MAX_RECENTS = 8;

const PALETTE_DEFAULT: PalettePrefs = { collapsed: [], favourites: [], recents: [], density: 'grid' };

export const palettePref = createPref<PalettePrefs>('lme-palette', PALETTE_DEFAULT, (value) => {
  if (!isRecord(value)) return PALETTE_DEFAULT;
  return {
    collapsed: strings(value.collapsed),
    favourites: strings(value.favourites),
    recents: strings(value.recents).slice(0, MAX_RECENTS),
    density: value.density === 'list' ? 'list' : 'grid',
  };
});

function toggled(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];
}

export function toggleFavourite(prefs: PalettePrefs, type: string): PalettePrefs {
  return { ...prefs, favourites: toggled(prefs.favourites, type) };
}

export function toggleCollapsed(prefs: PalettePrefs, category: string): PalettePrefs {
  return { ...prefs, collapsed: toggled(prefs.collapsed, category) };
}

/** Puts `type` first in the recently used list (newest first, no repeats, at most `MAX_RECENTS`). */
export function pushRecent(prefs: PalettePrefs, type: string): PalettePrefs {
  if (prefs.recents[0] === type) return prefs;
  return { ...prefs, recents: [type, ...prefs.recents.filter((entry) => entry !== type)].slice(0, MAX_RECENTS) };
}

/** Remembers that a widget was just used. */
export function rememberWidget(type: string): void {
  palettePref.set((current) => pushRecent(current, type));
}

// ---------------------------------------------------------------------------
// Panels: widths and open state
// ---------------------------------------------------------------------------

export type PanelSide = 'left' | 'right';

export const PANEL_LIMITS: Record<PanelSide, { min: number; max: number; initial: number }> = {
  left: { min: 220, max: 480, initial: 280 },
  right: { min: 260, max: 560, initial: 320 },
};

export interface PanelPrefs {
  left: number;
  right: number;
  leftOpen: boolean;
  rightOpen: boolean;
}

export function clampPanelWidth(side: PanelSide, width: number): number {
  const limits = PANEL_LIMITS[side];
  if (!Number.isFinite(width)) return limits.initial;
  return Math.round(Math.min(limits.max, Math.max(limits.min, width)));
}

const PANELS_DEFAULT: PanelPrefs = {
  left: PANEL_LIMITS.left.initial,
  right: PANEL_LIMITS.right.initial,
  leftOpen: true,
  rightOpen: true,
};

export const panelsPref = createPref<PanelPrefs>('lme-panels', PANELS_DEFAULT, (value) => {
  if (!isRecord(value)) return PANELS_DEFAULT;
  return {
    left: clampPanelWidth('left', Number(value.left ?? PANEL_LIMITS.left.initial)),
    right: clampPanelWidth('right', Number(value.right ?? PANEL_LIMITS.right.initial)),
    leftOpen: value.leftOpen !== false,
    rightOpen: value.rightOpen !== false,
  };
});

export function setPanelWidth(side: PanelSide, width: number): void {
  panelsPref.set((current) => ({ ...current, [side]: clampPanelWidth(side, width) }));
}

export function resetPanelWidth(side: PanelSide): void {
  panelsPref.set((current) => ({ ...current, [side]: PANEL_LIMITS[side].initial }));
}

export function setPanelOpen(side: PanelSide, open: boolean): void {
  panelsPref.set((current) => ({ ...current, [side === 'left' ? 'leftOpen' : 'rightOpen']: open }));
}

/** `Ctrl/Cmd+\`: hides both panels when either is showing, shows both otherwise. */
export function toggleBothPanels(): void {
  panelsPref.set((current) => {
    const open = !(current.leftOpen || current.rightOpen);
    return { ...current, leftOpen: open, rightOpen: open };
  });
}

// ---------------------------------------------------------------------------
// Right-panel sections (open or closed, per widget type), theme
// ---------------------------------------------------------------------------

export const sectionsPref = createPref<Record<string, boolean>>('lme-sections', {}, (value) => {
  if (!isRecord(value)) return {};
  const out: Record<string, boolean> = {};
  for (const [key, open] of Object.entries(value)) if (typeof open === 'boolean') out[key] = open;
  return out;
});

export function setSectionOpen(key: string, open: boolean): void {
  sectionsPref.set((current) => ({ ...current, [key]: open }));
}

export type ThemeMode = 'light' | 'dark' | 'auto';

/** `null` until the user picks a theme in the editor; the `theme` prop applies until then. */
export const themePref = createPref<ThemeMode | null>('lme-theme', null, (value) =>
  value === 'light' || value === 'dark' || value === 'auto' ? value : null,
);
