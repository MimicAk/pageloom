import { useEffect, useRef, useState } from 'react';
import { useEditor, useEditorState } from '../context';
import { elementFor } from '../dom';
import { locate } from '../store';
import { styleTargetFor } from '../panels/styleGroups';
import { cx } from '../ui';
import {
  changesHeight,
  isCorner,
  RESIZE_EDGES,
  resizeBox,
  resizeDeclarations,
  sizeLabel,
  type ResizeEdge,
  type ResizeResult,
  type ResizeStart,
} from './resize';

/** Widgets whose resize crops the picture instead of setting a minimum height. */
const PICTURE_TYPES = new Set(['image']);

interface Drag {
  start: ResizeStart;
  x: number;
  y: number;
  id: string;
  picture: boolean;
  element: HTMLElement;
  /** The element's own inline style before the preview, restored on cancel and on release. */
  inline: string | null;
  result: ResizeResult | null;
}

/** The box the handles frame: the picture itself for images (not its caption), else the element. */
function measured(element: Element, picture: boolean): Element {
  return (picture && element.querySelector('img')) || element;
}

/**
 * Photoshop-style handles on the selected element: corners keep the proportions (Shift
 * frees them), edges change one dimension and crop pictures. The drag previews on the
 * element only; releasing writes one undo step, Esc cancels. Works with mouse, pen and touch.
 */
export function ResizeHandles({ suspended }: { suspended: boolean }) {
  const { store, config, canvas } = useEditor();
  const selection = useEditorState((state) => state.selection);
  const breakpoint = useEditorState((state) => state.breakpoint);
  const node = useEditorState((state) => (state.selection?.kind === 'node' ? locate(state.document, state.selection.id)?.node ?? null : null));
  const boxRef = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState(false);
  const active = !suspended && !!node && !node.meta?.locked;
  const picture = !!node && PICTURE_TYPES.has(node.type);

  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const box = boxRef.current;
      if (!box) return;
      const element = elementFor(canvas.getDocument(), canvas.attrs, selection);
      const r = element ? measured(element, picture).getBoundingClientRect() : null;
      if (!r || (r.width === 0 && r.height === 0)) {
        box.style.display = 'none';
        return;
      }
      const scale = canvas.scale || 1;
      // Handles on a side that touches the frame are pulled inside it, so they stay visible and
      // do not sit under the canvas-width handles next to the frame.
      const view = canvas.iframe?.contentWindow;
      const vw = view?.innerWidth ?? Infinity;
      const vh = view?.innerHeight ?? Infinity;
      const flags = [r.left <= 6 && 'l', r.right >= vw - 6 && 'r', r.top <= 6 && 't', r.bottom >= vh - 6 && 'b'].filter(Boolean).join(' ');
      if (box.dataset.inset !== flags) box.dataset.inset = flags;
      box.style.display = 'block';
      box.style.transform = `translate(${Math.round(r.left * scale)}px, ${Math.round(r.top * scale)}px)`;
      box.style.width = `${Math.round(r.width * scale)}px`;
      box.style.height = `${Math.round(r.height * scale)}px`;
      if (!drag.current && tagRef.current) tagRef.current.textContent = `${Math.round(r.width)} × ${Math.round(r.height)} px`;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, canvas, selection, picture]);

  const restore = (current: Drag) => {
    if (current.inline === null) current.element.removeAttribute('style');
    else current.element.setAttribute('style', current.inline);
  };

  const cancel = () => {
    const current = drag.current;
    if (!current) return;
    restore(current);
    drag.current = null;
    setDragging(false);
  };

  useEffect(() => {
    if (!dragging) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };
    const canvasDoc = canvas.getDocument();
    window.addEventListener('keydown', onKey, true);
    canvasDoc?.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      canvasDoc?.removeEventListener('keydown', onKey, true);
    };
  }, [dragging, canvas]);

  if (!active || !node) return null;

  const begin = (edge: ResizeEdge, event: React.PointerEvent<HTMLSpanElement>) => {
    const element = elementFor(canvas.getDocument(), canvas.attrs, selection) as HTMLElement | null;
    if (!element || event.button > 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const r = measured(element, picture).getBoundingClientRect();
    const parent = element.parentElement;
    let parentWidth = r.width;
    if (parent) {
      const cs = parent.ownerDocument.defaultView?.getComputedStyle(parent);
      parentWidth = parent.clientWidth - (cs ? parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) : 0);
    }
    const img = picture ? element.querySelector('img') : null;
    drag.current = {
      start: {
        edge,
        width: r.width,
        height: r.height,
        parentWidth: parentWidth || r.width,
        naturalRatio: img && img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : null,
      },
      x: event.clientX,
      y: event.clientY,
      id: node.id,
      picture,
      element,
      inline: element.getAttribute('style'),
      result: null,
    };
    setDragging(true);
  };

  const move = (event: React.PointerEvent) => {
    const current = drag.current;
    if (!current) return;
    const scale = canvas.scale || 1;
    const result = resizeBox(current.start, (event.clientX - current.x) / scale, (event.clientY - current.y) / scale, {
      free: event.shiftKey,
      noSnap: event.altKey,
    });
    current.result = result;
    // Preview with the same declarations the release writes, as inline styles (no undo entry).
    restore(current);
    const declarations = resizeDeclarations(result, { picture: current.picture, heightChanged: changesHeight(current.start.edge), prefix: config.classPrefix });
    for (const [property, value] of Object.entries(declarations)) {
      current.element.style.setProperty(property.startsWith('--') ? property : property.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), value);
    }
    if (tagRef.current) tagRef.current.textContent = sizeLabel(result);
  };

  const end = () => {
    const current = drag.current;
    if (!current) return;
    const result = current.result;
    cancel();
    if (!result) return;
    if (Math.abs(result.width - current.start.width) < 0.5 && Math.abs(result.height - current.start.height) < 0.5) return;
    store.setStyles(
      { kind: 'node', id: current.id },
      styleTargetFor(config, breakpoint, 'normal'),
      resizeDeclarations(result, { picture: current.picture, heightChanged: changesHeight(current.start.edge), prefix: config.classPrefix }),
      `resize:${current.id}:${Date.now()}`,
    );
  };

  return (
    <div className="lme-resize-layer" aria-hidden="true">
      <div ref={boxRef} className={cx('lme-resize', dragging && 'lme-resize--active')} style={{ display: 'none' }}>
        {RESIZE_EDGES.map((edge) => (
          <span
            key={edge}
            className={cx('lme-resize__handle', `lme-resize__handle--${edge}`)}
            title={isCorner(edge) ? 'Drag to resize. Shift frees the proportions, Alt turns off snapping.' : picture ? 'Drag to crop' : 'Drag to resize'}
            onPointerDown={(event) => begin(edge, event)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={cancel}
          />
        ))}
        <span ref={tagRef} className="lme-resize__tag" />
      </div>
    </div>
  );
}
