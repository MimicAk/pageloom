import type { AreaRef, Placement, Selection, LoomConfig, LoomDocument, LoomNode } from '@mimicak/pageloom-core';
import { computeDropPosition, containsPoint, detectAxis, isNearEdge, type Point, type Rect } from './drop';
import { childrenOf, locate, placementAt, slotName } from './store';

/** Names of the data attributes of the DOM contract, built from the configured prefix. */
export interface CanvasAttrs {
  id: string;
  root: string;
  region: string;
  editable: string;
  empty: string;
  inline: string;
}

export function canvasAttrs(config: Pick<LoomConfig, 'classPrefix'>): CanvasAttrs {
  const p = `data-${config.classPrefix}`;
  return {
    id: `${p}-id`,
    root: `${p}-root`,
    region: `${p}-region`,
    editable: `${p}-editable`,
    empty: `${p}-empty`,
    inline: `${p}-inline`,
  };
}

export function attrSelector(name: string, value?: string): string {
  if (value === undefined) return `[${name}]`;
  return `[${name}="${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
}

export function rectOf(element: Element): Rect {
  const r = element.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

/** The node or editable an element belongs to: the nearest marked ancestor (or itself). */
export function targetFromElement(
  element: Element | null,
  attrs: CanvasAttrs,
): { selection: NonNullable<Selection>; element: Element } | null {
  const hit = element?.closest?.(`[${attrs.id}],[${attrs.editable}]`);
  if (!hit) return null;
  const nodeId = hit.getAttribute(attrs.id);
  if (nodeId) return { selection: { kind: 'node', id: nodeId }, element: hit };
  const editableId = hit.getAttribute(attrs.editable);
  if (editableId) return { selection: { kind: 'editable', id: editableId }, element: hit };
  return null;
}

export function elementFor(doc: Document | null, attrs: CanvasAttrs, selection: Selection): Element | null {
  if (!doc || !selection) return null;
  const name = selection.kind === 'node' ? attrs.id : attrs.editable;
  return doc.querySelector(attrSelector(name, selection.id));
}

/** Parses a `data-lm-empty` value into the placement of the first child of that empty slot or area. */
export function placementFromEmpty(value: string): Placement | null {
  if (!value) return null;
  if (value === 'root') return { area: { kind: 'root' }, index: 0 };
  if (value.startsWith('region:')) {
    return { area: { kind: 'region', regionId: value.slice('region:'.length) }, index: 0 };
  }
  const at = value.indexOf(':');
  const parentId = at < 0 ? value : value.slice(0, at);
  const slot = at < 0 ? undefined : slotName(value.slice(at + 1));
  return parentId ? { parentId, slot, index: 0 } : null;
}

export function emptyValue(placement: Placement): string {
  if ('parentId' in placement) return `${placement.parentId}:${placement.slot ?? 'default'}`;
  return placement.area.kind === 'root' ? 'root' : `region:${placement.area.regionId}`;
}

export interface DropTarget {
  placement: Placement;
  /** Insertion line in canvas viewport coordinates; `null` for an empty container. */
  line: Rect | null;
  /** The slot container (or placeholder) that receives the node. */
  highlight: Rect;
}

export interface DropContext {
  attrs: CanvasAttrs;
  config: LoomConfig;
  document: LoomDocument;
  /** Id of the node being moved, when moving. */
  draggedId?: string;
  /** Whether the dragged thing may go to this placement. */
  accepts(placement: Placement): boolean;
}

interface SlotBox {
  container: Element;
  /** Elements of the slot's nodes, in document order. */
  children: Element[];
  /** Index in the document list of each element in `children`. */
  indexes: number[];
}

function nodeChildren(container: Element, attrs: CanvasAttrs, nodes: LoomNode[]): Pick<SlotBox, 'children' | 'indexes'> {
  const order = new Map(nodes.map((node, index) => [node.id, index] as const));
  const children: Element[] = [];
  const indexes: number[] = [];
  for (const child of Array.from(container.children)) {
    const index = order.get(child.getAttribute(attrs.id) ?? '');
    if (index !== undefined) {
      children.push(child);
      indexes.push(index);
    }
  }
  return { children, indexes };
}

/** Finds the element that holds a list of nodes: the parent of the first node, or of the empty placeholder. */
function listBox(scope: Element | Document, attrs: CanvasAttrs, nodes: LoomNode[], emptyKey: string): SlotBox | null {
  const first = nodes[0];
  if (first) {
    const element = scope.querySelector(attrSelector(attrs.id, first.id));
    const container = element?.parentElement;
    if (!container) return null;
    return { container, ...nodeChildren(container, attrs, nodes) };
  }
  const placeholder = scope.querySelector(attrSelector(attrs.empty, emptyKey));
  const container = placeholder?.parentElement;
  return container ? { container, children: [], indexes: [] } : null;
}

function area(element: Element | null, attrs: CanvasAttrs): AreaRef | null {
  if (!element) return null;
  const regionId = element.getAttribute(attrs.region);
  if (regionId) return { kind: 'region', regionId };
  return element.hasAttribute(attrs.root) ? { kind: 'root' } : null;
}

function dropInBox(
  box: SlotBox,
  point: Point,
  listLength: number,
  toPlacement: (index: number) => Placement,
  context: DropContext,
): DropTarget | null {
  const view = box.container.ownerDocument.defaultView;
  const style = view?.getComputedStyle(box.container);
  const visible: Array<{ rect: Rect; index: number }> = [];
  box.children.forEach((child, i) => {
    const rect = rectOf(child);
    if (rect.width > 0 || rect.height > 0) visible.push({ rect, index: box.indexes[i]! });
  });
  const rects = visible.map((v) => v.rect);
  const containerRect = rectOf(box.container);
  const axis = detectAxis(rects, {
    display: style?.display,
    flexDirection: style?.flexDirection,
    gridAutoFlow: style?.gridAutoFlow,
  });
  const position = computeDropPosition(rects, point, axis, containerRect);
  let index: number;
  if (visible.length === 0) index = listLength;
  else if (position.index >= visible.length) index = visible[visible.length - 1]!.index + 1;
  else index = visible[position.index]!.index;
  const placement = toPlacement(index);
  if (!context.accepts(placement)) return null;
  return { placement, line: position.line, highlight: containerRect };
}

function distanceTo(rect: Rect, point: Point): number {
  const dx = Math.max(rect.left - point.x, 0, point.x - (rect.left + rect.width));
  const dy = Math.max(rect.top - point.y, 0, point.y - (rect.top + rect.height));
  return Math.hypot(dx, dy);
}

/**
 * Works out where something dragged to `point` (canvas viewport coordinates)
 * would land, from the live DOM of the canvas document.
 */
export function resolveDrop(doc: Document, point: Point, context: DropContext): DropTarget | null {
  const { attrs, config, document } = context;
  const hit = doc.elementFromPoint(point.x, point.y);
  if (!hit) return null;

  if (context.draggedId) {
    const own = doc.querySelector(attrSelector(attrs.id, context.draggedId));
    if (own?.contains(hit)) return null;
  }

  // 1. An empty slot or area placeholder.
  const placeholder = hit.closest(`[${attrs.empty}]`);
  if (placeholder) {
    const placement = placementFromEmpty(placeholder.getAttribute(attrs.empty) ?? '');
    if (placement && context.accepts(placement)) {
      return { placement, line: null, highlight: rectOf(placeholder) };
    }
  }

  // 2. Nodes under the pointer, innermost first.
  let nodeElement = hit.closest(`[${attrs.id}]`);
  let innermost = true;
  while (nodeElement) {
    const location = locate(document, nodeElement.getAttribute(attrs.id) ?? '');
    if (location) {
      const node = location.node;
      const definition = config.registry.get(node.type);
      const slots = [...(definition?.container ? ['default'] : []), ...(definition?.slots ?? [])];
      const parent = nodeElement.parentElement;
      const siblings = parent
        ? nodeChildren(
            parent,
            attrs,
            location.parent
              ? childrenOf(location.parent, location.slot)
              : location.area.kind === 'root'
                ? document.root
                : (document.regions[location.area.regionId] ?? []),
          )
        : null;

      if (slots.length > 0) {
        const rect = rectOf(nodeElement);
        const parentStyle = parent ? doc.defaultView?.getComputedStyle(parent) : undefined;
        const parentAxis = detectAxis(siblings ? siblings.children.map(rectOf) : [], {
          display: parentStyle?.display,
          flexDirection: parentStyle?.flexDirection,
        });
        // The outer band of a container means "next to it"; the middle means "into it".
        const nearEdge = innermost ? isNearEdge(rect, point, parentAxis) : null;
        if (!nearEdge) {
          const boxes = slots
            .map((slot) => ({
              slot,
              box: listBox(nodeElement!, attrs, childrenOf(node, slot), `${node.id}:${slot}`),
            }))
            .filter((entry): entry is { slot: string; box: SlotBox } => entry.box !== null)
            // A nested container's slots are also descendants: keep only this node's own.
            .filter((entry) => entry.box.container.closest(`[${attrs.id}]`) === nodeElement || entry.box.container === nodeElement)
            .sort(
              (a, b) =>
                Number(b.box.container.contains(hit)) - Number(a.box.container.contains(hit)) ||
                distanceTo(rectOf(a.box.container), point) - distanceTo(rectOf(b.box.container), point),
            );
          for (const { slot, box } of boxes) {
            const target = dropInBox(
              box,
              point,
              childrenOf(node, slot).length,
              (index) => ({ parentId: node.id, slot: slotName(slot), index }),
              context,
            );
            if (target) return target;
          }
        }
      }

      if (parent && siblings) {
        const length = location.parent
          ? childrenOf(location.parent, location.slot).length
          : siblings.children.length;
        const target = dropInBox(
          { container: parent, ...siblings },
          point,
          length,
          (index) => placementAt(location, index),
          context,
        );
        if (target) return target;
      }
    }
    innermost = false;
    nodeElement = nodeElement.parentElement?.closest(`[${attrs.id}]`) ?? null;
  }

  // 3. The area under the pointer, else the nearest one.
  const areaElements = Array.from(doc.querySelectorAll(`[${attrs.region}],[${attrs.root}]`));
  const under = hit.closest(`[${attrs.region}],[${attrs.root}]`);
  const ordered = areaElements
    .filter((element) => element !== under)
    .map((element) => ({ element, distance: distanceTo(rectOf(element), point) }))
    .sort((a, b) => a.distance - b.distance)
    .map((entry) => entry.element);
  if (under) ordered.unshift(under);
  for (const element of ordered) {
    const ref = area(element, attrs);
    if (!ref) continue;
    const nodes = ref.kind === 'root' ? document.root : (document.regions[ref.regionId] ?? []);
    const box =
      listBox(element, attrs, nodes, ref.kind === 'root' ? 'root' : `region:${ref.regionId}`) ??
      ({ container: element, children: [], indexes: [] } satisfies SlotBox);
    const target = dropInBox(box, point, nodes.length, (index) => ({ area: ref, index }), context);
    if (target) {
      if (element !== under && !containsPoint(target.highlight, point) && under) continue;
      return target;
    }
  }
  return null;
}
