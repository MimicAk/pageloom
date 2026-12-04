import {
  createId,
  normalizeControls,
  type BlockDefinition,
  type LoomConfig,
  type LoomNode,
  type NodeMeta,
  type NodeStyle,
  type NodeTemplate,
  type WidgetDefinition,
} from '@mimicak/pageloom-core';
import { searchItem, type Range } from './fuzzy';
import { createPref } from './prefs';

/**
 * Blocks: ready-made pieces of page. They come from `config.blocks` (the host
 * app) and from the user's own saved blocks, which live in this browser only.
 */

export interface UserBlock extends BlockDefinition {
  user: true;
  createdAt: number;
}

export type AnyBlock = BlockDefinition & { user?: boolean };

export const USER_BLOCKS_KEY = 'lme-user-blocks';
export const USER_BLOCK_CATEGORY = 'My blocks';
const OTHER_CATEGORY = 'Other';
const EXPORT_FORMAT = 'pageloom-blocks';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** A node as a template: the same tree without ids. */
export function nodeToTemplate(node: LoomNode): NodeTemplate {
  const template: NodeTemplate = { type: node.type };
  if (node.props && Object.keys(node.props).length > 0) template.props = copy(node.props);
  if (node.style && Object.keys(node.style).length > 0) template.style = copy(node.style);
  if (node.meta && Object.keys(node.meta).length > 0) {
    const meta: NodeMeta = copy(node.meta);
    // A block is inserted as a fresh element: never locked, never with the original's HTML id.
    delete meta.locked;
    delete meta.htmlId;
    if (Object.keys(meta).length > 0) template.meta = meta;
  }
  if (node.children) template.children = node.children.map(nodeToTemplate);
  if (node.slots) {
    template.slots = {};
    for (const [name, list] of Object.entries(node.slots)) template.slots[name] = list.map(nodeToTemplate);
  }
  return template;
}

export function templatesOf(block: Pick<BlockDefinition, 'template'>): NodeTemplate[] {
  return Array.isArray(block.template) ? block.template : [block.template];
}

/** Turns untrusted JSON into a template, or `null` when it is not one. Ids and unknown keys are dropped. */
export function sanitizeTemplate(input: unknown, depth = 0): NodeTemplate | null {
  if (!isRecord(input) || typeof input.type !== 'string' || input.type === '' || depth > 40) return null;
  const template: NodeTemplate = { type: input.type };
  if (isRecord(input.props)) template.props = copy(input.props);
  if (isRecord(input.style)) template.style = copy(input.style) as NodeStyle;
  if (isRecord(input.meta)) template.meta = copy(input.meta) as NodeMeta;
  if (Array.isArray(input.children)) {
    template.children = input.children
      .map((child) => sanitizeTemplate(child, depth + 1))
      .filter((child): child is NodeTemplate => child !== null);
  }
  if (isRecord(input.slots)) {
    template.slots = {};
    for (const [name, list] of Object.entries(input.slots)) {
      if (!Array.isArray(list)) continue;
      template.slots[name] = list
        .map((child) => sanitizeTemplate(child, depth + 1))
        .filter((child): child is NodeTemplate => child !== null);
    }
  }
  return template;
}

function sanitizeTemplates(input: unknown): NodeTemplate[] {
  const list = Array.isArray(input) ? input : [input];
  return list.map((item) => sanitizeTemplate(item)).filter((item): item is NodeTemplate => item !== null);
}

function sanitizeUserBlock(input: unknown): UserBlock | null {
  if (!isRecord(input)) return null;
  const templates = sanitizeTemplates(input.template);
  if (templates.length === 0) return null;
  const block: UserBlock = {
    id: typeof input.id === 'string' && input.id ? input.id : `user-${createId()}`,
    title: typeof input.title === 'string' && input.title.trim() ? input.title.trim().slice(0, 120) : 'Untitled block',
    category: USER_BLOCK_CATEGORY,
    template: templates.length === 1 ? templates[0]! : templates,
    user: true,
    createdAt: typeof input.createdAt === 'number' && Number.isFinite(input.createdAt) ? input.createdAt : Date.now(),
  };
  if (typeof input.description === 'string' && input.description) block.description = input.description.slice(0, 400);
  if (typeof input.icon === 'string' && input.icon) block.icon = input.icon;
  if (Array.isArray(input.keywords)) block.keywords = input.keywords.filter((k): k is string => typeof k === 'string').slice(0, 20);
  return block;
}

