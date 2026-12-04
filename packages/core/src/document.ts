import { collectDefaults } from './controls';
import {
  SCHEMA_VERSION,
  type EditableOverride,
  type NodeMeta,
  type NodeStyle,
  type NodeTemplate,
  type PageSettings,
  type LoomConfig,
  type LoomDocument,
  type LoomNode,
} from './types';
import { clone, isRecord } from './utils';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ID_LENGTH = 10;

/** Short, URL- and CSS-safe unique id (lowercase letters and digits, starts with a letter). */
export function createId(): string {
  const bytes = new Uint8Array(ID_LENGTH);
  const cryptoApi = (globalThis as { crypto?: { getRandomValues?: (array: Uint8Array) => Uint8Array } }).crypto;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let i = 0; i < ID_LENGTH; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let id = ID_ALPHABET[(bytes[0] as number) % 26] as string;
  for (let i = 1; i < ID_LENGTH; i++) id += ID_ALPHABET[(bytes[i] as number) % 36];
  return id;
}

export function createEmptyDocument(key: string, title?: string): LoomDocument {
  const document: LoomDocument = {
    schemaVersion: SCHEMA_VERSION,
    key,
    root: [],
    regions: {},
    overrides: {},
    settings: {},
  };
  if (title !== undefined) document.title = title;
  return document;
}

// --- normalising -----------------------------------------------------------

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

function normalizeNodeList(input: unknown, seen: Set<string>): LoomNode[] {
  if (!Array.isArray(input)) return [];
  const out: LoomNode[] = [];
  for (const item of input) {
    const node = normalizeNode(item, seen);
    if (node) out.push(node);
  }
  return out;
}

function normalizeNode(input: unknown, seen: Set<string>): LoomNode | null {
  if (!isRecord(input) || typeof input.type !== 'string' || input.type === '') return null;
  let id = typeof input.id === 'string' && SAFE_ID.test(input.id) ? input.id : createId();
  while (seen.has(id)) id = createId();
  seen.add(id);
  const node: LoomNode = { id, type: input.type, props: isRecord(input.props) ? input.props : {} };
  if (isRecord(input.style)) node.style = input.style as NodeStyle;
  if (isRecord(input.meta)) node.meta = input.meta as NodeMeta;
  if (Array.isArray(input.children)) node.children = normalizeNodeList(input.children, seen);
  if (isRecord(input.slots)) {
    const slots: Record<string, LoomNode[]> = {};
    for (const [name, list] of Object.entries(input.slots)) slots[name] = normalizeNodeList(list, seen);
    node.slots = slots;
  }
  return node;
}

/**
 * Fills in missing fields and upgrades older schema versions. Never throws: anything that is not
 * a usable document becomes an empty one, entries that are not nodes are dropped, missing or
 * duplicate node ids are replaced with fresh ones and unknown widget types are kept as they are.
 * Accepts a JSON string. When `key` is given it wins over the key stored in the input.
 */
export function normalizeDocument(input: unknown, key?: string): LoomDocument {
  let source: unknown = input;
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source);
    } catch {
      source = null;
    }
  }
  const data = isRecord(source) ? source : {};
  const seen = new Set<string>();
  const document = createEmptyDocument(key ?? (typeof data.key === 'string' ? data.key : ''));
  // Schema version 1 is the first one, so there is nothing to upgrade from yet. Documents written
  // by a newer version keep their number so `validateDocument` can warn about them.
  if (typeof data.schemaVersion === 'number' && data.schemaVersion > SCHEMA_VERSION) {
    document.schemaVersion = data.schemaVersion;
  }
  if (typeof data.title === 'string') document.title = data.title;
  document.root = normalizeNodeList(data.root, seen);
  if (isRecord(data.regions)) {
    for (const [regionId, list] of Object.entries(data.regions)) {
      document.regions[regionId] = normalizeNodeList(list, seen);
    }
  }
  if (isRecord(data.overrides)) {
    for (const [editableId, value] of Object.entries(data.overrides)) {
      if (!isRecord(value)) continue;
      const override: EditableOverride = {};
      if (isRecord(value.props)) override.props = value.props;
      if (isRecord(value.style)) override.style = value.style as NodeStyle;
      if (isRecord(value.meta)) override.meta = value.meta as NodeMeta;
      document.overrides[editableId] = override;
    }
  }
  if (isRecord(data.settings)) document.settings = data.settings as PageSettings;
  return document;
}

// --- creating nodes --------------------------------------------------------

/**
 * New node of a registered type with its default props, style and children, all with fresh ids.
 * Props are the control defaults, then the widget's `defaultProps`, then `overrides.props`.
 * `overrides.style`, `meta`, `children` and `slots` replace the widget's defaults when given.
 * An unregistered type still produces a node (from the overrides alone).
 */
export function createNode(config: LoomConfig, type: string, overrides: Partial<NodeTemplate> = {}): LoomNode {
  const definition = config.registry.get(type);
  const node: LoomNode = {
    id: createId(),
    type,
    props: {
      ...collectDefaults(definition?.controls),
      ...clone((definition?.defaultProps ?? {}) as Record<string, unknown>),
      ...clone(overrides.props ?? {}),
    },
  };
  const style = overrides.style ?? definition?.defaultStyle;
  if (style) node.style = clone(style);
  if (overrides.meta) node.meta = clone(overrides.meta);

  const children = overrides.children ?? definition?.defaultChildren;
  if (children) node.children = children.map((child) => instantiateTemplate(config, child));
  else if (definition?.container) node.children = [];

  const slotNames = new Set<string>([...(definition?.slots ?? []), ...Object.keys(overrides.slots ?? {})]);
  if (slotNames.size > 0) {
    node.slots = {};
    for (const name of slotNames) {
      node.slots[name] = (overrides.slots?.[name] ?? []).map((child) => instantiateTemplate(config, child));
    }
  }
  return node;
}

/** Turns a template into nodes with fresh ids. Fields the template leaves out get the widget's defaults. */
export function instantiateTemplate(config: LoomConfig, template: NodeTemplate): LoomNode {
  return createNode(config, template.type, template);
}

/** Deep copy with fresh ids on the node and every descendant. */
export function cloneNode(node: LoomNode): LoomNode {
  const copy: LoomNode = { id: createId(), type: node.type, props: clone(node.props) };
  if (node.style) copy.style = clone(node.style);
  if (node.meta) copy.meta = clone(node.meta);
  if (node.children) copy.children = node.children.map(cloneNode);
  if (node.slots) {
    copy.slots = {};
    for (const [name, list] of Object.entries(node.slots)) copy.slots[name] = list.map(cloneNode);
  }
  return copy;
}
