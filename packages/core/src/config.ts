import {
  DEFAULT_CLASS_PREFIX,
  type BreakpointDef,
  type LoomConfig,
  type LoomConfigInput,
  type WidgetCategory,
  type WidgetDefinition,
  type WidgetRegistry,
} from './types';

export const DEFAULT_BREAKPOINTS: BreakpointDef[] = [
  { id: 'desktop', label: 'Desktop', previewWidth: 1280 },
  { id: 'tablet', label: 'Tablet', maxWidth: 1024, previewWidth: 820 },
  { id: 'mobile', label: 'Mobile', maxWidth: 640, previewWidth: 390 },
];

export const DEFAULT_CATEGORIES: WidgetCategory[] = [
  { id: 'layout', title: 'Layout' },
  { id: 'basic', title: 'Basic' },
  { id: 'media', title: 'Media' },
  { id: 'interactive', title: 'Interactive' },
  { id: 'custom', title: 'Your components' },
];

export function createRegistry(widgets: WidgetDefinition<any, any>[] = []): WidgetRegistry {
  const map = new Map<string, WidgetDefinition<any, any>>();
  const listeners = new Set<() => void>();
  let version = 0;
  const changed = () => {
    version += 1;
    for (const listener of [...listeners]) listener();
  };
  const registry: WidgetRegistry = {
    register(definition) {
      if (!definition.type) throw new Error('A widget definition needs a "type".');
      map.set(definition.type, definition);
      changed();
    },
    get: (type) => map.get(type),
    has: (type) => map.has(type),
    list: () => [...map.values()],
    unregister(type) {
      const removed = map.delete(type);
      if (removed) changed();
      return removed;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getVersion: () => version,
  };
  for (const widget of widgets) registry.register(widget);
  return registry;
}

/** Builds the config object that the renderer, the editor and the server all take. */
export function defineLoom(input: LoomConfigInput = {}): LoomConfig {
  const breakpoints = input.breakpoints ?? DEFAULT_BREAKPOINTS;
  if (breakpoints.length === 0 || breakpoints[0]?.maxWidth !== undefined) {
    throw new Error('The first breakpoint is the base one and must not have a maxWidth.');
  }
  const categories = [...DEFAULT_CATEGORIES];
  for (const category of input.categories ?? []) {
    const at = categories.findIndex((c) => c.id === category.id);
    if (at >= 0) categories[at] = category;
    else categories.push(category);
  }
  return {
    classPrefix: input.classPrefix ?? DEFAULT_CLASS_PREFIX,
    breakpoints,
    registry: createRegistry(input.widgets),
    categories,
    tokens: input.tokens ?? {},
    blocks: input.blocks ?? [],
  };
}