const EMPTY_BLOCKS: UserBlock[] = [];

/** The user's saved blocks, newest first. */
export const userBlocksPref = createPref<UserBlock[]>(USER_BLOCKS_KEY, EMPTY_BLOCKS, (value) => {
  if (!Array.isArray(value)) return EMPTY_BLOCKS;
  const seen = new Set<string>();
  const out: UserBlock[] = [];
  for (const item of value) {
    const block = sanitizeUserBlock(item);
    if (!block || seen.has(block.id)) continue;
    seen.add(block.id);
    out.push(block);
  }
  return out;
});

export function listUserBlocks(): UserBlock[] {
  return userBlocksPref.get();
}

/** Saves a node (or several) as a block of the user's own. */
export function addUserBlock(title: string, source: LoomNode | LoomNode[], description?: string): UserBlock {
  const nodes = Array.isArray(source) ? source : [source];
  const templates = nodes.map(nodeToTemplate);
  const block: UserBlock = {
    id: `user-${createId()}`,
    title: title.trim().slice(0, 120) || 'Untitled block',
    category: USER_BLOCK_CATEGORY,
    template: templates.length === 1 ? templates[0]! : templates,
    user: true,
    createdAt: Date.now(),
  };
  if (description?.trim()) block.description = description.trim().slice(0, 400);
  userBlocksPref.set((current) => [block, ...current]);
  return block;
}

export function renameUserBlock(id: string, title: string): void {
  const next = title.trim().slice(0, 120);
  if (!next) return;
  userBlocksPref.set((current) => current.map((block) => (block.id === id ? { ...block, title: next } : block)));
}

export function deleteUserBlock(id: string): UserBlock | null {
  const removed = userBlocksPref.get().find((block) => block.id === id) ?? null;
  if (removed) userBlocksPref.set((current) => current.filter((block) => block.id !== id));
  return removed;
}

/** Puts a deleted block back (the "Undo" of a delete). */
export function restoreUserBlock(block: UserBlock): void {
  userBlocksPref.set((current) => (current.some((entry) => entry.id === block.id) ? current : [block, ...current]));
}

/** The user's blocks as a JSON text that `importUserBlocks` reads back. */
export function exportUserBlocks(blocks: UserBlock[] = listUserBlocks()): string {
  return JSON.stringify(
    {
      format: EXPORT_FORMAT,
      version: 1,
      blocks: blocks.map(({ title, description, icon, keywords, template, createdAt }) => ({
        title,
        ...(description ? { description } : {}),
        ...(icon ? { icon } : {}),
        ...(keywords?.length ? { keywords } : {}),
        createdAt,
        template,
      })),
    },
    null,
    2,
  );
}

export interface ImportResult {
  added: number;
  /** Entries that were not blocks, or that are already saved (same title and content). */
  skipped: number;
  error?: string;
}

/**
 * Adds blocks from an exported file. Accepts the export format, a bare array
 * of blocks, or a single block. Every imported block gets a new id.
 */
