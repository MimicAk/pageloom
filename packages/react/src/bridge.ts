import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { BRIDGE_GLOBAL, type EditorBridge, type LoomDocument } from '@mimicak/pageloom-core';

const noop = () => {};

/** The editor's bridge when this window is the editor's canvas iframe; null otherwise (and on the server). */
export function getBridge(): EditorBridge | null {
  if (typeof window === 'undefined') return null;
  try {
    const parent = window.parent;
    if (!parent || parent === window) return null;
    const bridge = (parent as unknown as Record<string, unknown>)[BRIDGE_GLOBAL] as EditorBridge | undefined;
    if (!bridge || typeof bridge.getState !== 'function' || typeof bridge.subscribe !== 'function') return null;
    return bridge;
  } catch {
    // Cross-origin parent: not our editor.
    return null;
  }
}

function subscribeToBridge(listener: () => void): () => void {
  const bridge = getBridge();
  if (!bridge) return noop;
  try {
    return bridge.subscribe(listener) ?? noop;
  } catch {
    return noop;
  }
}

const getServerSnapshot = () => null;

/**
 * The editor's live document for `pageKey`, or null when the page is not being
 * edited. Null on the server and during hydration, so SSR output hydrates cleanly.
 */
export function useBridgeDocument(pageKey: string): { bridge: EditorBridge; document: LoomDocument } | null {
  const getSnapshot = useCallback((): LoomDocument | null => {
    const bridge = getBridge();
    if (!bridge) return null;
    try {
      const state = bridge.getState();
      return state && state.pageKey === pageKey && state.document ? state.document : null;
    } catch {
      return null;
    }
  }, [pageKey]);
  const document = useSyncExternalStore(subscribeToBridge, getSnapshot, getServerSnapshot);
  const bridge = document ? getBridge() : null;
  return bridge && document ? { bridge, document } : null;
}

/** Edit-mode side effects of a page: announce the canvas and keep it from navigating away. */
export function useCanvasEffects(bridge: EditorBridge | null, pageKey: string, ready: boolean): void {
  useEffect(() => {
    if (!bridge || !ready) return;
    try {
      bridge.canvasReady({ pageKey });
    } catch {
      /* the editor went away */
    }
  }, [bridge, pageKey, ready]);

  useEffect(() => {
    if (!bridge) return;
    const doc = window.document;
    const blockLinks = (event: Event) => {
      const target = event.target as Element | null;
      if (target && typeof target.closest === 'function' && target.closest('a[href], area[href]')) {
        event.preventDefault();
      }
    };
    const blockSubmit = (event: Event) => event.preventDefault();
    doc.addEventListener('click', blockLinks, true);
    doc.addEventListener('auxclick', blockLinks, true);
    doc.addEventListener('submit', blockSubmit, true);
    return () => {
      doc.removeEventListener('click', blockLinks, true);
      doc.removeEventListener('auxclick', blockLinks, true);
      doc.removeEventListener('submit', blockSubmit, true);
    };
  }, [bridge]);
}
