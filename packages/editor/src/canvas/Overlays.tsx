import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { LoomConfig, LoomDocument, Placement } from '@mimicak/pageloom-core';
import { ArrowDown, ArrowUp, Ban, Copy, CornerLeftUp, Ellipsis, GripVertical, Plus, SquareDashed, Trash2 } from 'lucide-react';
import { useEditor, useEditorState } from '../context';
import { attrSelector, elementFor, rectOf, type CanvasAttrs } from '../dom';
import { detectAxis, type Rect } from '../drop';
import { selectionKind, selectionLabel } from '../selectors';
import { childrenOf, locate, placementAt } from '../store';
import { cx } from '../ui';
import { BAR_GAP, gapPoint, nudgeIntoView, placeToolbar, pointInView, scaleRect, type InsertPoint, type Size } from './placement';

/** Writes a box position to an element, only touching the DOM when it changed. Returns the box in overlay px. */
function placeFrame(element: HTMLElement | null, cache: { current: string }, box: DOMRect | null, scale: number): Rect | null {
  if (!element) return null;
  if (!box || (box.width === 0 && box.height === 0)) {
    if (cache.current !== 'hidden') {
      cache.current = 'hidden';
      element.style.display = 'none';
    }
    return null;
  }
  const rect = {
    left: Math.round(box.left * scale),
    top: Math.round(box.top * scale),
    width: Math.round(box.width * scale),
    height: Math.round(box.height * scale),
  };
  const key = `${rect.left},${rect.top},${rect.width},${rect.height}`;
  if (cache.current !== key) {
    cache.current = key;
    element.style.display = 'block';
    element.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
    element.style.width = `${rect.width}px`;
    element.style.height = `${rect.height}px`;
  }
  return rect;
}

/** Positions a toolbar or label next to `box`; measures the bar only when something changed. */
function placeBar(
  element: HTMLElement | null,
  cache: { current: string },
  box: Rect | null,
  viewport: Size,
  gap: number,
  revision: number,
): void {
  if (!element) return;
  if (!box) {
    if (cache.current !== 'hidden') {
      cache.current = 'hidden';
      element.style.display = 'none';
    }
    return;
  }
  const key = `${box.left},${box.top},${box.width},${box.height}|${viewport.width},${viewport.height}|${revision}`;
  if (cache.current === key) return;
  cache.current = key;
  element.style.display = 'flex';
  const placement = placeToolbar(box, { width: element.offsetWidth, height: element.offsetHeight }, viewport, gap);
  if (!placement.visible) {
    element.style.display = 'none';
    return;
  }
  element.style.transform = `translate(${Math.round(placement.left)}px, ${Math.round(placement.top)}px)`;
  element.setAttribute('data-side', placement.side);
}

type PointKey = 'before' | 'after' | 'inside' | 'end';
const POINT_KEYS: PointKey[] = ['before', 'after', 'inside', 'end'];

interface PointSpec {
  key: PointKey;
  placement: Placement;
  point: InsertPoint;
}

const samePlacement = (a: Placement, b: Placement): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * The "+" insert points for the element the pointer is on (or the selected
 * one): the gap before it, the gap after it, the end of it when it is a
 * container, and the end of the page. In canvas coordinates.
 */