export function importUserBlocks(text: string): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { added: 0, skipped: 0, error: 'This file is not valid JSON.' };
  }
  const entries: unknown[] = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data.blocks)
      ? data.blocks
      : isRecord(data) && data.template !== undefined
        ? [data]
        : [];
  if (entries.length === 0) return { added: 0, skipped: 0, error: 'No blocks were found in this file.' };
  const existing = listUserBlocks();
  const known = new Set(existing.map((block) => `${block.title}\n${JSON.stringify(block.template)}`));
  const added: UserBlock[] = [];
  let skipped = 0;
  for (const entry of entries) {
    const block = sanitizeUserBlock(isRecord(entry) ? { ...entry, id: undefined } : entry);
    if (!block) {
      skipped += 1;
      continue;
    }
    const signature = `${block.title}\n${JSON.stringify(block.template)}`;
    if (known.has(signature)) {
      skipped += 1;
      continue;
    }
    known.add(signature);
    added.push(block);
  }
  if (added.length > 0) userBlocksPref.set((current) => [...added, ...current]);
  return { added: added.length, skipped };
}

// ---------------------------------------------------------------------------
// Listing and searching
// ---------------------------------------------------------------------------

export interface BlockEntry {
  block: AnyBlock;
  /** Stretches of the title that matched the search. */
  ranges: Range[];
}

export interface BlockGroup {
  id: string;
  title: string;
  blocks: BlockEntry[];
}

export function allBlocks(config: Pick<LoomConfig, 'blocks'>, user: UserBlock[]): AnyBlock[] {
  return [...user, ...(config.blocks ?? [])];
}

/** Blocks that match the search, grouped by category: "My blocks" first, then the config's categories in order. */
export function groupBlocks(blocks: AnyBlock[], query = ''): BlockGroup[] {
  const groups = new Map<string, BlockGroup & { best: number }>();
  for (const block of blocks) {
    const category = block.user ? USER_BLOCK_CATEGORY : block.category?.trim() || OTHER_CATEGORY;
    const hit = searchItem(query, {
      title: block.title,
      keywords: block.keywords,
      description: block.description,
      extra: category,
    });
    if (!hit) continue;
    let group = groups.get(category);
    if (!group) {
      group = { id: category, title: category, blocks: [], best: 0 };
      groups.set(category, group);
    }
    group.blocks.push({ block, ranges: hit.ranges });
    group.best = Math.max(group.best, hit.score);
  }
  const list = [...groups.values()];
  list.sort((a, b) => Number(b.id === USER_BLOCK_CATEGORY) - Number(a.id === USER_BLOCK_CATEGORY) || Number(a.id === OTHER_CATEGORY) - Number(b.id === OTHER_CATEGORY));
  return list.map(({ id, title, blocks: entries }) => ({ id, title, blocks: entries }));
}

export function countTemplateNodes(templates: NodeTemplate[]): number {
  let count = 0;
  const visit = (template: NodeTemplate) => {
    count += 1;
    template.children?.forEach(visit);
    for (const list of Object.values(template.slots ?? {})) list.forEach(visit);
  };
  templates.forEach(visit);
  return count;
}

// ---------------------------------------------------------------------------
// Wireframe thumbnails: a schematic of the template tree, not a live render
// ---------------------------------------------------------------------------

export type WireKind = 'box' | 'heading' | 'text' | 'image' | 'button' | 'input' | 'divider' | 'icon' | 'list' | 'generic';

export interface WireBox {
  kind: WireKind;
  type: string;
  direction: 'row' | 'column';
  children: WireBox[];
  /** Children left out because the thumbnail is small. */
  more: number;
}

const KIND_PATTERNS: Array<[WireKind, RegExp]> = [
  ['divider', /divider|spacer|separator|rule/],
  ['heading', /heading|title|headline/],
  ['button', /button|cta/],
  ['image', /image|gallery|video|map|media|carousel|slider|slideshow|photo|avatar|logo|embed|lottie/],
  ['input', /form|input|search|newsletter|subscribe|login|field/],
  ['icon', /icon|rating|star|badge|counter|progress/],
  ['list', /list|menu|nav|accordion|tabs|table|toc|breadcrumb|steps|timeline|pricing|faq/],
  ['text', /text|paragraph|quote|testimonial|richtext|html|alert|code|caption/],
];

export function wireKind(type: string, definition: WidgetDefinition<any, any> | undefined, hasChildren: boolean): WireKind {
  if (definition?.container || (definition?.slots?.length ?? 0) > 0 || hasChildren) return 'box';
  const name = type.toLowerCase();
  for (const [kind, pattern] of KIND_PATTERNS) if (pattern.test(name)) return kind;
  return 'generic';
}

