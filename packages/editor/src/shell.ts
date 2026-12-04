import type { NodeTemplate, Placement } from '@mimicak/pageloom-core';
import { templatesOf, type AnyBlock } from './blocks';
import { panelsPref, rememberWidget, setPanelOpen, toggleBothPanels, type PanelSide } from './prefs';
import { nodeTitle } from './selectors';
import { locate, type EditorStore } from './store';

/**
 * State of the editor's own chrome (which tab, which dialog, toasts, zoom).
 * It is not part of the document and never undone, so it lives next to the
 * editor store rather than in it.
 */

export type LeftTab = 'add' | 'blocks' | 'layers';

export type Overlay =
  | { kind: 'command' }
  /** Quick insert at a place; `placement: null` means "after the selection". `x`/`y` are editor-window px. */
  | { kind: 'insert'; placement: Placement | null; x: number; y: number }
  | { kind: 'blocks'; placement: Placement | null }
  | { kind: 'save-block'; nodeId: string }
  | { kind: 'shortcuts' }
  | { kind: 'settings' }
  | { kind: 'revisions' }
  | { kind: 'exit' };

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error';
  message: string;
  action?: { label: string; run(): void };
  /** Milliseconds on screen. Default 4000, 7000 with an action. */
  duration?: number;
}

export type Zoom = 'fit' | number;

export const ZOOM_STEPS = [50, 75, 90, 100, 125, 150] as const;
export const ZOOM_MIN = 50;
export const ZOOM_MAX = 150;

export interface ShellState {
  leftTab: LeftTab;
  overlay: Overlay | null;
  toasts: Toast[];
  /** `fit`: as large as fits, never above 100%. A number is a percentage. */
  zoom: Zoom;
  /** Canvas width set by dragging the canvas edge; `null` follows the breakpoint. */
  customWidth: number | null;
  /** The window is too narrow for docked panels: they open over the canvas instead. */
  narrow: boolean;
  /** Which panels are open while `narrow`. When not narrow the remembered preference decides. */
  overlayPanels: { left: boolean; right: boolean };
}

/** Whether a side panel is open: the overlay state in a narrow window, else the remembered preference. */
export function panelOpen(state: Pick<ShellState, 'narrow' | 'overlayPanels'>, side: PanelSide, prefs = panelsPref.get()): boolean {
  if (state.narrow) return state.overlayPanels[side];
  return side === 'left' ? prefs.leftOpen : prefs.rightOpen;
}

export interface Shell {
  getState(): ShellState;
  subscribe(listener: () => void): () => void;
  setLeftTab(tab: LeftTab): void;
  open(overlay: Overlay): void;
  close(): void;
  notify(toast: Omit<Toast, 'id'>): number;
  dismiss(id: number): void;
  setZoom(zoom: Zoom): void;
  zoomBy(direction: 1 | -1, current: number): void;
  setCustomWidth(width: number | null): void;
  setNarrow(narrow: boolean): void;
  /** Opens or closes one side panel (toggles it without `open`). */
  setPanel(side: PanelSide, open?: boolean): void;
  /** `Ctrl/Cmd+\`: hides both panels when either is showing, shows both otherwise. */
  togglePanels(): void;
}

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value)));
}

/** The next zoom step above or below `current` (a percentage). */
export function nextZoom(current: number, direction: 1 | -1): number {
  const steps = ZOOM_STEPS as readonly number[];
  if (direction > 0) return steps.find((step) => step > current + 0.5) ?? ZOOM_MAX;
  return [...steps].reverse().find((step) => step < current - 0.5) ?? ZOOM_MIN;
}

