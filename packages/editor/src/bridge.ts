import { BRIDGE_GLOBAL, type EditorBridge, type EditorBridgeState } from '@mimicak/pageloom-core';
import type { EditorStore } from './store';

/**
 * The object the page inside the canvas iframe reads from `window.parent`.
 * `getState()` returns the same object until one of its four fields changes, so
 * it can be used directly as a `useSyncExternalStore` snapshot.
 */
export function createBridge(store: EditorStore): EditorBridge {
  let snapshot: EditorBridgeState | null = null;

  const read = (): EditorBridgeState => {
    const state = store.getState();
    if (
      !snapshot ||
      snapshot.document !== state.document ||
      snapshot.selection !== state.selection ||
      snapshot.breakpoint !== state.breakpoint ||
      snapshot.pageKey !== state.pageKey
    ) {
      snapshot = {
        pageKey: state.pageKey,
        document: state.document,
        selection: state.selection,
        breakpoint: state.breakpoint,
      };
    }
    return snapshot;
  };

  return {
    version: 1,
    getState: read,
    subscribe(listener) {
      let last = read();
      return store.subscribe(() => {
        const next = read();
        if (next !== last) {
          last = next;
          listener();
        }
      });
    },
    registerEditable: (registration) => store.registerEditable(registration),
    registerRegion: (registration) => store.registerRegion(registration),
    canvasReady(info) {
      if (info.pageKey === store.getState().pageKey) store.setCanvasReady(true);
    },
  };
}

type BridgeHost = Record<string, unknown>;

/** Puts the bridge on the editor window. Returns a function that removes it again. */
export function installBridge(bridge: EditorBridge, target: Window = window): () => void {
  const host = target as unknown as BridgeHost;
  host[BRIDGE_GLOBAL] = bridge;
  return () => {
    // Another editor may have taken over since: only remove our own.
    if (host[BRIDGE_GLOBAL] === bridge) delete host[BRIDGE_GLOBAL];
  };
}