function wireDirection(template: NodeTemplate): 'row' | 'column' {
  const base = template.style?.base ?? {};
  const direction = String(template.props?.direction ?? base.flexDirection ?? '');
  if (direction.startsWith('row')) return 'row';
  if (direction.startsWith('column')) return 'column';
  if (String(base.display ?? '').includes('grid') || base.gridTemplateColumns) return 'row';
  return /columns|grid|row/.test(template.type.toLowerCase()) ? 'row' : 'column';
}

const WIRE_MAX_DEPTH = 4;
const WIRE_MAX_CHILDREN = 6;

function wireBox(config: Pick<LoomConfig, 'registry'>, template: NodeTemplate, depth: number): WireBox {
  const definition = config.registry.get(template.type);
  const kids = [...(template.children ?? []), ...Object.values(template.slots ?? {}).flat()];
  // A container used with its default children shows those.
  const source = template.children === undefined && !template.slots ? (definition?.defaultChildren ?? []) : kids;
  const kind = wireKind(template.type, definition, source.length > 0);
  const shown = depth >= WIRE_MAX_DEPTH ? [] : source.slice(0, WIRE_MAX_CHILDREN);
  return {
    kind,
    type: template.type,
    direction: wireDirection(template),
    children: shown.map((child) => wireBox(config, child, depth + 1)),
    more: source.length - shown.length,
  };
}

/** The schematic for a block's thumbnail. */
export function wireframe(config: Pick<LoomConfig, 'registry'>, templates: NodeTemplate[]): WireBox[] {
  return templates.slice(0, WIRE_MAX_CHILDREN).map((template) => wireBox(config, template, 0));
}

// ---------------------------------------------------------------------------
// Layout presets for the empty page
// ---------------------------------------------------------------------------

export type LayoutId = 'cols-1' | 'cols-2' | 'cols-3' | 'cols-4' | 'sidebar-left' | 'sidebar-right';

export interface LayoutPreset {
  id: LayoutId;
  title: string;
  /** Relative widths of the columns. */
  ratios: number[];
}

export const LAYOUTS: LayoutPreset[] = [
  { id: 'cols-1', title: '1 column', ratios: [1] },
  { id: 'cols-2', title: '2 columns', ratios: [1, 1] },
  { id: 'cols-3', title: '3 columns', ratios: [1, 1, 1] },
  { id: 'cols-4', title: '4 columns', ratios: [1, 1, 1, 1] },
  { id: 'sidebar-left', title: 'Sidebar left', ratios: [1, 2] },
  { id: 'sidebar-right', title: 'Sidebar right', ratios: [2, 1] },
];

/** The widget used as a plain box: `container` when registered, else the first unrestricted container widget. */
export function boxType(config: Pick<LoomConfig, 'registry'>): string | null {
  const preferred = config.registry.get('container');
  if (preferred?.container) return 'container';
  const other = config.registry
    .list()
    .find((definition) => definition.container && !definition.hidden && !definition.allowedChildren && !definition.allowedParents);
  return other?.type ?? null;
}

/** Whether a widget has a control `field` that offers `value`; without `value`, whether it offers options at all. */
function hasOption(definition: WidgetDefinition<any, any> | undefined, field: string, value: string | undefined): boolean {
  for (const section of normalizeControls(definition?.controls)) {
    const control = section.fields[field];
    if (value === undefined ? (control?.options?.length ?? 0) > 0 : control?.options?.some((option) => option.value === value)) return true;
  }
  return false;
}

function hasNumberField(definition: WidgetDefinition<any, any> | undefined, field: string): boolean {
  for (const section of normalizeControls(definition?.controls)) {
    const control = section.fields[field];
    if (control && (control.type === 'number' || control.type === 'slider' || control.type === 'select')) return true;
  }
  return false;
}

