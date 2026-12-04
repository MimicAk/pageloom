import type {
  BlockDefinition,
  LoomConfig,
  LoomConfigInput,
  WidgetCategory,
  WidgetDefinition,
} from '@mimicak/pageloom-core';
import { devWarn } from './env';

/** A named bundle of widgets, blocks and palette categories that a host adds in one go. */
export interface LoomPlugin {
  /** Shown in warnings, e.g. `acme/shop`. */
  name: string;
  widgets?: WidgetDefinition<any, any>[];
  blocks?: BlockDefinition[];
  categories?: WidgetCategory[];
}

/** Checks a plugin and returns it. Lets a package export its widgets, blocks and categories as one value. */
export function definePlugin(plugin: LoomPlugin): LoomPlugin {
  if (!plugin || typeof plugin.name !== 'string' || !plugin.name.trim()) {
    throw new Error('definePlugin: a plugin needs a "name".');
  }
  for (const widget of plugin.widgets ?? []) {
    if (!widget || !widget.type) throw new Error(`definePlugin("${plugin.name}"): every widget needs a "type".`);
  }
  for (const block of plugin.blocks ?? []) {
    if (!block || !block.id) throw new Error(`definePlugin("${plugin.name}"): every block needs an "id".`);
  }
  return {
    name: plugin.name,
    widgets: [...(plugin.widgets ?? [])],
    blocks: [...(plugin.blocks ?? [])],
    categories: [...(plugin.categories ?? [])],
  };
}

function mergeByKey<T>(
  groups: Array<{ source: string; items: T[] }>,
  keyOf: (item: T) => string,
  kind: string,
): T[] {
  const merged = new Map<string, { item: T; source: string }>();
  for (const { source, items } of groups) {
    for (const item of items) {
      const key = keyOf(item);
      const earlier = merged.get(key);
      if (earlier && earlier.item !== item && kind !== 'category') {
        devWarn(`${kind} "${key}" from ${earlier.source} is replaced by the one from ${source}.`);
      }
      // The first position is kept (palette order stays stable), the last definition wins.
      merged.set(key, { item, source });
    }
  }
  return [...merged.values()].map((entry) => entry.item);
}

/**
 * Merges plugins into the input of `defineLoom`. The host's own entries come
 * first, then each plugin in order. When two widgets share a type (or two
 * blocks an id) the last one wins, with a console warning in development.
 *
 * ```ts
 * const loom = defineLoom(withPlugins({ widgets: builtinWidgets }, [shopPlugin, blogPlugin]));
 * ```
 */
export function withPlugins(input: LoomConfigInput = {}, plugins: LoomPlugin[] = []): LoomConfigInput {
  const sources = [
    { name: 'the config', widgets: input.widgets, blocks: input.blocks, categories: input.categories },
    ...plugins.map((plugin) => ({ ...plugin, name: `plugin "${plugin.name}"` })),
  ];
  const widgets = mergeByKey(
    sources.map((source) => ({ source: source.name, items: source.widgets ?? [] })),
    (widget) => widget.type,
    'widget',
  );
  const blocks = mergeByKey(
    sources.map((source) => ({ source: source.name, items: source.blocks ?? [] })),
    (block) => block.id,
    'block',
  );
  const categories = mergeByKey(
    sources.map((source) => ({ source: source.name, items: source.categories ?? [] })),
    (category) => category.id,
    'category',
  );
  return { ...input, widgets, blocks, categories };
}

/**
 * Adds a plugin to a config that is already in use (a lazily loaded feature
 * module, for example). Widgets go through the registry, so pages and the
 * editor's palette update at once; blocks and categories are added to the
 * config's lists and are seen the next time the editor reads them. Returns the
 * function that removes everything the call added.
 */
export function registerPlugin(config: LoomConfig, plugin: LoomPlugin): () => void {
  const addedBlocks: BlockDefinition[] = [];
  const addedCategories: WidgetCategory[] = [];
  for (const category of plugin.categories ?? []) {
    if (config.categories.some((existing) => existing.id === category.id)) continue;
    config.categories.push(category);
    addedCategories.push(category);
  }
  for (const block of plugin.blocks ?? []) {
    const at = config.blocks.findIndex((existing) => existing.id === block.id);
    if (at >= 0) {
      devWarn(`block "${block.id}" is replaced by the one from plugin "${plugin.name}".`);
      config.blocks.splice(at, 1);
    }
    config.blocks.push(block);
    addedBlocks.push(block);
  }
  const widgets = plugin.widgets ?? [];
  for (const widget of widgets) {
    if (config.registry.has(widget.type) && config.registry.get(widget.type) !== widget) {
      devWarn(`widget "${widget.type}" is replaced by the one from plugin "${plugin.name}".`);
    }
    config.registry.register(widget);
  }
  return () => {
    for (const widget of widgets) {
      if (config.registry.get(widget.type) === widget) config.registry.unregister(widget.type);
    }
    for (const block of addedBlocks) {
      const at = config.blocks.indexOf(block);
      if (at >= 0) config.blocks.splice(at, 1);
    }
    for (const category of addedCategories) {
      const at = config.categories.indexOf(category);
      if (at >= 0) config.categories.splice(at, 1);
    }
  };
}