export function createShell(): Shell {
  const listeners = new Set<() => void>();
  let state: ShellState = {
    leftTab: 'add',
    overlay: null,
    toasts: [],
    zoom: 'fit',
    customWidth: null,
    narrow: false,
    overlayPanels: { left: false, right: false },
  };
  let nextId = 1;
  const set = (patch: Partial<ShellState>) => {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener();
  };
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setLeftTab(tab) {
      if (tab !== state.leftTab) set({ leftTab: tab });
    },
    open(overlay) {
      set({ overlay });
    },
    close() {
      if (state.overlay) set({ overlay: null });
    },
    notify(toast) {
      const id = nextId++;
      // The same message twice in a row replaces the first instead of stacking.
      const rest = state.toasts.filter((entry) => entry.message !== toast.message).slice(-3);
      set({ toasts: [...rest, { ...toast, id }] });
      return id;
    },
    dismiss(id) {
      if (state.toasts.some((toast) => toast.id === id)) set({ toasts: state.toasts.filter((toast) => toast.id !== id) });
    },
    setZoom(zoom) {
      const next = zoom === 'fit' ? 'fit' : clampZoom(zoom);
      if (next !== state.zoom) set({ zoom: next });
    },
    zoomBy(direction, current) {
      set({ zoom: nextZoom(current, direction) });
    },
    setCustomWidth(width) {
      const next = width === null ? null : Math.round(Math.min(3840, Math.max(240, width)));
      if (next !== state.customWidth) set({ customWidth: next });
    },
    setNarrow(narrow) {
      // Overlay panels start closed, so they never cover the page unasked.
      if (narrow !== state.narrow) set({ narrow, overlayPanels: { left: false, right: false } });
    },
    setPanel(side, open) {
      const next = open ?? !panelOpen(state, side);
      if (!state.narrow) {
        setPanelOpen(side, next);
        return;
      }
      if (state.overlayPanels[side] === next) return;
      // One overlay at a time: two would hide the page completely.
      set({ overlayPanels: { left: false, right: false, [side]: next } });
    },
    togglePanels() {
      if (!state.narrow) {
        toggleBothPanels();
        return;
      }
      const any = state.overlayPanels.left || state.overlayPanels.right;
      set({ overlayPanels: { left: !any, right: false } });
    },
  };
}

// ---------------------------------------------------------------------------
// Actions: store operations plus the feedback the user gets for them
// ---------------------------------------------------------------------------

export interface EditorActions {
  /** Inserts a widget; says why when it cannot go there. Returns the new node id. */
  insertWidget(type: string, placement?: Placement | null): string | null;
  insertBlock(block: Pick<AnyBlock, 'title' | 'template'>, placement?: Placement | null): string[] | null;
  insertTemplate(title: string, template: NodeTemplate | NodeTemplate[], placement?: Placement | null): string[] | null;
  deleteNode(id: string): void;
  duplicateNode(id: string): void;
  wrapInContainer(id: string): void;
  save(): Promise<boolean>;
  publish(): Promise<boolean>;
}

export function createActions(store: EditorStore, shell: Shell): EditorActions {
  const undo = { label: 'Undo', run: () => store.undo() };
  const title = (id: string): string => {
    const node = locate(store.getState().document, id)?.node;
    return node ? nodeTitle(store.config, node) : 'Element';
  };

  const actions: EditorActions = {
    insertWidget(type, placement) {
      const name = store.config.registry.get(type)?.title ?? type;
      const id = store.insertWidget(type, placement ?? undefined);
      if (id) rememberWidget(type);
      else {
        shell.notify({
          kind: 'error',
          message: `${name} cannot be placed here. Select a place that accepts it, or drag it onto the page.`,
        });
      }
      return id;
    },

    insertTemplate(name, template, placement) {
      const ids = store.insertTemplate(template, placement ?? undefined);
      if (!ids) {
        const missing = (Array.isArray(template) ? template : [template]).find((item) => !store.config.registry.has(item.type));
        shell.notify({
          kind: 'error',
          message: missing
            ? `${name} uses the widget “${missing.type}”, which is not registered in this app.`
            : `${name} cannot be placed here. Select a place that accepts it.`,
        });
      }
      return ids;
    },

    insertBlock(block, placement) {
      const ids = actions.insertTemplate(block.title, templatesOf(block), placement);
      if (ids) shell.notify({ kind: 'success', message: `${block.title} added.`, action: undo });
      return ids;
    },

    deleteNode(id) {
      const location = locate(store.getState().document, id);
      if (!location) return;
      if (location.node.meta?.locked) {
        shell.notify({ kind: 'info', message: `${title(id)} is locked. Unlock it in Layers to delete it.` });
        return;
      }
      const name = title(id);
      store.removeNode(id);
      shell.notify({ kind: 'info', message: `${name} deleted.`, action: undo });
    },

    duplicateNode(id) {
      if (!store.duplicateNode(id)) shell.notify({ kind: 'error', message: `${title(id)} cannot be duplicated here.` });
    },

    wrapInContainer(id) {
      const name = title(id);
      if (!store.wrapInContainer(id)) shell.notify({ kind: 'error', message: `${name} cannot be wrapped in a container here.` });
    },

    async save() {
      const state = store.getState();
      if (state.document === state.savedDocument && !state.problem) {
        shell.notify({ kind: 'info', message: 'Nothing to save: the draft is up to date.' });
        return true;
      }
      const ok = await store.save();
      if (ok) shell.notify({ kind: 'success', message: 'Draft saved.' });
      return ok;
    },

    async publish() {
      const ok = await store.publish();
      if (ok) shell.notify({ kind: 'success', message: 'Published. The page is live.' });
      return ok;
    },
  };
  return actions;
}
