import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { normalizeControls } from '@pageloom/core';
import { useEditor, useEditorState } from '../context';
import { elementFor, targetFromElement } from '../dom';
import { DRAGGING_ATTR } from '../drag';
import { fitScale } from '../drop';
import { beginInlineEdit, EDITING_ATTR } from '../inline';
import { handleShortcut } from '../keyboard';
import { findField, nodeTitle } from '../selectors';
import { locate } from '../store';
import { cx } from '../ui';
import { Overlays } from './Overlays';

export const PREVIEW_ATTR = 'data-lme-preview';
const STYLE_ATTR = 'data-lme-canvas';

/** CSS the editor adds to the canvas document: placeholder look, inline-edit outline, drag cursor. */
export function canvasCss(attrs: { empty: string }, accent: string): string {
  const empty = `[${attrs.empty}]`;
  return [
    `${empty}{box-sizing:border-box;min-height:56px;display:flex;align-items:center;justify-content:center;` +
      `padding:8px;border-radius:6px;outline:1.5px dashed ${accent};outline-offset:-2px;` +
      `background:color-mix(in srgb, ${accent} 6%, transparent);color:${accent};` +
      `font:500 12px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center}`,
    `${empty}::after{content:"Drop a widget here"}`,
    `html[${PREVIEW_ATTR}] ${empty}{display:none}`,
    `[${EDITING_ATTR}]{outline:2px solid ${accent};outline-offset:2px;cursor:text;-webkit-user-select:text;user-select:text}`,
    `html[${DRAGGING_ATTR}],html[${DRAGGING_ATTR}] *{cursor:grabbing !important;-webkit-user-select:none !important;user-select:none !important}`,
  ].join('\n');
}

