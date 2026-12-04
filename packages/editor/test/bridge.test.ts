import { describe, expect, it, vi } from 'vitest';
import { BRIDGE_GLOBAL } from '@mimicak/pageloom-core';
import { createBridge, installBridge } from '../src/bridge';
import { loadedStore } from './helpers';

describe('editor bridge', () => {
  it('exposes the live document, selection, breakpoint and page key', async () => {
    const { store, ids } = await loadedStore();
    const bridge = createBridge(store);
    expect(bridge.version).toBe(1);
    expect(bridge.getState()).toEqual({
      pageKey: 'home',
      document: store.getState().document,
      selection: null,
      breakpoint: 'desktop',
    });
    store.select({ kind: 'node', id: ids.h1 });
    store.setBreakpoint('tablet');
    expect(bridge.getState()).toMatchObject({ selection: { kind: 'node', id: ids.h1 }, breakpoint: 'tablet' });
  });

  it('returns the same snapshot object until one of its fields changes', async () => {
    const { store, ids } = await loadedStore();
    const bridge = createBridge(store);
    const first = bridge.getState();
    store.setHover({ kind: 'node', id: ids.h1 });
    store.setPreview(true);
    expect(bridge.getState()).toBe(first);
    store.setProp({ kind: 'node', id: ids.h1 }, 'text', 'New');
    const second = bridge.getState();
    expect(second).not.toBe(first);
    expect(second.document).toBe(store.getState().document);
    expect(bridge.getState()).toBe(second);
  });

  it('notifies subscribers only for changes the canvas renders', async () => {
    const { store, ids } = await loadedStore();
    const bridge = createBridge(store);
    const listener = vi.fn();
    const unsubscribe = bridge.subscribe(listener);
    store.setHover({ kind: 'node', id: ids.h1 });
    store.setStyleState('hover');
    expect(listener).not.toHaveBeenCalled();
    store.removeNode(ids.text);
    expect(listener).toHaveBeenCalledTimes(1);
    store.setBreakpoint('mobile');
    expect(listener).toHaveBeenCalledTimes(2);
    store.undo();
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    store.redo();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('registers and unregisters regions and editables in the store', async () => {
    const { store } = await loadedStore();
    const bridge = createBridge(store);
    const offRegion = bridge.registerRegion({ id: 'sidebar', title: 'Sidebar', allowedChildren: ['text'] });
    const offEditable = bridge.registerEditable({
      id: 'hero',
      title: 'Hero',
      controls: { text: { type: 'text' } },
      defaultProps: { text: 'Hi' },
    });
    expect(store.getState().regions.sidebar).toMatchObject({ title: 'Sidebar' });
    expect(store.getState().editables.hero?.defaultProps).toEqual({ text: 'Hi' });
    offRegion();
    offEditable();
    expect(store.getState().regions).toEqual({});
    expect(store.getState().editables).toEqual({});
  });

  it('marks the canvas ready only for its own page', async () => {
    const { store } = await loadedStore();
    const bridge = createBridge(store);
    bridge.canvasReady({ pageKey: 'another' });
    expect(store.getState().canvasReady).toBe(false);
    bridge.canvasReady({ pageKey: 'home' });
    expect(store.getState().canvasReady).toBe(true);
  });

  it('installs itself on a window under the contract global and removes itself again', async () => {
    const { store } = await loadedStore();
    const bridge = createBridge(store);
    const host = {} as unknown as Window;
    const uninstall = installBridge(bridge, host);
    expect((host as unknown as Record<string, unknown>)[BRIDGE_GLOBAL]).toBe(bridge);

    // A second editor replacing the first must not be removed by the first one's cleanup.
    const other = createBridge(store);
    const uninstallOther = installBridge(other, host);
    uninstall();
    expect((host as unknown as Record<string, unknown>)[BRIDGE_GLOBAL]).toBe(other);
    uninstallOther();
    expect(BRIDGE_GLOBAL in (host as unknown as Record<string, unknown>)).toBe(false);
  });
});
