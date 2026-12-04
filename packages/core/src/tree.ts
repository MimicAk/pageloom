import { cloneNode } from './document';
import type {
  AreaRef,
  EditableOverride,
  NodeLocation,
  NodeStyle,
  Placement,
  StyleDeclarations,
  LoomConfig,
  LoomDocument,
  LoomNode,
} from './types';
import { clamp, deepEqual } from './utils';

const DEFAULT_SLOT = 'default';
const EMPTY: LoomNode[] = [];

// --- reading ---------------------------------------------------------------

export function getArea(document: LoomDocument, area: AreaRef): LoomNode[] {
  if (area.kind === 'root') return document.root ?? EMPTY;
  return document.regions?.[area.regionId] ?? EMPTY;
}

function listAreas(document: LoomDocument): Array<{ area: AreaRef; nodes: LoomNode[] }> {
  const areas: Array<{ area: AreaRef; nodes: LoomNode[] }> = [{ area: { kind: 'root' }, nodes: document.root ?? EMPTY }];
  for (const regionId of Object.keys(document.regions ?? {})) {
    areas.push({ area: { kind: 'region', regionId }, nodes: document.regions[regionId] ?? EMPTY });
  }
  return areas;
}

/** The child lists of a node: the default slot first, then the named slots. */
function slotLists(node: LoomNode): Array<[slot: string, nodes: LoomNode[]]> {
  const lists: Array<[string, LoomNode[]]> = [];
  if (Array.isArray(node.children)) lists.push([DEFAULT_SLOT, node.children]);
  if (node.slots) {
    for (const name of Object.keys(node.slots)) {
      const list = node.slots[name];
      if (Array.isArray(list)) lists.push([name, list]);
    }
  }
  return lists;
}

function getSlot(node: LoomNode, slot: string | undefined): LoomNode[] | undefined {
  if (slot === undefined || slot === DEFAULT_SLOT) return node.children;
  return node.slots?.[slot];
}

function visitList(
  nodes: LoomNode[],
  area: AreaRef,
  parent: LoomNode | null,
  slot: string | undefined,
  ancestors: LoomNode[],
  visit: (node: LoomNode, location: NodeLocation) => void | false,
): boolean {
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index] as LoomNode;
    const location: NodeLocation = { node, area, parent, index, ancestors };
    if (slot !== undefined) location.slot = slot;
    if (visit(node, location) === false) return false;
    const lists = slotLists(node);
    if (lists.length > 0) {
      const childAncestors = [...ancestors, node];
      for (const [childSlot, list] of lists) {
        if (!visitList(list, area, node, childSlot, childAncestors, visit)) return false;
      }
    }
  }
  return true;
}

/** Depth-first over every node in `root` and all regions. Return `false` from the visitor to stop. */
export function walkDocument(
  document: LoomDocument,
  visit: (node: LoomNode, location: NodeLocation) => void | false,
): void {
  for (const { area, nodes } of listAreas(document)) {
    if (!visitList(nodes, area, null, undefined, [], visit)) return;
  }
}

export function findNode(document: LoomDocument, id: string): NodeLocation | null {
  let found: NodeLocation | null = null;
  walkDocument(document, (node, location) => {
    if (node.id !== id) return undefined;
    found = location;
    return false;
  });
  return found;
}

/**
 * Whether `type` may be placed at `placement`:
 * - inside a node: the parent must exist, must not be locked (nor any of its ancestors), must be a
 *   container (default slot) or declare the named slot, must allow the type in `allowedChildren`,
 *   and the type's `allowedParents`, when set, must include the parent's type;
 * - at the top level of an area: the type must not declare `allowedParents`.
 * A type or parent that is not registered is not restricted by a definition; an unregistered
 * parent accepts children only in the slots it already has.
 */
export function canPlace(config: LoomConfig, document: LoomDocument, type: string, placement: Placement): boolean {
  if (!placement || !Number.isInteger(placement.index) || placement.index < 0) return false;
  const definition = config.registry.get(type);
  if ('area' in placement) {
    if (!placement.area) return false;
    return !definition?.allowedParents;
  }
  const location = findNode(document, placement.parentId);
  if (!location) return false;
  const parent = location.node;
  if (parent.meta?.locked || location.ancestors.some((ancestor) => ancestor.meta?.locked)) return false;
  const slot = placement.slot ?? DEFAULT_SLOT;
  const parentDefinition = config.registry.get(parent.type);
  if (parentDefinition) {
    if (slot === DEFAULT_SLOT) {
      if (!parentDefinition.container) return false;
    } else if (!parentDefinition.slots?.includes(slot)) {
      return false;
    }
    if (parentDefinition.allowedChildren && !parentDefinition.allowedChildren.includes(type)) return false;
  } else if (!Array.isArray(getSlot(parent, slot))) {
    return false;
  }
  if (definition?.allowedParents && !definition.allowedParents.includes(parent.type)) return false;
  return true;
}