/** The canvas: the host's page in a same-origin iframe, sized to the active breakpoint, with the overlays on top. */
export function Canvas({ src }: { src: string }) {
  const env = useEditor();
  const { store, config, canvas, drag, openContextMenu } = env;
  const breakpoint = useEditorState((state) => state.breakpoint);
  const preview = useEditorState((state) => state.preview);
  const canvasReady = useEditorState((state) => state.canvasReady);
  const selection = useEditorState((state) => state.selection);
  const stage = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const [epoch, setEpoch] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [editing, setEditing] = useState(false);
  const editingElement = useRef<HTMLElement | null>(null);
  const live = useRef({ preview });
  live.current = { preview };

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => {
      const style = getComputedStyle(element);
      const width = element.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
      const height = element.clientHeight - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);
      setAvailable((current) => (current.width === width && current.height === height ? current : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [preview]);

  const definition = config.breakpoints.find((b) => b.id === breakpoint) ?? config.breakpoints[0];
  const isBase = definition?.id === config.breakpoints[0]?.id;
  const previewWidth = definition?.previewWidth ?? 1280;
  // The base breakpoint uses all the room there is; narrower ones keep their own width.
  const width = isBase ? Math.max(previewWidth, available.width) : previewWidth;
  const scale = available.width > 0 ? fitScale(width, available.width) : 1;
  const height = available.height > 0 ? available.height / scale : 600;
  canvas.scale = scale;

  // Listeners on the canvas document. Re-attached when the iframe loads a new document.
  useEffect(() => {
    let doc: Document | null;
    try {
      doc = canvas.iframe?.contentDocument ?? null;
      void doc?.documentElement;
    } catch {
      setBlocked(true);
      return;
    }
    if (!doc || !doc.documentElement) return;
    const view = doc.defaultView;
    const attrs = canvas.attrs;
    const root = doc.documentElement;

    let style = doc.querySelector(`style[${STYLE_ATTR}]`);
    if (!style) {
      style = doc.createElement('style');
      style.setAttribute(STYLE_ATTR, '');
      (doc.head ?? root).appendChild(style);
    }
    const host = stage.current?.closest('.lme-root');
    const accent = (host ? getComputedStyle(host).getPropertyValue('--lme-accent').trim() : '') || '#0f766e';
    style.textContent = canvasCss(attrs, accent);
    root.toggleAttribute(PREVIEW_ATTR, live.current.preview);

    const isEditingTarget = (target: EventTarget | null) =>
      !!editingElement.current && editingElement.current.contains(target as Node);

    const onPointerMove = (event: PointerEvent) => {
      if (live.current.preview || editingElement.current || drag.getState().active) return;
      store.setHover(targetFromElement(event.target as Element, attrs)?.selection ?? null);
    };
    const onPointerLeave = () => store.setHover(null);

    const onPointerDown = (event: PointerEvent) => {
      if (live.current.preview || event.button !== 0 || isEditingTarget(event.target)) return;
      const target = targetFromElement(event.target as Element, attrs);
      if (target?.selection.kind !== 'node') return;
      const node = locate(store.getState().document, target.selection.id)?.node;
      if (!node || node.meta?.locked) return;
      drag.begin({ kind: 'move', id: node.id, label: nodeTitle(config, node) }, event, 'canvas');
    };

    const onClick = (event: MouseEvent) => {
      const element = event.target as Element;
      // The editor must stay on this page: links and submits never navigate, in preview too.
      if (element.closest?.('a[href],button[type="submit"],input[type="submit"],button:not([type])')) {
        if (element.closest('a[href],form')) event.preventDefault();
      }
      if (live.current.preview || isEditingTarget(event.target)) return;
      store.select(targetFromElement(element, attrs)?.selection ?? null);
    };

    const onSubmit = (event: Event) => event.preventDefault();

    const onDoubleClick = (event: MouseEvent) => {
      if (live.current.preview || editingElement.current) return;
      const inline = (event.target as Element).closest?.(`[${attrs.inline}]`) as HTMLElement | null;
      if (!inline) return;
      const owner = targetFromElement(inline, attrs);
      const prop = inline.getAttribute(attrs.inline);
      if (!owner || !prop) return;
      const state = store.getState();
      const controls =
        owner.selection.kind === 'node'
          ? config.registry.get(locate(state.document, owner.selection.id)?.node.type ?? '')?.controls
          : state.editables[owner.selection.id]?.controls;
      const type = findField(normalizeControls(controls), prop)?.type;
      event.preventDefault();
      store.select(owner.selection);
      store.setHover(null);
      editingElement.current = inline;
      setEditing(true);
      beginInlineEdit(inline, {
        mode: type === 'richtext' ? 'richtext' : type === 'textarea' ? 'textarea' : 'text',
        onCommit: (value) => store.setProp(owner.selection, prop, value),
        onEnd: () => {
          editingElement.current = null;
          setEditing(false);
        },
      });
    };

    const onContextMenu = (event: MouseEvent) => {
      if (live.current.preview || isEditingTarget(event.target)) return;
      event.preventDefault();
      const target = targetFromElement(event.target as Element, attrs)?.selection ?? null;
      store.select(target);
      const geometry = canvas.geometry();
      if (!geometry) return;
      openContextMenu({
        selection: target,
        x: geometry.left + event.clientX * geometry.scale,
        y: geometry.top + event.clientY * geometry.scale,
      });
    };

    const onKeyDown = (event: KeyboardEvent) => {
      handleShortcut(event, store);
    };
    const onDragStart = (event: Event) => {
      if (!live.current.preview) event.preventDefault();
    };

    doc.addEventListener('pointermove', onPointerMove, true);
    root.addEventListener('pointerleave', onPointerLeave);
    doc.addEventListener('pointerdown', onPointerDown, true);
    doc.addEventListener('click', onClick, true);
    doc.addEventListener('submit', onSubmit, true);
    doc.addEventListener('dblclick', onDoubleClick, true);
    doc.addEventListener('contextmenu', onContextMenu, true);
    doc.addEventListener('keydown', onKeyDown);
    doc.addEventListener('dragstart', onDragStart, true);
    view?.addEventListener('blur', onPointerLeave);

    if (store.getState().canvasReady) {
      store.setCanvasReady(true, { hasRootArea: !!doc.querySelector(`[${attrs.root}]`) });
    }

    return () => {
      doc.removeEventListener('pointermove', onPointerMove, true);
      root.removeEventListener('pointerleave', onPointerLeave);
      doc.removeEventListener('pointerdown', onPointerDown, true);
      doc.removeEventListener('click', onClick, true);
      doc.removeEventListener('submit', onSubmit, true);
      doc.removeEventListener('dblclick', onDoubleClick, true);
      doc.removeEventListener('contextmenu', onContextMenu, true);
      doc.removeEventListener('keydown', onKeyDown);
      doc.removeEventListener('dragstart', onDragStart, true);
      view?.removeEventListener('blur', onPointerLeave);
    };
  }, [epoch, canvasReady, canvas, config, drag, openContextMenu, store]);

  useEffect(() => {
    canvas.getDocument()?.documentElement?.toggleAttribute(PREVIEW_ATTR, preview);
  }, [preview, canvas, epoch, canvasReady]);

  // Bring a selection made outside the canvas (navigator, undo) into view.
  useEffect(() => {
    const element = elementFor(canvas.getDocument(), canvas.attrs, selection);
    const view = canvas.iframe?.contentWindow;
    if (!element || !view) return;
    const box = element.getBoundingClientRect();
    if (box.bottom < 0 || box.top > view.innerHeight) {
      element.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    }
  }, [selection, canvas]);

  // A page that never calls canvasReady is almost always a setup problem: say so instead of showing nothing.
  useEffect(() => {
    if (!loaded || canvasReady) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, [loaded, canvasReady]);

  return (
    <div className={cx('lme-stage', !isBase && 'lme-stage--device')} ref={stage}>
      <div className="lme-frame" style={{ width: Math.round(width * scale), height: available.height > 0 ? available.height : undefined }}>
        <iframe
          ref={(element) => {
            canvas.iframe = element;
          }}
          className="lme-frame__iframe"
          title="Page preview"
          src={src}
          style={{ width, height, transform: scale === 1 ? undefined : `scale(${scale})` }}
          onLoad={() => {
            setLoaded(true);
            setEpoch((value) => value + 1);
          }}
        />
        {preview ? null : <Overlays suspended={editing} />}
        {blocked ? (
          <div className="lme-frame__notice" role="alert">
            <strong>The page preview cannot be edited.</strong>
            <p>
              The preview address must be on the same origin (protocol, host and port) as the editor. Check the
              <code> previewUrl </code> given to the editor.
            </p>
          </div>
        ) : !canvasReady ? (
          <div className="lme-frame__notice" role="status">
            {slow ? (
              <>
                <strong>The page loaded but did not connect to the editor.</strong>
                <p>
                  The page at the preview address has to render this page key with <code>LoomPage</code> or
                  <code> EditablePage</code> inside <code>LoomProvider</code>.
                </p>
              </>
            ) : (
              <span className="lme-spinner" aria-label="Loading the page" />
            )}
          </div>
        ) : null}
      </div>
      {!isBase || scale < 1 ? (
        <p className="lme-stage__meta" aria-live="polite">
          {definition?.label} · {Math.round(width)}px{scale < 1 ? ` · shown at ${Math.round(scale * 100)}%` : ''}
        </p>
      ) : null}
    </div>
  );
}
