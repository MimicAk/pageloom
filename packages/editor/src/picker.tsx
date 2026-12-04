import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Placement } from '@mimicak/pageloom-core';
import { Search } from 'lucide-react';
import { allBlocks, userBlocksPref } from './blocks';
import { useEditor, type EditorEnv } from './context';
import { searchList } from './fuzzy';
import { palettePref, themePref, usePref, type ThemeMode } from './prefs';
import { nodeTitle } from './selectors';
import { isDirty, locate } from './store';
import { cx, Highlight, NamedIcon, useReturnFocus } from './ui';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '');
const MOD = isMac ? '⌘' : 'Ctrl+';

export interface PickerItem {
  id: string;
  title: string;
  /** Heading the item is listed under. */
  group: string;
  icon?: ReactNode;
  hint?: string;
  shortcut?: string;
  keywords?: string[];
  description?: string;
  run(): void;
}

interface PickerProps {
  label: string;
  placeholder: string;
  items: PickerItem[];
  emptyText: string;
  onClose(): void;
  footer?: ReactNode;
}

/**
 * A search field over a list of things to run: the combobox pattern, with
 * the focus kept in the field. Up/Down move, Enter runs, Escape closes.
 */
export function Picker({ label, placeholder, items, emptyText, onClose, footer }: PickerProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const searching = query.trim() !== '';

  const results = useMemo(() => {
    const found = searchList(query, items, (item) => ({
      title: item.title,
      keywords: item.keywords,
      description: item.description,
      extra: item.group,
    }));
    if (!query.trim()) return found;
    // The same thing listed under two headings (recently used, and its own group) shows once in a search.
    const seen = new Set<string>();
    return found.filter(({ item }) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
  }, [query, items]);

  // Without a query the items stay under their group headings; a search gives one ranked list.
  const rows = useMemo(() => {
    const out: Array<{ heading?: string; index: number }> = [];
    let previous: string | undefined;
    results.forEach((result, index) => {
      const heading = !searching && result.item.group !== previous ? result.item.group : undefined;
      previous = result.item.group;
      out.push({ heading, index });
    });
    return out;
  }, [results, searching]);

  const current = Math.min(active, Math.max(0, results.length - 1));

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [current, query]);

  const run = (index: number) => {
    const result = results[index];
    if (!result) return;
    onClose();
    result.item.run();
  };

  return (
    <div className="lme-picker">
      <label className="lme-search lme-picker__search">
        <Search size={15} aria-hidden="true" />
        <input
          type="text"
          className="lme-search__input"
          role="combobox"
          aria-label={label}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results[current] ? `${listId}-${current}` : undefined}
          placeholder={placeholder}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            const count = results.length;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (count > 0) setActive((current + (event.key === 'ArrowDown' ? 1 : -1) + count) % count);
            } else if (event.key === 'Home' && count > 0) {
              event.preventDefault();
              setActive(0);
            } else if (event.key === 'End' && count > 0) {
              event.preventDefault();
              setActive(count - 1);
            } else if (event.key === 'Enter') {
              event.preventDefault();
              run(current);
            } else if (event.key === 'Escape' || event.key === 'Tab') {
              event.preventDefault();
              event.stopPropagation();
              onClose();
            }
          }}
        />
      </label>
      <ul className="lme-picker__list" role="listbox" id={listId} aria-label={label} ref={list}>
        {rows.map(({ heading, index }) => {
          const { item, hit } = results[index]!;
          return (
            <li key={`${item.group}:${item.id}`} role="presentation">
              {heading ? (
                <div className="lme-picker__heading" role="presentation">
                  {heading}
                </div>
              ) : null}
              <div
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === current}
                className={cx('lme-picker__item', index === current && 'lme-is-active')}
                title={item.description}
                onPointerMove={() => {
                  if (index !== current) setActive(index);
                }}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => run(index)}
              >
                <span className="lme-picker__icon">{item.icon}</span>
                <span className="lme-picker__title">
                  <Highlight text={item.title} ranges={hit.ranges} />
                </span>
                {searching || item.hint ? <span className="lme-picker__hint">{item.hint ?? item.group}</span> : null}
                {item.shortcut ? <kbd className="lme-picker__kbd">{item.shortcut}</kbd> : null}
              </div>
            </li>
          );
        })}
      </ul>
      {results.length === 0 ? (
        <p className="lme-picker__empty" role="status">
          {emptyText.replace('{query}', query.trim())}
        </p>
      ) : null}
      {footer ? <div className="lme-picker__footer">{footer}</div> : null}
    </div>
  );
}