export function measureInsertPoints(
  doc: Document,
  attrs: CanvasAttrs,
  config: LoomConfig,
  document: LoomDocument,
  anchorId: string | null,
  hasRootArea: boolean,
): PointSpec[] {
  const specs: PointSpec[] = [];
  const rectOfId = (id: string | undefined): Rect | null => {
    const element = id ? doc.querySelector(attrSelector(attrs.id, id)) : null;
    if (!element) return null;
    const rect = rectOf(element);
    return rect.width > 0 || rect.height > 0 ? rect : null;
  };
  const styleHint = (element: Element | null | undefined) => {
    const style = element ? doc.defaultView?.getComputedStyle(element) : undefined;
    return { display: style?.display, flexDirection: style?.flexDirection, gridAutoFlow: style?.gridAutoFlow };
  };

  const location = anchorId ? locate(document, anchorId) : null;
  const locked = !!location?.ancestors.some((ancestor) => ancestor.meta?.locked);
  if (location && !locked) {
    const element = doc.querySelector(attrSelector(attrs.id, location.node.id));
    const self = rectOfId(location.node.id);
    if (element && self) {
      const siblings = location.parent
        ? childrenOf(location.parent, location.slot)
        : location.area.kind === 'root'
          ? document.root
          : (document.regions[location.area.regionId] ?? []);
      const before = rectOfId(siblings[location.index - 1]?.id);
      const after = rectOfId(siblings[location.index + 1]?.id);
      const rects = [before, self, after].filter((rect): rect is Rect => rect !== null);
      const axis = detectAxis(rects, styleHint(element.parentElement));
      const first = gapPoint(before, self, axis);
      const second = gapPoint(self, after, axis);
      if (first) specs.push({ key: 'before', placement: placementAt(location, location.index), point: first });
      if (second) specs.push({ key: 'after', placement: placementAt(location, location.index + 1), point: second });

      const definition = config.registry.get(location.node.type);
      if (definition?.container && !location.node.meta?.locked) {
        const kids = childrenOf(location.node);
        if (kids.length === 0) {
          specs.push({
            key: 'inside',
            placement: { parentId: location.node.id, index: 0 },
            point: {
              // Towards the right edge, clear of the placeholder's centred label.
              x: self.left + self.width - Math.min(20, self.width / 4),
              y: self.top + self.height / 2,
              axis: 'column',
              line: { left: self.left, top: self.top + self.height / 2, width: 0, height: 0 },
            },
          });
        } else {
          const lastId = kids[kids.length - 1]!.id;
          const last = rectOfId(lastId);
          const previous = rectOfId(kids[kids.length - 2]?.id);
          const lastElement = doc.querySelector(attrSelector(attrs.id, lastId));
          if (last) {
            const inner = detectAxis(previous ? [previous, last] : [last], styleHint(lastElement?.parentElement));
            const point = gapPoint(last, null, inner);
            if (point) specs.push({ key: 'inside', placement: { parentId: location.node.id, index: kids.length }, point });
          }
        }
      }
    }
  }

  if (hasRootArea && document.root.length > 0) {
    const placement: Placement = { area: { kind: 'root' }, index: document.root.length };
    if (!specs.some((spec) => samePlacement(spec.placement, placement))) {
      const last = rectOfId(document.root[document.root.length - 1]!.id);
      const point = last ? gapPoint(last, null, 'column') : null;
      if (point) specs.push({ key: 'end', placement, point: { ...point, y: point.y + 14 } });
    }
  }
  return specs;
}

/**
 * Everything drawn over the canvas: hover outline with its label, selection
 * frame with its toolbar, "+" insert points and the drop indicators. All of it
 * lives in the editor window on a layer that covers the iframe; nothing is
 * added to the page. Positions are read from the canvas DOM once per
 * animation frame, and the DOM is only written when a position changed.
 */