// --- structural-sharing helpers ---------------------------------------------

/** Returns `node` with one of its child lists replaced (same node when the list is the same). */
function withSlot(node: LoomNode, slot: string, list: LoomNode[]): LoomNode {
  if (slot === DEFAULT_SLOT) return node.children === list ? node : { ...node, children: list };
  if (node.slots?.[slot] === list) return node;
  return { ...node, slots: { ...node.slots, [slot]: list } };
}

/**
 * Finds the node with `id` somewhere under `nodes` and replaces the list that directly contains it
 * with `change(list, index)`. Only the lists and nodes on the path are copied. Returns null when
 * the id is not under `nodes`.
 */
function changeContainingList(
  nodes: LoomNode[],
  id: string,
  change: (list: LoomNode[], index: number) => LoomNode[],
): LoomNode[] | null {
  const at = nodes.findIndex((node) => node.id === id);
  if (at >= 0) return change(nodes, at);
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index] as LoomNode;
    for (const [slot, list] of slotLists(node)) {
      const next = changeContainingList(list, id, change);
      if (next === null) continue;
      if (next === list) return nodes;
      const copy = nodes.slice();
      copy[index] = withSlot(node, slot, next);
      return copy;
    }
  }
  return null;
}

function setArea(document: LoomDocument, area: AreaRef, nodes: LoomNode[]): LoomDocument {
  if (area.kind === 'root') return document.root === nodes ? document : { ...document, root: nodes };
  if (document.regions?.[area.regionId] === nodes) return document;
  return { ...document, regions: { ...document.regions, [area.regionId]: nodes } };
}

function changeInDocument(
  document: LoomDocument,
  id: string,
  change: (list: LoomNode[], index: number) => LoomNode[],
): LoomDocument {
  for (const { area, nodes } of listAreas(document)) {
    const next = changeContainingList(nodes, id, change);
    if (next !== null) return setArea(document, area, next);
  }
  return document;
}

function replaceNode(document: LoomDocument, id: string, update: (node: LoomNode) => LoomNode): LoomDocument {
  return changeInDocument(document, id, (list, index) => {
    const current = list[index] as LoomNode;
    const next = update(current);
    if (next === current) return list;
    const copy = list.slice();
    copy[index] = next;
    return copy;
  });
}

function insertAt(list: LoomNode[], node: LoomNode, index: number): LoomNode[] {
  const copy = list.slice();
  copy.splice(clamp(index, 0, list.length), 0, node);
  return copy;
}

function contains(node: LoomNode, id: string): boolean {
  if (node.id === id) return true;
  return slotLists(node).some(([, list]) => list.some((child) => contains(child, id)));
}

// --- changing the tree -------------------------------------------------------

/**
 * Inserts `node` at `placement`. The index is clamped to the list. A parent id that does not exist
 * returns the document unchanged; a missing slot list on the parent (or a missing region) is created.
 */
export function insertNode(document: LoomDocument, node: LoomNode, placement: Placement): LoomDocument {
  if ('area' in placement) {
    return setArea(document, placement.area, insertAt(getArea(document, placement.area), node, placement.index));
  }
  const slot = placement.slot ?? DEFAULT_SLOT;
  return replaceNode(document, placement.parentId, (parent) =>
    withSlot(parent, slot, insertAt(getSlot(parent, slot) ?? EMPTY, node, placement.index)),
  );
}

export function removeNode(document: LoomDocument, id: string): LoomDocument {
  return changeInDocument(document, id, (list, index) => {
    const copy = list.slice();
    copy.splice(index, 1);
    return copy;
  });
}

/**
 * Moves a node. `placement.index` is a position in the target list as it is now, before the move
 * ("insert before the item currently at this index"); when the node already lives in that list the
 * index is adjusted for its removal. Moving a node into itself or one of its descendants, to an
 * unknown parent, or to where it already is returns the document unchanged.
 */
export function moveNode(document: LoomDocument, id: string, placement: Placement): LoomDocument {
  const from = findNode(document, id);
  if (!from) return document;

  let targetList: LoomNode[];
  if ('area' in placement) {
    targetList = getArea(document, placement.area);
  } else {
    if (contains(from.node, placement.parentId)) return document;
    const parent = findNode(document, placement.parentId);
    if (!parent) return document;
    targetList = getSlot(parent.node, placement.slot) ?? EMPTY;
  }

  let index = clamp(placement.index, 0, targetList.length);
  if (targetList[from.index] === from.node && isSameList(document, from, placement)) {
    if (index > from.index) index -= 1;
    if (index === from.index) return document;
  }
  return insertNode(removeNode(document, id), from.node, { ...placement, index });
}