/** Closes a floating surface on a pointer press outside it, and when the window loses focus or is resized. */
function useDismiss(ref: { current: HTMLElement | null }, onClose: () => void): void {
  useEffect(() => {
    const press = (event: Event) => {
      if (ref.current && event.target instanceof Node && ref.current.contains(event.target)) return;
      onClose();
    };
    document.addEventListener('pointerdown', press, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      window.removeEventListener('resize', onClose);
    };
  }, [ref, onClose]);
}

// ---------------------------------------------------------------------------
// Quick insert
// ---------------------------------------------------------------------------

function widgetIcon(env: EditorEnv, type: string): ReactNode {
  const definition = env.config.registry.get(type);
  return <NamedIcon name={definition?.icon ?? (definition?.propsMode === 'spread' ? 'component' : 'square')} size={15} />;
}

/**
 * What quick insert offers at a place: recently used widgets, every widget
 * that may go there, then the blocks. `placement: null` is "after the selection".
 */
export function insertItems(env: EditorEnv, placement: Placement | null, recents: string[] = palettePref.get().recents): PickerItem[] {
  const { store, config, actions } = env;
  const fits = (type: string) => (placement ? store.canPlaceAt(type, placement) : store.defaultPlacement(type) !== null);
  const widgets = config.registry.list().filter((widget) => !widget.hidden && fits(widget.type));
  const byType = new Map(widgets.map((widget) => [widget.type, widget] as const));
  const items: PickerItem[] = [];
  for (const type of recents) {
    const widget = byType.get(type);
    if (!widget) continue;
    items.push({
      id: widget.type,
      title: widget.title,
      group: 'Recently used',
      icon: widgetIcon(env, widget.type),
      keywords: widget.keywords,
      description: widget.description,
      run: () => actions.insertWidget(widget.type, placement),
    });
  }
  for (const widget of widgets) {
    items.push({
      id: widget.type,
      title: widget.title,
      group: 'Widgets',
      icon: widgetIcon(env, widget.type),
      keywords: widget.keywords,
      description: widget.description,
      run: () => actions.insertWidget(widget.type, placement),
    });
  }
  for (const block of allBlocks(config, userBlocksPref.get())) {
    const templates = Array.isArray(block.template) ? block.template : [block.template];
    if (!store.canInsertTemplate(templates, placement ?? undefined)) continue;
    items.push({
      id: `block:${block.id}`,
      title: block.title,
      group: 'Blocks',
      icon: <NamedIcon name={block.icon ?? 'layout-template'} size={15} />,
      hint: block.user ? 'My blocks' : block.category,
      keywords: block.keywords,
      description: block.description,
      run: () => actions.insertBlock(block, placement),
    });
  }
  return items;
}

interface QuickInsertProps {
  placement: Placement | null;
  x: number;
  y: number;
  onClose(): void;
}