export function Overlays({ suspended }: { suspended: boolean }) {
  const { store, config, canvas, drag, shell, actions, openContextMenu } = useEditor();
  const hover = useEditorState((state) => state.hover);
  const selection = useEditorState((state) => state.selection);
  const hasRootArea = useEditorState((state) => state.hasRootArea);
  const hoverLabel = useEditorState((state) => selectionLabel(state, config, state.hover));
  const hoverKind = useEditorState((state) => selectionKind(state, config, state.hover));
  const selectionName = useEditorState((state) => selectionLabel(state, config, state.selection));
  const kind = useEditorState((state) => selectionKind(state, config, state.selection));
  const hasParent = useEditorState((state) =>
    state.selection?.kind === 'node' ? !!locate(state.document, state.selection.id)?.parent : false,
  );
  const locked = useEditorState((state) =>
    state.selection?.kind === 'node' ? !!locate(state.document, state.selection.id)?.node.meta?.locked : false,
  );
  // Recomputed per document change, but they are booleans: the component only re-renders when one flips.
  const canUp = useEditorState((state) => (state.selection?.kind === 'node' ? store.canMoveBy(state.selection.id, -1) : false));
  const canDown = useEditorState((state) => (state.selection?.kind === 'node' ? store.canMoveBy(state.selection.id, 1) : false));
  const canWrap = useEditorState((state) => (state.selection?.kind === 'node' ? store.canWrapInContainer(state.selection.id) : false));
  const dragState = useSyncExternalStore(drag.subscribe, drag.getState, drag.getState);

  // The element the insert points belong to: what the pointer is on, kept for a
  // moment after the pointer leaves the page so it can reach a "+" in this window.
  const [anchor, setAnchor] = useState<string | null>(null);
  const overPoint = useRef(false);
  const release = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (release.current) clearTimeout(release.current);
    if (hover?.kind === 'node') setAnchor(hover.id);
    else if (!overPoint.current) release.current = setTimeout(() => setAnchor(null), 700);
    return () => {
      if (release.current) clearTimeout(release.current);
    };
  }, [hover]);
  const anchorId = anchor ?? (selection?.kind === 'node' ? selection.id : null);
  const anchorName = useEditorState((state) => (anchorId ? selectionLabel(state, config, { kind: 'node', id: anchorId }) : ''));

  const layerRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<HTMLDivElement>(null);
  const hoverLabelRef = useRef<HTMLSpanElement>(null);
  const selectionRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const pointRefs = useRef<Record<PointKey, HTMLDivElement | null>>({ before: null, after: null, inside: null, end: null });
  const points = useRef<Partial<Record<PointKey, PointSpec>>>({});
  const revision = useRef(0);
  revision.current += 1;
  const live = useRef({ hover, selection, suspended, dragging: dragState.active, anchorId, hasRootArea });
  live.current = { hover, selection, suspended, dragging: dragState.active, anchorId, hasRootArea };

  useEffect(() => {
    const hoverCache = { current: '' };
    const labelCache = { current: '' };
    const selectionCache = { current: '' };
    const barCache = { current: '' };
    let pointsKey = '';
    let lastDocument: LoomDocument | null = null;
    let documentRevision = 0;
    let frame = 0;

    const hidePoints = () => {
      for (const key of POINT_KEYS) {
        const element = pointRefs.current[key];
        if (element && element.style.display !== 'none') element.style.display = 'none';
      }
      points.current = {};
    };

    const tick = () => {
      frame = requestAnimationFrame(tick);
      const doc = canvas.getDocument();
      const state = live.current;
      const scale = canvas.scale || 1;
      const geometry = canvas.geometry();
      const viewport: Size = geometry
        ? { width: geometry.width * scale, height: geometry.height * scale }
        : { width: 0, height: 0 };

      const showHover =
        !state.suspended &&
        !state.dragging &&
        state.hover &&
        !(state.selection && state.hover.kind === state.selection.kind && state.hover.id === state.selection.id);
      const hoverElement = showHover ? elementFor(doc, canvas.attrs, state.hover) : null;
      const hoverBox = placeFrame(hoverRef.current, hoverCache, hoverElement?.getBoundingClientRect() ?? null, scale);
      placeBar(hoverLabelRef.current, labelCache, hoverBox, viewport, 3, revision.current);

      const selectionElement = state.suspended ? null : elementFor(doc, canvas.attrs, state.selection);
      const selectionBox = placeFrame(selectionRef.current, selectionCache, selectionElement?.getBoundingClientRect() ?? null, scale);
      placeBar(barRef.current, barCache, state.dragging ? null : selectionBox, viewport, BAR_GAP, revision.current);

      // Insert points: measured again only when the anchor, its box, the document or the viewport changed.
      if (!doc || state.suspended || state.dragging || viewport.width === 0) {
        if (pointsKey !== 'hidden') {
          pointsKey = 'hidden';
          hidePoints();
        }
        return;
      }
      const document = store.getState().document;
      if (document !== lastDocument) {
        lastDocument = document;
        documentRevision += 1;
      }
      const anchorElement = state.anchorId ? doc.querySelector(attrSelector(canvas.attrs.id, state.anchorId)) : null;
      const anchorBox = anchorElement?.getBoundingClientRect();
      const lastRoot = state.hasRootArea ? document.root[document.root.length - 1] : undefined;
      const lastBox = lastRoot ? doc.querySelector(attrSelector(canvas.attrs.id, lastRoot.id))?.getBoundingClientRect() : undefined;
      const key = [
        state.anchorId,
        anchorBox ? `${anchorBox.left},${anchorBox.top},${anchorBox.width},${anchorBox.height}` : '',
        lastBox ? `${lastBox.left},${lastBox.bottom}` : '',
        documentRevision,
        viewport.width,
        viewport.height,
        scale,
      ].join('|');
      if (key === pointsKey) return;
      pointsKey = key;
      const specs = measureInsertPoints(doc, canvas.attrs, config, document, state.anchorId, state.hasRootArea);
      const next: Partial<Record<PointKey, PointSpec>> = {};
      for (const pointKey of POINT_KEYS) {
        const element = pointRefs.current[pointKey];
        if (!element) continue;
        const spec = specs.find((candidate) => candidate.key === pointKey);
        const scaled = spec
          ? { ...spec.point, x: spec.point.x * scale, y: spec.point.y * scale, line: scaleRect(spec.point.line, scale) }
          : null;
        // A point on the very edge of the viewport (the first element of the page) is pulled inside it.
        const point = scaled && pointInView(scaled, viewport, -12) ? nudgeIntoView(scaled, viewport) : null;
        if (!spec || !point) {
          element.style.display = 'none';
          continue;
        }
        next[pointKey] = spec;
        element.style.display = 'block';
        element.setAttribute('data-axis', point.axis);
        element.style.transform = `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px)`;
        element.style.setProperty('--lme-line', `${Math.round(point.axis === 'column' ? point.line.width : point.line.height)}px`);
      }
      points.current = next;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [canvas, config, store]);

  // The cursor while dragging: "grabbing" over a valid place, "not allowed" elsewhere.
  useEffect(() => {
    const root = layerRef.current?.closest('.lme-root');
    if (!root) return;
    if (dragState.active) root.setAttribute('data-dragging', dragState.target ? 'ok' : 'blocked');
    else root.removeAttribute('data-dragging');
    return () => root.removeAttribute('data-dragging');
  }, [dragState.active, dragState.target]);

  const scale = canvas.scale || 1;
  const target = dragState.target;
  const isNode = selection?.kind === 'node';
  const dropHint = (() => {
    if (!dragState.active) return '';
    if (!target) return 'Not a place for this';
    const placement = target.placement;
    if ('parentId' in placement) {
      const parent = locate(store.getState().document, placement.parentId)?.node;
      return `Drop into ${parent ? selectionLabel(store.getState(), config, { kind: 'node', id: parent.id }) : 'this element'}`;
    }
    if (placement.area.kind === 'root') return 'Drop on the page';
    return `Drop into ${store.getState().regions[placement.area.regionId]?.title ?? placement.area.regionId}`;
  })();

  const openInsertAt = (key: PointKey, button: HTMLElement) => {
    const spec = points.current[key];
    if (!spec) return;
    const box = button.getBoundingClientRect();
    shell.open({ kind: 'insert', placement: spec.placement, x: box.left + box.width / 2, y: box.bottom + 8 });
  };

  const pointLabel: Record<PointKey, string> = {
    before: anchorName ? `Insert before ${anchorName}` : 'Insert here',
    after: anchorName ? `Insert after ${anchorName}` : 'Insert here',
    inside: anchorName ? `Insert inside ${anchorName}` : 'Insert here',
    end: 'Insert at the end of the page',
  };

  return (
    <>
      <div className="lme-overlay" ref={layerRef} aria-hidden={dragState.active ? true : undefined}>
        <div ref={hoverRef} className="lme-outline lme-outline--hover" data-kind={hoverKind || undefined} style={{ display: 'none' }} />
        <span ref={hoverLabelRef} className="lme-tag" data-kind={hoverKind || undefined} style={{ display: 'none' }}>
          {hoverLabel}
        </span>
        <div
          ref={selectionRef}
          className={cx('lme-outline lme-outline--selected', dragState.active && 'lme-is-muted')}
          data-kind={kind || undefined}
          style={{ display: 'none' }}
        />

        {POINT_KEYS.map((key) => (
          <div
            key={key}
            ref={(element) => {
              pointRefs.current[key] = element;
            }}
            className={cx('lme-insert', `lme-insert--${key}`)}
            style={{ display: 'none' }}
          >
            <button
              type="button"
              className="lme-insert__btn"
              aria-label={pointLabel[key]}
              aria-haspopup="dialog"
              title={pointLabel[key]}
              onPointerEnter={() => {
                overPoint.current = true;
                if (release.current) clearTimeout(release.current);
              }}
              onPointerLeave={() => {
                overPoint.current = false;
                if (!live.current.hover) release.current = setTimeout(() => setAnchor(null), 700);
              }}
              onClick={(event) => openInsertAt(key, event.currentTarget)}
            >
              <Plus size={12} aria-hidden="true" />
            </button>
          </div>
        ))}

        <div
          ref={barRef}
          className="lme-bar"
          data-kind={kind || undefined}
          role="toolbar"
          aria-label={selection ? `${selectionName} actions` : undefined}
          style={{ display: 'none' }}
        >
          {selection ? (
            <>
              {isNode && !locked ? (
                <button
                  type="button"
                  className="lme-bar__btn lme-bar__btn--grip"
                  aria-label={`Drag to move ${selectionName}`}
                  title="Drag to move"
                  tabIndex={-1}
                  onPointerDown={(event) =>
                    drag.begin({ kind: 'move', id: selection.id, label: selectionName }, event.nativeEvent, 'editor')
                  }
                >
                  <GripVertical size={13} aria-hidden="true" />
                </button>
              ) : null}
              <span className="lme-bar__name" title={kind === 'component' ? 'A component of this app' : kind === 'editable' ? 'Part of the page’s code' : undefined}>
                {selectionName}
              </span>
              {isNode ? (
                <>
                  <span className="lme-bar__sep" aria-hidden="true" />
                  <button type="button" className="lme-bar__btn" aria-label="Move up" title="Move up (Alt+↑)" disabled={!canUp} onClick={() => store.moveBy(selection.id, -1)}>
                    <ArrowUp size={13} aria-hidden="true" />
                  </button>
                  <button type="button" className="lme-bar__btn" aria-label="Move down" title="Move down (Alt+↓)" disabled={!canDown} onClick={() => store.moveBy(selection.id, 1)}>
                    <ArrowDown size={13} aria-hidden="true" />
                  </button>
                  {hasParent ? (
                    <button type="button" className="lme-bar__btn" aria-label="Select the containing element" title="Select parent (Esc)" onClick={() => store.selectParent()}>
                      <CornerLeftUp size={13} aria-hidden="true" />
                    </button>
                  ) : null}
                  <button type="button" className="lme-bar__btn" aria-label={`Duplicate ${selectionName}`} title="Duplicate" onClick={() => actions.duplicateNode(selection.id)}>
                    <Copy size={13} aria-hidden="true" />
                  </button>
                  <button type="button" className="lme-bar__btn" aria-label="Wrap in container" title="Wrap in container" disabled={!canWrap} onClick={() => actions.wrapInContainer(selection.id)}>
                    <SquareDashed size={13} aria-hidden="true" />
                  </button>
                  {!locked ? (
                    <button type="button" className="lme-bar__btn" aria-label={`Delete ${selectionName}`} title="Delete" onClick={() => actions.deleteNode(selection.id)}>
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  ) : null}
                </>
              ) : null}
              <button
                type="button"
                className="lme-bar__btn"
                aria-label="More actions"
                aria-haspopup="menu"
                title="More actions"
                onClick={(event) => {
                  const box = event.currentTarget.getBoundingClientRect();
                  openContextMenu({ selection, x: box.left, y: box.bottom + 6 });
                }}
              >
                <Ellipsis size={13} aria-hidden="true" />
              </button>
            </>
          ) : null}
        </div>

        {dragState.active && target ? (
          <>
            <div
              className="lme-drop-area"
              style={{
                transform: `translate(${target.highlight.left * scale}px, ${target.highlight.top * scale}px)`,
                width: target.highlight.width * scale,
                height: target.highlight.height * scale,
              }}
            />
            {target.line ? (
              <div
                className="lme-drop-line"
                data-axis={target.line.width >= target.line.height ? 'column' : 'row'}
                style={{
                  transform: `translate(${target.line.left * scale}px, ${target.line.top * scale}px)`,
                  width: Math.max(target.line.width * scale, 3),
                  height: Math.max(target.line.height * scale, 3),
                }}
              />
            ) : null}
          </>
        ) : null}
      </div>
      {dragState.active ? (
        <div
          className={cx('lme-ghost', !target && 'lme-ghost--blocked')}
          style={{ transform: `translate(${dragState.x + 14}px, ${dragState.y + 14}px)` }}
          aria-hidden="true"
        >
          <span className="lme-ghost__label">
            {target ? null : <Ban size={12} aria-hidden="true" />}
            {dragState.label}
          </span>
          <span className="lme-ghost__hint">{dropHint}</span>
        </div>
      ) : null}
    </>
  );
}
