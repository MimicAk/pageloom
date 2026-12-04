import {
  createContext,
  memo,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { AreaRef, LoomConfig, LoomDocument, LoomNode, Placement } from '@mimicak/pageloom-core';
import {
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  EyeOff,
  File,
  LayoutTemplate,
  Lock,
  LockOpen,
  MoreHorizontal,
  PencilLine,
  Search,
  X,
} from 'lucide-react';
import { useEditor, useEditorState } from '../context';
import { humanize } from '../controls/FieldList';
import { autoScrollSpeed } from '../drop';
import { fuzzyMatch, mergeRanges, type Range } from '../fuzzy';
import { nodeTitle } from '../selectors';
import { childrenOf, locate, placementAt, type EditorStore } from '../store';
import { cx, Highlight, NamedIcon } from '../ui';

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

function allChildren(node: LoomNode): LoomNode[] {
  return [...(node.children ?? []), ...Object.values(node.slots ?? {}).flat()];
}

/**
 * The rows a search keeps: every node whose name or type matches all words of
 * the query, plus its ancestors (so the match stays reachable in the tree).
 * `null` when there is no query.
 */
export function filterTree(document: LoomDocument, config: LoomConfig, query: string): Set<string> | null {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const keep = new Set<string>();
  const visit = (node: LoomNode): boolean => {
    const haystack = `${nodeTitle(config, node)} ${node.type}`.toLowerCase();
    let matched = words.every((word) => haystack.includes(word));
    for (const child of allChildren(node)) if (visit(child)) matched = true;
    if (matched) keep.add(node.id);
    return matched;
  };
  for (const node of document.root) visit(node);
  for (const list of Object.values(document.regions)) for (const node of list) visit(node);
  return keep;
}

/** Ids of every node that has children: what "collapse all" closes. */
export function branchIds(document: LoomDocument): string[] {
  const ids: string[] = [];
  const visit = (node: LoomNode) => {
    const kids = allChildren(node);
    if (kids.length > 0) ids.push(node.id);
    kids.forEach(visit);
  };
  document.root.forEach(visit);
  for (const list of Object.values(document.regions)) list.forEach(visit);
  return ids;
}

/** Which branches are closed. A store of its own, so that a row re-renders only when its own state flips. */
export interface CollapseStore {
  isCollapsed(id: string): boolean;
  toggle(id: string): void;
  setCollapsed(ids: string[]): void;
  expand(ids: string[]): void;
  subscribe(listener: () => void): () => void;
}

export function createCollapseStore(): CollapseStore {
  let collapsed = new Set<string>();
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of [...listeners]) listener();
  };
  return {
    isCollapsed: (id) => collapsed.has(id),
    toggle(id) {
      collapsed = new Set(collapsed);
      if (!collapsed.delete(id)) collapsed.add(id);
      emit();
    },
    setCollapsed(ids) {
      collapsed = new Set(ids);
      emit();
    },
    expand(ids) {
      if (!ids.some((id) => collapsed.has(id))) return;
      collapsed = new Set(collapsed);
      for (const id of ids) collapsed.delete(id);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

interface NavContextValue {
  collapse: CollapseStore;
  /** Rows kept by the search; `null` without a search. */
  visible: Set<string> | null;
  query: string;
}

const NavContext = createContext<NavContextValue | null>(null);

function focusRow(from: Element, step: 1 | -1 | 'first' | 'last') {
  const scope = from.closest('.lme-nav');
  const rows = Array.from(scope?.querySelectorAll<HTMLElement>(ROW) ?? []);
  const at = rows.indexOf(from as HTMLElement);
  const next = step === 'first' ? rows[0] : step === 'last' ? rows[rows.length - 1] : rows[at + step];
  next?.focus();
}

function titleRanges(title: string, query: string): Range[] | undefined {
  const words = query.split(/\s+/).filter(Boolean);
  if (words.length === 0) return undefined;
  const ranges: Range[] = [];
  for (const word of words) {
    const hit = fuzzyMatch(word, title, false);
    if (hit) ranges.push(...hit.ranges);
  }
  return ranges.length > 0 ? mergeRanges(ranges) : undefined;
}

interface NavNodeProps {
  node: LoomNode;
  depth: number;
}

const NavNode = memo(function NavNode({ node, depth }: NavNodeProps) {
  const { store, config, openContextMenu } = useEditor();
  const nav = useContext(NavContext)!;
  const selected = useEditorState((state) => state.selection?.kind === 'node' && state.selection.id === node.id);
  const hovered = useEditorState((state) => state.hover?.kind === 'node' && state.hover.id === node.id);
  const collapsed = useSyncExternalStore(
    nav.collapse.subscribe,
    () => nav.collapse.isCollapsed(node.id),
    () => false,
  );
  const [renaming, setRenaming] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const definition = config.registry.get(node.type);
  const slots = Object.entries(node.slots ?? {});
  const kids = node.children ?? [];
  const expandable = kids.length > 0 || slots.some(([, list]) => list.length > 0);
  // A search shows every match, whatever was collapsed before.
  const open = nav.visible ? true : !collapsed;
  const title = nodeTitle(config, node);
  const hidden = config.breakpoints.every((b) => node.meta?.hiddenOn?.includes(b.id));
  const partlyHidden = !hidden && (node.meta?.hiddenOn?.length ?? 0) > 0;
  const locked = !!node.meta?.locked;

  useEffect(() => {
    if (selected) row.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);

  if (nav.visible && !nav.visible.has(node.id)) return null;

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    // Alt+arrows reorder among siblings: the keyboard form of dragging a row.
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      store.moveBy(node.id, event.key === 'ArrowUp' ? -1 : 1);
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
          nav.collapse.toggle(node.id);
        }
        break;
      case 'ArrowLeft':
        if (expandable && open && !nav.visible) {
          event.preventDefault();
          nav.collapse.toggle(node.id);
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
    if (event.button !== 0 || renaming || locked) return;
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
        aria-label={`${title}${hidden ? ', hidden' : ''}${locked ? ', locked' : ''}`}
        tabIndex={selected || depth === 0 ? 0 : -1}
        data-nav-row=""
        data-nav-id={node.id}
        data-nav-container={definition?.container ? '' : undefined}
        className={cx(
          'lme-nav__row',
          selected && 'lme-is-selected',
          hovered && 'lme-is-hovered',
          hidden && 'lme-is-hidden',
          locked && 'lme-is-locked',
        )}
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
              nav.collapse.toggle(node.id);
            }}
          >
            <ChevronRight size={12} aria-hidden="true" />
          </button>
        ) : (
          <span className="lme-nav__toggle" aria-hidden="true" />
        )}
        <span className="lme-nav__icon" data-kind={definition?.propsMode === 'spread' ? 'component' : undefined}>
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
          <span className="lme-nav__title" title={title}>
            <Highlight text={title} ranges={nav.query ? titleRanges(title, nav.query) : undefined} />
          </span>
        )}
        {partlyHidden ? <span className="lme-nav__badge lme-nav__badge--text">partly hidden</span> : null}
        <span className="lme-nav__actions">
          <button
            type="button"
            className={cx('lme-nav__action', locked && 'lme-is-on')}
            tabIndex={selected ? 0 : -1}
            aria-label={locked ? `Unlock ${title}` : `Lock ${title}`}
            aria-pressed={locked}
            title={locked ? 'Unlock' : 'Lock: cannot be moved or deleted'}
            onClick={(event) => {
              event.stopPropagation();
              store.toggleLocked(node.id);
            }}
          >
            {locked ? <Lock size={13} aria-hidden="true" /> : <LockOpen size={13} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={cx('lme-nav__action', hidden && 'lme-is-on')}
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

/**
 * Pointer drag of a navigator row onto another row (before, after, inside) or
 * onto an area heading. The list scrolls while the pointer is near its top or
 * bottom edge.
 */
function startRowDrag(store: EditorStore, id: string, down: ReactPointerEvent<HTMLDivElement>) {
  const row = down.currentTarget;
  const tree = row.closest('.lme-nav') ?? document;
  const scroller = row.closest<HTMLElement>('.lme-left__body');
  const pointerId = down.pointerId;
  const startX = down.clientX;
  const startY = down.clientY;
  let active = false;
  let placement: Placement | null = null;
  let lastX = startX;
  let lastY = startY;
  let frame = 0;

  const update = () => {
    clearDropMarks(tree);
    placement = null;
    const under = document.elementFromPoint(lastX, lastY);
    const areaRow = under?.closest<HTMLElement>('[data-nav-area]');
    const targetRow = under?.closest<HTMLElement>('[data-nav-id]');
    if (targetRow?.dataset.navId === id) return;
    if (targetRow && targetRow.dataset.navId !== id) {
      const box = targetRow.getBoundingClientRect();
      const zone = rowZone(box.top, box.height, lastY, targetRow.hasAttribute('data-nav-container'));
      const candidate = navPlacement(store, targetRow.dataset.navId ?? '', zone);
      if (candidate && store.canMoveTo(id, candidate)) {
        placement = candidate;
        targetRow.setAttribute('data-nav-drop', zone);
      } else {
        targetRow.setAttribute('data-nav-drop', 'no');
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

  const scroll = () => {
    frame = requestAnimationFrame(scroll);
    if (!scroller) return;
    const box = scroller.getBoundingClientRect();
    const speed = autoScrollSpeed(lastY - box.top, box.height, 36, 12);
    if (speed === 0) return;
    const before = scroller.scrollTop;
    scroller.scrollTop += speed;
    if (scroller.scrollTop !== before) update();
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    lastX = event.clientX;
    lastY = event.clientY;
    if (!active) {
      if (Math.hypot(lastX - startX, lastY - startY) < 5) return;
      active = true;
      try {
        row.setPointerCapture(pointerId);
      } catch {
        /* continue without capture */
      }
      row.setAttribute('data-nav-dragging', '');
      frame = requestAnimationFrame(scroll);
    }
    update();
  };
  const onUp = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    row.removeEventListener('pointermove', onMove);
    row.removeEventListener('pointerup', onUp);
    row.removeEventListener('pointercancel', onUp);
    row.removeAttribute('data-nav-dragging');
    if (frame) cancelAnimationFrame(frame);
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
  const nav = useContext(NavContext)!;
  const shown = nav.visible ? nodes.filter((node) => nav.visible!.has(node.id)) : nodes;
  if (nav.visible && shown.length === 0) return null;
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
  const { store, config } = useEditor();
  const document = useEditorState((state) => state.document);
  const root = document.root;
  const regionContent = document.regions;
  const regions = useEditorState((state) => state.regions);
  const editables = useEditorState((state) => state.editables);
  const hasRootArea = useEditorState((state) => state.hasRootArea);
  const selectedNode = useEditorState((state) => (state.selection?.kind === 'node' ? state.selection.id : null));
  const [query, setQuery] = useState('');
  const collapse = useMemo(() => createCollapseStore(), []);
  const visible = useMemo(() => filterTree(document, config, query), [document, config, query]);
  const context = useMemo<NavContextValue>(() => ({ collapse, visible, query: query.trim() }), [collapse, visible, query]);
  const regionIds = Object.keys(regions);
  const editableIds = Object.keys(editables);
  // Content saved for a region that this page no longer renders is still listed, so it can be moved out.
  const orphaned = Object.keys(regionContent).filter((id) => !regions[id] && (regionContent[id]?.length ?? 0) > 0);

  // A selection made on the canvas opens the branches above it, so its row exists and can scroll into view.
  useEffect(() => {
    if (!selectedNode) return;
    const location = locate(store.getState().document, selectedNode);
    if (location) collapse.expand(location.ancestors.map((ancestor) => ancestor.id));
  }, [selectedNode, collapse, store]);

  const searching = visible !== null;
  const nothing = searching && visible.size === 0;

  return (
    <NavContext.Provider value={context}>
      <div className="lme-nav">
        <div className="lme-nav__bar">
          <label className="lme-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              className="lme-search__input"
              placeholder="Find a layer"
              aria-label="Find a layer"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  event.stopPropagation();
                  setQuery('');
                }
              }}
            />
            {query ? (
              <button type="button" className="lme-search__clear" aria-label="Clear the search" onClick={() => setQuery('')}>
                <X size={13} aria-hidden="true" />
              </button>
            ) : null}
          </label>
          <button
            type="button"
            className="lme-iconbtn"
            aria-label="Expand all layers"
            title="Expand all"
            disabled={searching}
            onClick={() => collapse.setCollapsed([])}
          >
            <ChevronsUpDown size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="lme-iconbtn"
            aria-label="Collapse all layers"
            title="Collapse all"
            disabled={searching}
            onClick={() => collapse.setCollapsed(branchIds(store.getState().document))}
          >
            <ChevronsDownUp size={15} aria-hidden="true" />
          </button>
        </div>
        {nothing ? (
          <div className="lme-empty lme-empty--block">
            <p>No layer matches “{query.trim()}”.</p>
            <button type="button" className="lme-btn lme-btn--default" onClick={() => setQuery('')}>
              Clear the search
            </button>
          </div>
        ) : null}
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
        {editableIds.length > 0 && !searching ? (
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
    </NavContext.Provider>
  );
}