function isSameList(document: LoomDocument, from: NodeLocation, placement: Placement): boolean {
  if ('area' in placement) {
    if (from.parent) return false;
    if (placement.area.kind === 'root') return from.area.kind === 'root';
    return from.area.kind === 'region' && from.area.regionId === placement.area.regionId;
  }
  return from.parent?.id === placement.parentId && (from.slot ?? DEFAULT_SLOT) === (placement.slot ?? DEFAULT_SLOT);
}

/**
 * Inserts a copy right after the original. Returns the new document and the copy's id. An unknown
 * id returns the same document and an empty `newId`.
 */
export function duplicateNode(document: LoomDocument, id: string): { document: LoomDocument; newId: string } {
  let newId = '';
  const next = changeInDocument(document, id, (list, index) => {
    const copy = cloneNode(list[index] as LoomNode);
    newId = copy.id;
    return insertAt(list, copy, index + 1);
  });
  return { document: next, newId };
}

function mergeProps(current: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  let next: Record<string, unknown> | null = null;
  for (const key of Object.keys(patch)) {
    const value = patch[key];
    if (value === undefined) {
      if (!(key in current)) continue;
      next ??= { ...current };
      delete next[key];
    } else if (!Object.is(current[key], value)) {
      next ??= { ...current };
      next[key] = value;
    }
  }
  return next ?? current;
}

/** Shallow-merges `patch` into the node's props. A value of `undefined` removes the prop. */
export function updateNodeProps(document: LoomDocument, id: string, patch: Record<string, unknown>): LoomDocument {
  return replaceNode(document, id, (node) => {
    const props = mergeProps(node.props ?? {}, patch);
    return props === node.props ? node : { ...node, props };
  });
}

/** Replaces any of props, style and meta on the node. A style or meta of `undefined` removes it. */
export function updateNode(
  document: LoomDocument,
  id: string,
  patch: Partial<Pick<LoomNode, 'props' | 'style' | 'meta'>>,
): LoomDocument {
  return replaceNode(document, id, (node) => {
    let next = node;
    if ('props' in patch && patch.props !== node.props) next = { ...next, props: patch.props ?? {} };
    for (const key of ['style', 'meta'] as const) {
      if (!(key in patch) || patch[key] === node[key]) continue;
      next = { ...next };
      if (patch[key] === undefined) delete next[key];
      else (next as unknown as Record<string, unknown>)[key] = patch[key];
    }
    return next;
  });
}

/**
 * Merges into the override for an `<Editable>`: `props` are shallow-merged (a value of `undefined`
 * removes the prop), `style` and `meta` replace what is stored when present in the patch.
 * `null` removes the override (back to source props).
 */
export function updateOverride(
  document: LoomDocument,
  editableId: string,
  patch: EditableOverride | null,
): LoomDocument {
  const overrides = document.overrides ?? {};
  const current = overrides[editableId];
  if (patch === null) {
    if (current === undefined) return document;
    const rest = { ...overrides };
    delete rest[editableId];
    return { ...document, overrides: rest };
  }
  const next: EditableOverride = { ...current };
  if (patch.props) next.props = mergeProps(current?.props ?? {}, patch.props);
  for (const key of ['style', 'meta'] as const) {
    if (!(key in patch)) continue;
    if (patch[key] === undefined) delete next[key];
    else (next as Record<string, unknown>)[key] = patch[key];
  }
  if (current && deepEqual(current, next)) return document;
  return { ...document, overrides: { ...overrides, [editableId]: next } };
}

/**
 * Sets one style declaration. `target` is `base`, `hover` or a breakpoint id.
 * A value of `undefined` or `''` removes the declaration. Returns the new style; groups that end
 * up empty are removed, and the same object is returned when nothing changes.
 */
export function setStyleValue(
  style: NodeStyle | undefined,
  target: string,
  property: string,
  value: string | number | undefined,
): NodeStyle {
  const current: NodeStyle = style ?? {};
  const responsive = target !== 'base' && target !== 'hover';
  const declarations: StyleDeclarations | undefined = responsive
    ? current.responsive?.[target]
    : current[target as 'base' | 'hover'];
  const remove = value === undefined || value === '';

  if (remove ? !declarations || !(property in declarations) : declarations?.[property] === value) return current;

  const nextDeclarations: StyleDeclarations = { ...declarations };
  if (remove) delete nextDeclarations[property];
  else nextDeclarations[property] = value as string | number;
  const empty = Object.keys(nextDeclarations).length === 0;

  const next: NodeStyle = { ...current };
  if (responsive) {
    const nextResponsive = { ...current.responsive };
    if (empty) delete nextResponsive[target];
    else nextResponsive[target] = nextDeclarations;
    if (Object.keys(nextResponsive).length === 0) delete next.responsive;
    else next.responsive = nextResponsive;
  } else if (empty) {
    delete next[target as 'base' | 'hover'];
  } else {
    next[target as 'base' | 'hover'] = nextDeclarations;
  }
  return next;
}
