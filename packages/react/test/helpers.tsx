import type { ReactNode } from 'react';
import { vi } from 'vitest';
import {
  BRIDGE_GLOBAL,
  createEmptyDocument,
  defineLoom,
  type EditableRegistration,
  type EditorBridge,
  type EditorBridgeState,
  type NodeStyle,
  type NodeMeta,
  type RegionRegistration,
  type LoomConfig,
  type LoomDocument,
  type LoomNode,
  type WidgetDefinition,
} from '@mimicak/pageloom-core';
import { LoomProvider, builtinWidgets, type LoomProviderProps } from '../src/index';

export function makeConfig(extra: WidgetDefinition<any, any>[] = [], classPrefix?: string): LoomConfig {
  return defineLoom({ widgets: [...builtinWidgets, ...extra], classPrefix });
}

let counter = 0;

/** A node with a readable, predictable id. */
export function n(
  type: string,
  props: Record<string, unknown> = {},
  children?: LoomNode[],
  extra: { id?: string; style?: NodeStyle; meta?: NodeMeta; slots?: Record<string, LoomNode[]> } = {},
): LoomNode {
  counter += 1;
  const node: LoomNode = { id: extra.id ?? `n${counter}`, type, props };
  if (children) node.children = children;
  if (extra.style) node.style = extra.style;
  if (extra.meta) node.meta = extra.meta;
  if (extra.slots) node.slots = extra.slots;
  return node;
}

export function makeDocument(key: string, patch: Partial<LoomDocument> = {}): LoomDocument {
  return { ...createEmptyDocument(key), ...patch };
}

export function Providers({
  config,
  children,
  ...rest
}: { config: LoomConfig; children: ReactNode } & Partial<LoomProviderProps>) {
  return (
    <LoomProvider config={config} {...rest}>
      {children}
    </LoomProvider>
  );
}

export interface FakeBridge {
  bridge: EditorBridge;
  editables: Map<string, EditableRegistration>;
  regions: Map<string, RegionRegistration>;
  canvasReady: ReturnType<typeof vi.fn>;
  setDocument: (document: LoomDocument) => void;
  uninstall: () => void;
}

/** Makes this window look like the editor's canvas iframe: `window.parent` carries the bridge. */
export function installBridge(initial: LoomDocument): FakeBridge {
  let state: EditorBridgeState = { pageKey: initial.key, document: initial, selection: null, breakpoint: 'desktop' };
  const listeners = new Set<() => void>();
  const editables = new Map<string, EditableRegistration>();
  const regions = new Map<string, RegionRegistration>();
  const canvasReady = vi.fn();
  const bridge: EditorBridge = {
    version: 1,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    registerEditable(registration) {
      editables.set(registration.id, registration);
      return () => editables.delete(registration.id);
    },
    registerRegion(registration) {
      regions.set(registration.id, registration);
      return () => regions.delete(registration.id);
    },
    canvasReady,
  };
  Object.defineProperty(window, 'parent', { configurable: true, value: { [BRIDGE_GLOBAL]: bridge } });
  return {
    bridge,
    editables,
    regions,
    canvasReady,
    setDocument(document) {
      state = { ...state, document };
      for (const listener of [...listeners]) listener();
    },
    uninstall() {
      Object.defineProperty(window, 'parent', { configurable: true, value: window });
    },
  };
}