/**
 * Columns built with the host's `columns` widget, or `null` when its shape
 * cannot be worked out. Two shapes are understood: a `layout` option named by
 * the ratios (`1-1-1`, `1-2`), with one child per column; and a column count
 * (`columns`, `count` or `cols`), for equal columns only.
 */
function columnsWidgetTemplate(config: Pick<LoomConfig, 'registry'>, ratios: number[]): NodeTemplate | null {
  const definition = config.registry.get('columns');
  if (!definition) return null;
  const count = ratios.length;
  const layout = ratios.join('-');
  if (definition.container && hasOption(definition, 'layout', layout)) {
    const column = definition.defaultChildren?.[0] ?? (boxType(config) ? { type: boxType(config)! } : null);
    if (!column) return null;
    return {
      type: 'columns',
      props: { layout },
      children: ratios.map((_, index) => ({ ...column, meta: { ...column.meta, label: `Column ${index + 1}` } })),
    };
  }
  // A widget that picks its layout from a list, but has none for these ratios, cannot show them.
  if (hasOption(definition, 'layout', undefined)) return null;
  if (!ratios.every((ratio) => ratio === ratios[0])) return null;
  const template: NodeTemplate = { type: 'columns' };
  for (const name of ['columns', 'count', 'cols']) {
    if (hasNumberField(definition, name)) {
      template.props = { [name]: count };
      break;
    }
  }
  if (definition.container) {
    const child =
      definition.allowedChildren?.[0] ??
      (config.registry.get('column')?.container ? 'column' : template.props ? null : boxType(config));
    if (child) template.children = Array.from({ length: count }, () => ({ type: child }));
    else if (!template.props) return null;
    return template;
  }
  // Named slots only: usable when there is one per column.
  const slots = definition.slots ?? [];
  if (slots.length === count || template.props) return template;
  return null;
}

/**
 * The template a layout choice inserts. Columns use the `columns` widget when
 * the config has one whose shape is understood; everything else (and every
 * config without it) is built from plain containers with flex styles, stacked
 * on the narrowest breakpoint.
 */
export function layoutTemplate(config: Pick<LoomConfig, 'registry' | 'breakpoints'>, id: LayoutId): NodeTemplate | null {
  const preset = LAYOUTS.find((layout) => layout.id === id);
  if (!preset) return null;
  const count = preset.ratios.length;
  const equal = preset.ratios.every((ratio) => ratio === preset.ratios[0]);
  if (count > 1 && config.registry.has('columns')) {
    const viaWidget = columnsWidgetTemplate(config, preset.ratios);
    if (viaWidget) return viaWidget;
  }
  const box = boxType(config);
  if (!box) return null;
  if (count === 1) return { type: box, meta: { label: 'Section' } };
  const definition = config.registry.get(box);
  const narrowest = config.breakpoints.length > 1 ? config.breakpoints[config.breakpoints.length - 1] : undefined;
  const style: NodeStyle = {
    ...definition?.defaultStyle,
    base: { ...definition?.defaultStyle?.base, display: 'flex', flexDirection: 'row', alignItems: 'stretch', gap: '20px' },
  };
  if (narrowest?.maxWidth !== undefined) {
    style.responsive = {
      ...definition?.defaultStyle?.responsive,
      [narrowest.id]: { ...definition?.defaultStyle?.responsive?.[narrowest.id], flexDirection: 'column' },
    };
  }
  const row: NodeTemplate = {
    type: box,
    meta: { label: preset.title },
    style,
    children: preset.ratios.map((ratio, index) => ({
      type: box,
      meta: { label: equal ? `Column ${index + 1}` : ratio === Math.min(...preset.ratios) ? 'Sidebar' : 'Main' },
      style: {
        ...definition?.defaultStyle,
        base: { ...definition?.defaultStyle?.base, flex: `${ratio} 1 0%`, minWidth: 0 },
      },
    })),
  };
  if (hasOption(definition, 'direction', 'row')) row.props = { direction: 'row' };
  return row;
}
