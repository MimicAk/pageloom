import { useContext, useMemo, useSyncExternalStore } from 'react';
import type { LoomConfig, WidgetDefinition, WidgetRegistry } from '@mimicak/pageloom-core';
import { LoomContext } from './context';

const noopSubscribe = () => () => {};
const zero = () => 0;

/**
 * Re-renders the calling component whenever a widget is registered or
 * unregistered. Registries written before `subscribe` existed are read once.
 */
export function useRegistryVersion(registry: WidgetRegistry): number {
  const subscribe = typeof registry.subscribe === 'function' ? registry.subscribe : noopSubscribe;
  const getVersion = typeof registry.getVersion === 'function' ? registry.getVersion : zero;
  return useSyncExternalStore(subscribe, getVersion, getVersion);
}

/**
 * Adds (or replaces) a widget while the app is running: pages that already
 * show a node of that type render it straight away. Returns the function that
 * removes it again, which does nothing if another definition has taken the
 * type in the meantime.
 */
export function registerWidget(config: LoomConfig, definition: WidgetDefinition<any, any>): () => void {
  config.registry.register(definition);
  return () => {
    if (config.registry.get(definition.type) === definition) config.registry.unregister(definition.type);
  };
}

/** Removes a widget. Nodes of that type stop rendering (the editor shows them as missing). Returns whether it was registered. */
export function unregisterWidget(config: LoomConfig, type: string): boolean {
  return config.registry.unregister(type);
}

/**
 * The registered widgets, kept up to date as widgets are registered and
 * unregistered. Without an argument it reads the config of the enclosing `<LoomProvider>`.
 */
export function useRegisteredWidgets(config?: LoomConfig): WidgetDefinition<any, any>[] {
  const context = useContext(LoomContext);
  const resolved = config ?? context?.config;
  if (!resolved) {
    throw new Error('@mimicak/pageloom-react: useRegisteredWidgets needs a config argument or a <LoomProvider> above it.');
  }
  const registry = resolved.registry;
  const version = useRegistryVersion(registry);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => registry.list(), [registry, version]);
}
