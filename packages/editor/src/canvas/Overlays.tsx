import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Copy, CornerLeftUp, GripVertical, Trash2 } from 'lucide-react';
import { useEditor, useEditorState } from '../context';
import { elementFor } from '../dom';
import { selectionLabel } from '../selectors';
import { locate } from '../store';
import { cx } from '../ui';

/** Writes a box position to an element, only touching the DOM when it changed. */
function place(element: HTMLElement | null, cache: { current: string }, box: DOMRect | null, scale: number): boolean {
  if (!element) return false;
  if (!box || (box.width === 0 && box.height === 0)) {
    if (cache.current !== 'hidden') {
      cache.current = 'hidden';
      element.style.display = 'none';
    }
    return false;
  }
  const left = Math.round(box.left * scale);
  const top = Math.round(box.top * scale);
  const width = Math.round(box.width * scale);
  const height = Math.round(box.height * scale);
  const key = `${left},${top},${width},${height}`;
  if (cache.current !== key) {
    cache.current = key;
    element.style.display = 'block';
    element.style.transform = `translate(${left}px, ${top}px)`;
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
    // The label and toolbar flip inside the frame when there is no room above it.
    element.toggleAttribute('data-flip', top < 26);
  }
  return true;
}

/**
 * Hover outline, selection frame with its toolbar, and the drop indicators.
 * Drawn in the editor window on a layer that covers the iframe. Positions are
 * read from the canvas DOM once per animation frame, which keeps them right
 * through scrolling, resizing, image loads and re-renders without listening
 * for each of those separately.
 */
export function Overlays({ suspended }: { suspended: boolean }) {
  const { store, config, canvas, drag } = useEditor();
  const hover = useEditorState((state) => state.hover);
  const selection = useEditorState((state) => state.selection);
  const hoverLabel = useEditorState((state) => selectionLabel(state, config, state.hover));
  const selectionName = useEditorState((state) => selectionLabel(state, config, state.selection));
  const hasParent = useEditorState((state) =>
    state.selection?.kind === 'node' ? !!locate(state.document, state.selection.id)?.parent : false,
  );
  const locked = useEditorState((state) =>
    state.selection?.kind === 'node' ? !!locate(state.document, state.selection.id)?.node.meta?.locked : false,
  );
  const dragState = useSyncExternalStore(drag.subscribe, drag.getState, drag.getState);

  const hoverRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<HTMLDivElement>(null);
  const live = useRef({ hover, selection, suspended, dragging: dragState.active });
  live.current = { hover, selection, suspended, dragging: dragState.active };

  useEffect(() => {
    const hoverCache = { current: '' };
    const selectionCache = { current: '' };
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const doc = canvas.getDocument();
      const state = live.current;
      const scale = canvas.scale || 1;
      const showHover =
        !state.suspended &&
        !state.dragging &&
        state.hover &&
        !(state.selection && state.hover.kind === state.selection.kind && state.hover.id === state.selection.id);
      const hoverElement = showHover ? elementFor(doc, canvas.attrs, state.hover) : null;
      place(hoverRef.current, hoverCache, hoverElement?.getBoundingClientRect() ?? null, scale);
      const selectionElement = state.suspended ? null : elementFor(doc, canvas.attrs, state.selection);
      place(selectionRef.current, selectionCache, selectionElement?.getBoundingClientRect() ?? null, scale);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [canvas]);

  const scale = canvas.scale || 1;
  const target = dragState.target;
  const isNode = selection?.kind === 'node';

  return (
    <>
      <div className="lme-overlay" aria-hidden={dragState.active ? true : undefined}>
        <div ref={hoverRef} className="lme-outline lme-outline--hover" style={{ display: 'none' }}>
          <span className="lme-outline__label">{hoverLabel}</span>
        </div>
        <div
          ref={selectionRef}
          className={cx('lme-outline lme-outline--selected', dragState.active && 'lme-is-muted')}
          style={{ display: 'none' }}
        >
          {selection ? (
            <div className="lme-outline__bar" role="toolbar" aria-label={`${selectionName} actions`}>
              {isNode && !locked ? (
                <button
                  type="button"
                  className="lme-outline__btn lme-outline__btn--grip"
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
              <span className="lme-outline__name">{selectionName}</span>
              {isNode && hasParent ? (
                <button type="button" className="lme-outline__btn" aria-label="Select the containing element" title="Select parent (Esc)" onClick={() => store.selectParent()}>
                  <CornerLeftUp size={13} aria-hidden="true" />
                </button>
              ) : null}
              {isNode ? (
                <button type="button" className="lme-outline__btn" aria-label={`Duplicate ${selectionName}`} title="Duplicate" onClick={() => store.duplicateNode(selection.id)}>
                  <Copy size={13} aria-hidden="true" />
                </button>
              ) : null}
              {isNode && !locked ? (
                <button type="button" className="lme-outline__btn" aria-label={`Delete ${selectionName}`} title="Delete" onClick={() => store.removeNode(selection.id)}>
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              ) : null}
            </div>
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
          {dragState.label}
        </div>
      ) : null}
    </>
  );
}
