import type { NodeTemplate } from '@mimicak/pageloom-core';
import type { CanvasAttrs } from './dom';
import { resolveDrop, type DropTarget } from './dom';
import { autoScrollSpeed, type Rect } from './drop';
import { rememberWidget } from './prefs';
import type { EditorStore } from './store';

/** Live access to the canvas iframe and its geometry. */
export interface CanvasHandle {
  iframe: HTMLIFrameElement | null;
  /** Visual scale of the iframe (1 = unscaled). */
  scale: number;
  readonly attrs: CanvasAttrs;
  getDocument(): Document | null;
  /** Position of the iframe in the editor window and its inner size in canvas px. */
  geometry(): { left: number; top: number; scale: number; width: number; height: number } | null;
}

export function createCanvasHandle(attrs: CanvasAttrs): CanvasHandle {
  const handle: CanvasHandle = {
    iframe: null,
    scale: 1,
    attrs,
    getDocument() {
      try {
        return handle.iframe?.contentDocument ?? null;
      } catch {
        return null;
      }
    },
    geometry() {
      const iframe = handle.iframe;
      const view = iframe?.contentWindow;
      if (!iframe || !view) return null;
      const box = iframe.getBoundingClientRect();
      const scale = handle.scale || 1;
      return {
        left: box.left,
        top: box.top,
        scale,
        width: view.innerWidth || box.width / scale,
        height: view.innerHeight || box.height / scale,
      };
    },
  };
  return handle;
}

export type DragSource =
  | { kind: 'new'; type: string; label: string }
  | { kind: 'move'; id: string; label: string }
  /** A block from the library: its templates are inserted one after the other. */
  | { kind: 'block'; title: string; templates: NodeTemplate[]; label: string };

export interface DragState {
  active: boolean;
  label: string;
  /** Pointer position in the editor window. */
  x: number;
  y: number;
  /** Where the drop would go, in canvas coordinates; `null` when there is no valid place under the pointer. */
  target: DropTarget | null;
}

export interface DragController {
  getState(): DragState;
  subscribe(listener: () => void): () => void;
  /**
   * Call from a `pointerdown`. The drag only becomes active after the pointer
   * has moved a few px, so a plain click still works. `space` says which
   * document the event came from.
   */
  begin(source: DragSource, event: PointerEvent, space: 'editor' | 'canvas'): void;
  cancel(): void;
}

const IDLE: DragState = { active: false, label: '', x: 0, y: 0, target: null };
const THRESHOLD = 5;
export const DRAGGING_ATTR = 'data-lme-dragging';

