import {
  memo,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { AreaRef, Placement, LoomNode } from '@pageloom/core';
import { ChevronRight, Eye, EyeOff, File, LayoutTemplate, Lock, MoreHorizontal, PencilLine } from 'lucide-react';
import { useEditor, useEditorState } from '../context';
import { humanize } from '../controls/FieldList';
import { nodeTitle } from '../selectors';
import { childrenOf, locate, placementAt, type EditorStore } from '../store';
import { cx, NamedIcon } from '../ui';

const ROW = '[data-nav-row]';

export type DropZone = 'before' | 'after' | 'inside';

/** Which part of a row the pointer is in: the outer bands reorder, the middle of a container drops inside. */
export function rowZone(top: number, height: number, y: number, canContain: boolean): DropZone {
  const ratio = height > 0 ? (y - top) / height : 0;
  if (canContain) {
    if (ratio < 0.28) return 'before';
    if (ratio > 0.72) return 'after';
    return 'inside';
  }
  return ratio < 0.5 ? 'before' : 'after';
}

/** The placement a drop on a node row means. */
export function navPlacement(store: EditorStore, targetId: string, zone: DropZone): Placement | null {
  const location = locate(store.getState().document, targetId);
  if (!location) return null;
  if (zone === 'inside') return { parentId: targetId, index: childrenOf(location.node).length };
  return placementAt(location, zone === 'before' ? location.index : location.index + 1);
}

function focusRow(from: Element, step: 1 | -1 | 'first' | 'last') {
  const tree = from.closest('[role="tree"]');
  const rows = Array.from(tree?.querySelectorAll<HTMLElement>(ROW) ?? []);
  const at = rows.indexOf(from as HTMLElement);
  const next = step === 'first' ? rows[0] : step === 'last' ? rows[rows.length - 1] : rows[at + step];
  next?.focus();
}

interface NavNodeProps {
  node: LoomNode;
  depth: number;
}

const NavNode = memo(function NavNode({ node, depth }: NavNodeProps) {
  const { store, config, openContextMenu } = useEditor();
  const selected = useEditorState((state) => state.selection?.kind === 'node' && state.selection.id === node.id);
  const hovered = useEditorState((state) => state.hover?.kind === 'node' && state.hover.id === node.id);
  const [open, setOpen] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const definition = config.registry.get(node.type);
  const slots = Object.entries(node.slots ?? {});
  const kids = node.children ?? [];
  const expandable = kids.length > 0 || slots.some(([, list]) => list.length > 0);
  const title = nodeTitle(config, node);
  const hidden = config.breakpoints.every((b) => node.meta?.hiddenOn?.includes(b.id));
  const partlyHidden = !hidden && (node.meta?.hiddenOn?.length ?? 0) > 0;

  useEffect(() => {
    if (selected) row.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    // Alt+arrows reorder among siblings: the keyboard form of dragging a row.
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      const location = locate(store.getState().document, node.id);
      if (!location) return;
      const index = event.key === 'ArrowUp' ? location.index - 1 : location.index + 2;
      if (index >= 0) store.moveNode(node.id, placementAt(location, index));
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-nav-id="${node.id}"]`)?.focus());
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusRow(event.currentTarget, 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusRow(event.currentTarget, -1);
        break;
      case 'Home':
        event.preventDefault();
        focusRow(event.currentTarget, 'first');
        break;
      case 'End':
        event.preventDefault();
        focusRow(event.currentTarget, 'last');
        break;
      case 'ArrowRight':
        if (expandable && !open) {
          event.preventDefault();
          setOpen(true);
        }
        break;
      case 'ArrowLeft':
        if (expandable && open) {
          event.preventDefault();
          setOpen(false);
        }
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        store.select({ kind: 'node', id: node.id });
        break;
      case 'F2':
        event.preventDefault();
        setRenaming(true);
        break;
      default:
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || renaming || node.meta?.locked) return;
    if ((event.target as Element).closest('button,input')) return;
    startRowDrag(store, node.id, event);
  };

  return (
    <li role="none" className="lme-nav__item">
      <div
        ref={row}
        role="treeitem"
        aria-selected={selected}
        aria-expanded={expandable ? open : undefined}
        aria-level={depth + 1}
        aria-label={`${title}${hidden ? ', hidden' : ''}`}
        tabIndex={selected || depth === 0 ? 0 : -1}
        data-nav-row=""
        data-nav-id={node.id}
        data-nav-container={definition?.container ? '' : undefined}
        className={cx('lme-nav__row', selected && 'lme-is-selected', hovered && 'lme-is-hovered', hidden && 'lme-is-hidden')}
        style={{ ['--lme-depth' as string]: depth }}
        onClick={() => store.select({ kind: 'node', id: node.id })}
        onDoubleClick={() => setRenaming(true)}
        onPointerEnter={() => store.setHover({ kind: 'node', id: node.id })}
        onPointerLeave={() => store.setHover(null)}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onContextMenu={(event) => {
          event.preventDefault();
          store.select({ kind: 'node', id: node.id });
          openContextMenu({ selection: { kind: 'node', id: node.id }, x: event.clientX, y: event.clientY });
        }}
      >
        {expandable ? (
          <button
            type="button"
            className={cx('lme-nav__toggle', open && 'lme-is-open')}
            tabIndex={-1}
            aria-label={open ? `Collapse ${title}` : `Expand ${title}`}
            onClick={(event) => {
              event.stopPropagation();
              setOpen((value) => !value);
            }}
          >
            <ChevronRight size={12} aria-hidden="true" />
          </button>
        ) : (
          <span className="lme-nav__toggle" aria-hidden="true" />
        )}
        <span className="lme-nav__icon">
          <NamedIcon name={definition?.icon ?? (definition?.propsMode === 'spread' ? 'component' : 'square')} size={14} />
        </span>
        {renaming ? (
          <input
            className="lme-input lme-nav__rename"
            aria-label={`Rename ${title}`}
            defaultValue={node.meta?.label ?? ''}
            placeholder={definition?.title ?? node.type}
            autoFocus
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onBlur={(event) => {
              store.renameNode(node.id, event.target.value);
              setRenaming(false);
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') {
                setRenaming(false);
                row.current?.focus();
              }
            }}
          />
        ) : (
          <span className="lme-nav__title">{title}</span>
        )}
        {node.meta?.locked ? <Lock size={12} className="lme-nav__badge" aria-label="Locked" /> : null}
        {partlyHidden ? <span className="lme-nav__badge lme-nav__badge--text">partly hidden</span> : null}
        <span className="lme-nav__actions">
          <button
            type="button"
            className="lme-nav__action"
            tabIndex={selected ? 0 : -1}
            aria-label={hidden ? `Show ${title}` : `Hide ${title}`}
            aria-pressed={hidden}
            title={hidden ? 'Show' : 'Hide'}
            onClick={(event) => {
              event.stopPropagation();
              store.toggleHidden(node.id);
            }}
          >
            {hidden ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="lme-nav__action"
            tabIndex={selected ? 0 : -1}
            aria-label={`More actions for ${title}`}
            aria-haspopup="menu"
            title="More actions"
            onClick={(event) => {
              event.stopPropagation();
              store.select({ kind: 'node', id: node.id });
              const box = event.currentTarget.getBoundingClientRect();
              openContextMenu({ selection: { kind: 'node', id: node.id }, x: box.left, y: box.bottom + 4 });
            }}
          >
            <MoreHorizontal size={13} aria-hidden="true" />
          </button>
        </span>
      </div>
      {expandable && open ? (
        <ul role="group" className="lme-nav__group">
          {kids.map((child) => (
            <NavNode key={child.id} node={child} depth={depth + 1} />
          ))}
          {slots.map(([slot, list]) =>
            list.length === 0 ? null : (
              <li role="none" key={`slot:${slot}`}>
                <div className="lme-nav__slot" style={{ ['--lme-depth' as string]: depth + 1 }}>
                  {humanize(slot)}
                </div>
                <ul role="group" className="lme-nav__group">
                  {list.map((child) => (
                    <NavNode key={child.id} node={child} depth={depth + 2} />
                  ))}
                </ul>
              </li>
            ),
          )}
        </ul>
      ) : null}
    </li>
  );
});

function clearDropMarks(scope: ParentNode) {
  scope.querySelectorAll('[data-nav-drop]').forEach((element) => element.removeAttribute('data-nav-drop'));
}

/** Pointer drag of a navigator row onto another row (before, after, inside) or onto an area heading. */
function startRowDrag(store: EditorStore, id: string, down: ReactPointerEvent<HTMLDivElement>) {
  const row = down.currentTarget;
  const tree = row.closest('[role="tree"]')?.parentElement ?? document;
  const pointerId = down.pointerId;
  const startX = down.clientX;
  const startY = down.clientY;
  let active = false;
  let placement: Placement | null = null;

  const onMove = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    if (!active) {
      if (Math.hypot(event.clientX - startX, event.clientY - startY) < 5) return;
      active = true;
      try {
        row.setPointerCapture(pointerId);
      } catch {
        /* continue without capture */
      }
      row.setAttribute('data-nav-dragging', '');
    }
    clearDropMarks(tree);
    placement = null;
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const areaRow = under?.closest<HTMLElement>('[data-nav-area]');
    const targetRow = under?.closest<HTMLElement>('[data-nav-id]');
    if (targetRow?.dataset.navId === id) return;
    if (targetRow && targetRow.dataset.navId !== id) {
      const box = targetRow.getBoundingClientRect();
      const zone = rowZone(box.top, box.height, event.clientY, targetRow.hasAttribute('data-nav-container'));
      const candidate = navPlacement(store, targetRow.dataset.navId ?? '', zone);
      if (candidate && store.canMoveTo(id, candidate)) {
        placement = candidate;
        targetRow.setAttribute('data-nav-drop', zone);
      }
      return;
    }
    if (areaRow) {
      const value = areaRow.dataset.navArea ?? '';
      const area: AreaRef = value === 'root' ? { kind: 'root' } : { kind: 'region', regionId: value.slice('region:'.length) };
      const state = store.getState();
      const length = area.kind === 'root' ? state.document.root.length : (state.document.regions[area.regionId] ?? []).length;
      const candidate: Placement = { area, index: length };
      if (store.canMoveTo(id, candidate)) {
        placement = candidate;
        areaRow.setAttribute('data-nav-drop', 'inside');
      }
    }
  };
  const onUp = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    row.removeEventListener('pointermove', onMove);
    row.removeEventListener('pointerup', onUp);
    row.removeEventListener('pointercancel', onUp);
    row.removeAttribute('data-nav-dragging');
    clearDropMarks(tree);
    if (!active) return;
    // Keep the click that ends the drag from selecting something else.
    const swallow = (click: Event) => {
      click.stopPropagation();
      click.preventDefault();
    };
    document.addEventListener('click', swallow, true);
    setTimeout(() => document.removeEventListener('click', swallow, true), 0);
    if (event.type === 'pointerup' && placement) store.moveNode(id, placement);
  };
  row.addEventListener('pointermove', onMove);
  row.addEventListener('pointerup', onUp);
  row.addEventListener('pointercancel', onUp);
}

function AreaTree({ area, title, nodes, kind }: { area: string; title: string; nodes: LoomNode[]; kind: 'root' | 'region' }) {
  return (
    <section className="lme-nav__area" aria-label={title}>
      <h3 className="lme-nav__heading" data-nav-area={area}>
        {kind === 'root' ? <File size={13} aria-hidden="true" /> : <LayoutTemplate size={13} aria-hidden="true" />}
        <span>{title}</span>
        <span className="lme-count">{nodes.length}</span>
      </h3>
      {nodes.length === 0 ? (
        <p className="lme-empty lme-empty--small">Empty. Drag a widget here from the Add tab.</p>
      ) : (
        <ul role="tree" aria-label={title} className="lme-nav__group lme-nav__tree">
          {nodes.map((node) => (
            <NavNode key={node.id} node={node} depth={0} />
          ))}
        </ul>
      )}
    </section>
  );
}

const EMPTY: LoomNode[] = [];

function EditableRow({ id }: { id: string }) {
  const { store } = useEditor();
  const title = useEditorState((state) => state.document.overrides[id]?.meta?.label || state.editables[id]?.title || id);
  const selected = useEditorState((state) => state.selection?.kind === 'editable' && state.selection.id === id);
  const changed = useEditorState((state) => !!state.document.overrides[id]);
  return (
    <li>
      <button
        type="button"
        className={cx('lme-nav__row lme-nav__row--editable', selected && 'lme-is-selected')}
        aria-pressed={selected}
        onClick={() => store.select({ kind: 'editable', id })}
        onPointerEnter={() => store.setHover({ kind: 'editable', id })}
        onPointerLeave={() => store.setHover(null)}
      >
        <span className="lme-nav__icon">
          <PencilLine size={14} aria-hidden="true" />
        </span>
        <span className="lme-nav__title">{title}</span>
        {changed ? <span className="lme-nav__badge lme-nav__badge--text">changed</span> : null}
      </button>
    </li>
  );
}

/** Left panel tab: the page as a tree. Root, every registered region, and the registered editables. */
export function Navigator() {
  const root = useEditorState((state) => state.document.root);
  const regionContent = useEditorState((state) => state.document.regions);
  const regions = useEditorState((state) => state.regions);
  const editables = useEditorState((state) => state.editables);
  const hasRootArea = useEditorState((state) => state.hasRootArea);
  const regionIds = Object.keys(regions);
  const editableIds = Object.keys(editables);
  // Content saved for a region that this page no longer renders is still listed, so it can be moved out.
  const orphaned = Object.keys(regionContent).filter((id) => !regions[id] && (regionContent[id]?.length ?? 0) > 0);

  return (
    <div className="lme-nav">
      {hasRootArea || root.length > 0 ? <AreaTree area="root" kind="root" title="Page" nodes={root} /> : null}
      {regionIds.map((id) => (
        <AreaTree
          key={id}
          area={`region:${id}`}
          kind="region"
          title={regions[id]?.title ?? humanize(id)}
          nodes={regionContent[id] ?? EMPTY}
        />
      ))}
      {orphaned.map((id) => (
        <AreaTree key={id} area={`region:${id}`} kind="region" title={`${humanize(id)} (not on this page)`} nodes={regionContent[id] ?? EMPTY} />
      ))}
      {editableIds.length > 0 ? (
        <section className="lme-nav__area" aria-label="Editable parts of the page">
          <h3 className="lme-nav__heading">
            <PencilLine size={13} aria-hidden="true" />
            <span>Editable parts</span>
            <span className="lme-count">{editableIds.length}</span>
          </h3>
          <ul className="lme-nav__group">
            {editableIds.map((id) => (
              <EditableRow key={id} id={id} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