/** Popover opened by a "+" on the canvas: search, then Enter inserts at that place. */
export function QuickInsert({ placement, x, y, onClose }: QuickInsertProps) {
  const env = useEditor();
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  const registryVersion = useSyncExternalStore(env.config.registry.subscribe, env.config.registry.getVersion, env.config.registry.getVersion);
  const prefs = usePref(palettePref);
  const userBlocks = usePref(userBlocksPref);
  useReturnFocus();
  useDismiss(ref, onClose);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const view = element.ownerDocument.defaultView ?? window;
    setPosition({
      left: Math.max(8, Math.min(x - box.width / 2, view.innerWidth - box.width - 8)),
      top: Math.max(8, Math.min(y, view.innerHeight - box.height - 8)),
    });
  }, [x, y]);

  const items = useMemo(
    () => insertItems(env, placement, prefs.recents),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [env, placement, prefs.recents, registryVersion, userBlocks],
  );

  return (
    <div
      ref={ref}
      className="lme-popover lme-popover--insert"
      role="dialog"
      aria-label="Insert an element here"
      style={{ left: position.left, top: position.top }}
    >
      <Picker
        label="Search widgets and blocks to insert"
        placeholder="Insert… type to search"
        items={items}
        emptyText="Nothing that can go here matches “{query}”."
        onClose={onClose}
        footer={
          <>
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> to move
            </span>
            <span>
              <kbd>Enter</kbd> to insert
            </span>
            <span>
              <kbd>Esc</kbd> to close
            </span>
          </>
        }
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Command palette
// ---------------------------------------------------------------------------

/** Every command that applies right now. Commands that need a selection are left out without one. */
export function commandItems(env: EditorEnv): PickerItem[] {
  const { store, config, shell, actions } = env;
  const state = store.getState();
  const items: PickerItem[] = [];
  const icon = (name: string) => <NamedIcon name={name} size={15} />;
  const add = (item: Omit<PickerItem, 'group'> & { group?: string }) => items.push({ group: 'Commands', ...item });

  const selectedId = state.selection?.kind === 'node' ? state.selection.id : null;
  const location = selectedId ? locate(state.document, selectedId) : null;
  if (selectedId && location) {
    const name = nodeTitle(config, location.node);
    const group = `Selected: ${name}`;
    if (location.parent) {
      add({ id: 'select-parent', title: 'Select parent', group, icon: icon('corner-left-up'), shortcut: 'Esc', run: () => store.selectParent() });
    }
    add({ id: 'duplicate', title: 'Duplicate', group, icon: icon('copy-plus'), shortcut: `${MOD}D`, run: () => actions.duplicateNode(selectedId) });
    if (!location.node.meta?.locked) {
      add({ id: 'delete', title: 'Delete', group, icon: icon('trash-2'), shortcut: 'Del', keywords: ['remove'], run: () => actions.deleteNode(selectedId) });
    }
    if (store.canMoveBy(selectedId, -1)) {
      add({ id: 'move-up', title: 'Move up', group, icon: icon('arrow-up'), shortcut: 'Alt+↑', run: () => store.moveBy(selectedId, -1) });
    }
    if (store.canMoveBy(selectedId, 1)) {
      add({ id: 'move-down', title: 'Move down', group, icon: icon('arrow-down'), shortcut: 'Alt+↓', run: () => store.moveBy(selectedId, 1) });
    }
    if (store.canWrapInContainer(selectedId)) {
      add({ id: 'wrap', title: 'Wrap in container', group, icon: icon('square-dashed'), keywords: ['group', 'box'], run: () => actions.wrapInContainer(selectedId) });
    }
    add({ id: 'save-block', title: 'Save as block', group, icon: icon('bookmark-plus'), keywords: ['template', 'reuse'], run: () => shell.open({ kind: 'save-block', nodeId: selectedId }) });
    add({ id: 'copy', title: 'Copy', group, icon: icon('copy'), shortcut: `${MOD}C`, run: () => void store.copy(selectedId) });
  }

  add({ id: 'insert', title: 'Insert widget or block…', icon: icon('plus'), keywords: ['add', 'new'], run: () => openInsert(env) });
  add({ id: 'browse-blocks', title: 'Browse blocks', icon: icon('layout-template'), keywords: ['library', 'templates'], run: () => shell.open({ kind: 'blocks', placement: null }) });
  add({ id: 'paste', title: 'Paste', icon: icon('clipboard-paste'), shortcut: `${MOD}V`, run: () => void store.paste() });
  if (state.canUndo) add({ id: 'undo', title: 'Undo', icon: icon('undo-2'), shortcut: `${MOD}Z`, run: () => store.undo() });
  if (state.canRedo) add({ id: 'redo', title: 'Redo', icon: icon('redo-2'), run: () => store.redo() });
  add({ id: 'preview', title: state.preview ? 'Leave preview' : 'Toggle preview', icon: icon('eye'), keywords: ['view'], run: () => store.setPreview(!state.preview) });
  if (isDirty(state) || state.problem) {
    add({ id: 'save', title: 'Save draft', icon: icon('save'), shortcut: `${MOD}S`, run: () => void actions.save() });
  }
  add({ id: 'publish', title: 'Publish', icon: icon('send'), keywords: ['live', 'release'], run: () => void actions.publish() });
  add({ id: 'page-settings', title: 'Open page settings', icon: icon('settings-2'), keywords: ['title', 'description', 'css'], run: () => shell.open({ kind: 'settings' }) });
  add({ id: 'revisions', title: 'Earlier versions', icon: icon('history'), keywords: ['revisions', 'restore'], run: () => shell.open({ kind: 'revisions' }) });
  add({ id: 'shortcuts', title: 'Open keyboard shortcuts', icon: icon('keyboard'), shortcut: '?', keywords: ['help', 'keys'], run: () => shell.open({ kind: 'shortcuts' }) });

  config.breakpoints.forEach((breakpoint) => {
    if (breakpoint.id === state.breakpoint) return;
    add({
      id: `breakpoint-${breakpoint.id}`,
      title: `Switch to ${breakpoint.label}`,
      group: 'Screen size',
      icon: icon(breakpoint.previewWidth >= 1000 ? 'monitor' : breakpoint.previewWidth >= 600 ? 'tablet' : 'smartphone'),
      hint: `${breakpoint.previewWidth}px`,
      keywords: ['breakpoint', 'responsive', 'device'],
      run: () => store.setBreakpoint(breakpoint.id),
    });
  });

  add({ id: 'layers', title: 'Show layers', group: 'View', icon: icon('layers'), keywords: ['navigator', 'tree'], run: () => showLeft(env, 'layers') });
  add({ id: 'widgets', title: 'Show widgets', group: 'View', icon: icon('layout-grid'), keywords: ['palette', 'add'], run: () => showLeft(env, 'add') });
  add({ id: 'panels', title: 'Show or hide the side panels', group: 'View', icon: icon('panel-left'), shortcut: `${MOD}\\`, run: () => shell.togglePanels() });
  add({ id: 'zoom-fit', title: 'Zoom to fit', group: 'View', icon: icon('maximize'), run: () => shell.setZoom('fit') });
  add({ id: 'zoom-100', title: 'Zoom to 100%', group: 'View', icon: icon('zoom-in'), run: () => shell.setZoom(100) });
  for (const mode of ['light', 'dark', 'auto'] as ThemeMode[]) {
    add({
      id: `theme-${mode}`,
      title: mode === 'auto' ? 'Theme: follow the system' : `Theme: ${mode}`,
      group: 'View',
      icon: icon(mode === 'light' ? 'sun' : mode === 'dark' ? 'moon' : 'sun-moon'),
      keywords: ['appearance', 'colour', 'color'],
      run: () => themePref.set(mode),
    });
  }
  return items;
}

function showLeft(env: EditorEnv, tab: 'add' | 'blocks' | 'layers'): void {
  env.shell.setPanel('left', true);
  env.shell.setLeftTab(tab);
}

/** Opens quick insert for "after the selection", in the middle of the window. */
export function openInsert(env: EditorEnv): void {
  const view = typeof window === 'undefined' ? { innerWidth: 800, innerHeight: 600 } : window;
  env.shell.open({ kind: 'insert', placement: null, x: view.innerWidth / 2, y: Math.max(80, view.innerHeight * 0.18) });
}

/** `/` or `Ctrl/Cmd+K`: every command of the editor, searchable, plus "insert X" for each widget and block. */
export function CommandPalette({ onClose }: { onClose(): void }) {
  const env = useEditor();
  const ref = useRef<HTMLDivElement>(null);
  const registryVersion = useSyncExternalStore(env.config.registry.subscribe, env.config.registry.getVersion, env.config.registry.getVersion);
  useReturnFocus();
  useDismiss(ref, onClose);

  const items = useMemo(() => {
    const commands = commandItems(env);
    const inserts = insertItems(env, null, []).map((item) => ({
        ...item,
      id: `insert:${item.id}`,
      title: `Insert ${item.title}`,
      group: item.group === 'Blocks' ? 'Insert a block' : 'Insert a widget',
    }));
    return [...commands, ...inserts];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [env, registryVersion]);

  return (
    <div className="lme-scrim" role="presentation">
      <div ref={ref} className="lme-popover lme-popover--command" role="dialog" aria-modal="true" aria-label="Command palette">
        <Picker
          label="Search commands"
          placeholder="Type a command, or the name of a widget or block"
          items={items}
          emptyText="No command matches “{query}”."
          onClose={onClose}
          footer={
            <>
              <span>
                <kbd>↑</kbd> <kbd>↓</kbd> to move
              </span>
              <span>
                <kbd>Enter</kbd> to run
              </span>
              <span>
                <kbd>Esc</kbd> to close
              </span>
            </>
          }
        />
      </div>
    </div>
  );
}