export function createDragController(store: EditorStore, canvas: CanvasHandle): DragController {
  const listeners = new Set<() => void>();
  let state: DragState = IDLE;
  let stop: ((perform: boolean) => void) | null = null;

  const set = (next: DragState) => {
    state = next;
    for (const listener of [...listeners]) listener();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    cancel() {
      stop?.(false);
    },
    begin(source, event, space) {
      if (stop || event.button !== 0) return;
      const captureElement = event.target instanceof Element || isElement(event.target) ? (event.target as Element) : null;
      const owner = captureElement?.ownerDocument;
      if (!captureElement || !owner) return;
      const pointerId = event.pointerId;
      const startX = event.clientX;
      const startY = event.clientY;
      let active = false;
      let lastX = startX;
      let lastY = startY;
      let frame = 0;
      const view = owner.defaultView ?? window;

      const accepts =
        source.kind === 'new'
          ? (placement: DropTarget['placement']) => store.canPlaceAt(source.type, placement)
          : source.kind === 'block'
            ? (placement: DropTarget['placement']) => store.canInsertTemplate(source.templates, placement)
            : (placement: DropTarget['placement']) => store.canMoveTo(source.id, placement);

      /** Tells the canvas document whether the pointer is over a valid place, for its cursor. */
      const mark = (target: DropTarget | null) => {
        const root = canvas.getDocument()?.documentElement;
        const value = target ? 'ok' : 'blocked';
        if (root && root.getAttribute(DRAGGING_ATTR) !== value) root.setAttribute(DRAGGING_ATTR, value);
      };

      const update = () => {
        const geometry = canvas.geometry();
        const doc = canvas.getDocument();
        if (!geometry || !doc) {
          set({ active: true, label: source.label, x: lastX, y: lastY, target: null });
          return null;
        }
        const point =
          space === 'canvas'
            ? { x: lastX, y: lastY }
            : { x: (lastX - geometry.left) / geometry.scale, y: (lastY - geometry.top) / geometry.scale };
        const editorX = space === 'canvas' ? geometry.left + lastX * geometry.scale : lastX;
        const editorY = space === 'canvas' ? geometry.top + lastY * geometry.scale : lastY;
        const inside = point.x >= 0 && point.y >= 0 && point.x <= geometry.width && point.y <= geometry.height;
        const target = inside
          ? resolveDrop(doc, point, {
              attrs: canvas.attrs,
              config: store.config,
              document: store.getState().document,
              draggedId: source.kind === 'move' ? source.id : undefined,
              accepts,
            })
          : null;
        mark(target);
        set({ active: true, label: source.label, x: editorX, y: editorY, target });
        return { point, geometry, inside };
      };

      const tick = () => {
        frame = view.requestAnimationFrame(tick);
        const geometry = canvas.geometry();
        const canvasView = canvas.iframe?.contentWindow;
        if (!geometry || !canvasView) return;
        const x = space === 'canvas' ? lastX : (lastX - geometry.left) / geometry.scale;
        const y = space === 'canvas' ? lastY : (lastY - geometry.top) / geometry.scale;
        if (x < 0 || x > geometry.width || y < -40 || y > geometry.height + 40) return;
        const speed = autoScrollSpeed(y, geometry.height);
        if (speed === 0) return;
        const before = canvasView.scrollY;
        canvasView.scrollBy(0, speed);
        if (canvasView.scrollY !== before) update();
      };

      const activate = () => {
        active = true;
        try {
          captureElement.setPointerCapture(pointerId);
        } catch {
          /* the element may be gone; document listeners still get the events */
        }
        const doc = canvas.getDocument();
        doc?.documentElement.setAttribute(DRAGGING_ATTR, 'blocked');
        doc?.getSelection()?.removeAllRanges();
        store.setHover(null);
        frame = view.requestAnimationFrame(tick);
      };

      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        lastX = e.clientX;
        lastY = e.clientY;
        if (!active) {
          if (Math.hypot(lastX - startX, lastY - startY) < THRESHOLD) return;
          activate();
        }
        e.preventDefault();
        update();
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId === pointerId) finish(e.type === 'pointerup');
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && active) {
          e.preventDefault();
          e.stopPropagation();
          finish(false);
        }
      };
      const swallowClick = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
      };
      const keyTargets = [window, canvas.iframe?.contentWindow].filter((w): w is Window => !!w);

      const finish = (perform: boolean) => {
        stop = null;
        owner.removeEventListener('pointermove', onMove, true);
        owner.removeEventListener('pointerup', onUp, true);
        owner.removeEventListener('pointercancel', onUp, true);
        for (const target of keyTargets) target.removeEventListener('keydown', onKey, true);
        if (frame) view.cancelAnimationFrame(frame);
        if (!active) return;
        try {
          captureElement.releasePointerCapture(pointerId);
        } catch {
          /* already released */
        }
        canvas.getDocument()?.documentElement.removeAttribute(DRAGGING_ATTR);
        // The click that follows a drag must not select or activate anything.
        owner.addEventListener('click', swallowClick, true);
        view.setTimeout(() => owner.removeEventListener('click', swallowClick, true), 0);
        const target = state.target;
        set(IDLE);
        if (perform && target) {
          if (source.kind === 'new') {
            if (store.insertWidget(source.type, target.placement)) rememberWidget(source.type);
          } else if (source.kind === 'block') store.insertTemplate(source.templates, target.placement);
          else store.moveNode(source.id, target.placement);
        }
      };

      stop = finish;
      owner.addEventListener('pointermove', onMove, true);
      owner.addEventListener('pointerup', onUp, true);
      owner.addEventListener('pointercancel', onUp, true);
      for (const target of keyTargets) target.addEventListener('keydown', onKey, true);
    },
  };
}

/** `instanceof Element` fails for nodes of the iframe's realm. */
function isElement(value: unknown): value is Element {
  return !!value && typeof value === 'object' && (value as Node).nodeType === 1;
}

/** Scales a rectangle in canvas coordinates to the overlay layer that covers the iframe. */
export function toOverlayRect(rect: Rect, scale: number): Rect {
  return { left: rect.left * scale, top: rect.top * scale, width: rect.width * scale, height: rect.height * scale };
}
