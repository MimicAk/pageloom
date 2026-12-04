import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EDIT_QUERY_PARAM, type LoomConfig, type LoomDataSource } from '@mimicak/pageloom-core';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  ClipboardPaste,
  Copy,
  CopyPlus,
  CornerLeftUp,
  Eye,
  EyeOff,
  Layers,
  LayoutTemplate,
  Lock,
  LockOpen,
  PencilLine,
  Plus,
  RotateCcw,
  SquareDashed,
  Trash2,
} from 'lucide-react';
import { createBridge, installBridge } from './bridge';
import { Canvas } from './canvas/Canvas';
import {
  EditorContext,
  useEditor,
  useEditorState,
  useShell,
  type ContextMenuRequest,
  type ControlComponent,
  type EditorEnv,
} from './context';
import { builtinControls } from './controls';
import { registerBuiltinControls } from './controls/registry';
import { ExitDialog, PageSettingsDialog, RevisionsDialog, ShortcutsDialog } from './dialogs';
import { canvasAttrs } from './dom';
import { createCanvasHandle, createDragController } from './drag';
import { handleShortcut } from './keyboard';
import { BlockBrowser, BlocksPanel, SaveBlockDialog } from './panels/Blocks';
import { Inspector } from './panels/Inspector';
import { Navigator } from './panels/Navigator';
import { Palette } from './panels/Palette';
import { CommandPalette, QuickInsert } from './picker';
import { PANEL_LIMITS, panelsPref, resetPanelWidth, setPanelWidth, themePref, usePref, type ThemeMode } from './prefs';
import { createActions, createShell, panelOpen, type LeftTab } from './shell';
import { attachAutosave, createEditorStore, isDirty, locate, placementAt } from './store';
import { Toasts } from './Toasts';
import { MOD, ProblemBanner, TopBar } from './TopBar';
import { Button, cx, Menu, ResizeHandle, Tabs, type MenuItem } from './ui';

// Explicit, so that a bundler never drops the registration as an unused import.
registerBuiltinControls(builtinControls);

export interface LoomEditorProps {
  /** The same config object the page runtime uses (`defineLoom(...)`). */
  config: LoomConfig;
  dataSource: LoomDataSource;
  pageKey: string;
  /** Host route that renders the page: a URL, or a function from page key to URL. Must be same-origin. */
  previewUrl: string | ((pageKey: string) => string);
  /** Shows a "leave" button in the top bar. Called after the user confirmed leaving with unsaved changes. */
  onExit?: () => void;
  /** Title in the top bar. Defaults to the document's title, then the page key. */
  title?: string;
  /** Extra control types for this editor only, by `ControlField.type`. See also `registerControl`. */
  controls?: Record<string, ControlComponent>;
  /** Milliseconds without changes before the draft is saved automatically. `0` turns autosave off. Default 3000. */
  autosaveDelay?: number;
  /**
   * Colour scheme of the editor UI. `auto` follows the system. Default `auto`.
   * This is the starting value: once the user picks a theme with the switch in
   * the top bar, their choice (remembered in this browser) wins.
   */
  theme?: 'light' | 'dark' | 'auto';
  /** Called when the user picks a theme with the switch in the top bar. */
  onThemeChange?: (theme: 'light' | 'dark' | 'auto') => void;
  className?: string;
}

/** The address loaded in the canvas iframe: the host's page with the edit flag added. */
export function buildCanvasUrl(previewUrl: LoomEditorProps['previewUrl'], pageKey: string, base?: string): string {
  const raw = typeof previewUrl === 'function' ? previewUrl(pageKey) : previewUrl;
  const origin = base ?? (typeof window !== 'undefined' ? window.location.href : 'http://localhost/');
  const url = new URL(raw, origin);
  url.searchParams.set(EDIT_QUERY_PARAM, '1');
  return url.toString();
}

function contextMenuItems(env: EditorEnv, request: ContextMenuRequest): MenuItem[] {
  const { store } = env;
  const state = store.getState();
  const selection = request.selection;
  const canPaste = !!state.clipboard || hasStoredClipboard();
  const paste: MenuItem = {
    id: 'paste',
    label: 'Paste',
    icon: <ClipboardPaste size={14} aria-hidden="true" />,
    shortcut: `${MOD}V`,
    disabled: !canPaste,
    onSelect: () => store.paste(),
  };
  if (selection?.kind === 'node') {
    const { actions, shell, config } = env;
    const id = selection.id;
    const location = locate(state.document, id);
    const locked = !!location?.node.meta?.locked;
    const hidden = config.breakpoints.every((b) => location?.node.meta?.hiddenOn?.includes(b.id));
    return [
      {
        id: 'insert-after',
        label: 'Insert after…',
        icon: <Plus size={14} aria-hidden="true" />,
        disabled: !location,
        onSelect: () => {
          if (!location) return;
          shell.open({ kind: 'insert', placement: placementAt(location, location.index + 1), x: request.x, y: request.y });
        },
      },
      {
        id: 'parent',
        label: 'Select parent',
        icon: <CornerLeftUp size={14} aria-hidden="true" />,
        shortcut: 'Esc',
        disabled: !location?.parent,
        onSelect: () => {
          store.select(selection);
          store.selectParent();
        },
      },
      {
        id: 'move-up',
        label: 'Move up',
        icon: <ArrowUp size={14} aria-hidden="true" />,
        shortcut: 'Alt+↑',
        separatorBefore: true,
        disabled: !store.canMoveBy(id, -1),
        onSelect: () => void store.moveBy(id, -1),
      },
      {
        id: 'move-down',
        label: 'Move down',
        icon: <ArrowDown size={14} aria-hidden="true" />,
        shortcut: 'Alt+↓',
        disabled: !store.canMoveBy(id, 1),
        onSelect: () => void store.moveBy(id, 1),
      },
      {
        id: 'wrap',
        label: 'Wrap in container',
        icon: <SquareDashed size={14} aria-hidden="true" />,
        disabled: !store.canWrapInContainer(id),
        onSelect: () => actions.wrapInContainer(id),
      },
      {
        id: 'duplicate',
        label: 'Duplicate',
        icon: <CopyPlus size={14} aria-hidden="true" />,
        shortcut: `${MOD}D`,
        separatorBefore: true,
        onSelect: () => actions.duplicateNode(id),
      },
      {
        id: 'copy',
        label: 'Copy',
        icon: <Copy size={14} aria-hidden="true" />,
        shortcut: `${MOD}C`,
        onSelect: () => store.copy(selection.id),
      },
      paste,
      {
        id: 'save-block',
        label: 'Save as block…',
        icon: <BookmarkPlus size={14} aria-hidden="true" />,
        separatorBefore: true,
        onSelect: () => shell.open({ kind: 'save-block', nodeId: id }),
      },
      {
        id: 'hide',
        label: hidden ? 'Show' : 'Hide',
        icon: hidden ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />,
        onSelect: () => store.toggleHidden(id),
      },
      {
        id: 'lock',
        label: locked ? 'Unlock' : 'Lock',
        icon: locked ? <LockOpen size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />,
        onSelect: () => store.toggleLocked(id),
      },
      {
        id: 'delete',
        label: 'Delete',
        icon: <Trash2 size={14} aria-hidden="true" />,
        shortcut: 'Del',
        danger: true,
        disabled: locked,
        separatorBefore: true,
        onSelect: () => actions.deleteNode(id),
      },
    ];
  }
  if (selection?.kind === 'editable') {
    return [
      {
        id: 'reset',
        label: 'Reset to source',
        icon: <RotateCcw size={14} aria-hidden="true" />,
        disabled: !state.document.overrides[selection.id],
        onSelect: () => store.resetOverride(selection.id),
      },
      { ...paste, separatorBefore: true },
    ];
  }
  return [paste];
}

function hasStoredClipboard(): boolean {
  try {
    return !!globalThis.localStorage?.getItem('lme-clipboard');
  } catch {
    return false;
  }
}

const NARROW_QUERY = '(max-width: 1023px)';

/** Below 1024px there is no room for docked panels: they open over the canvas instead. */
function useNarrowWindow(onChange: (narrow: boolean) => void): void {
  useLayoutEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(NARROW_QUERY);
    const update = () => onChange(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, [onChange]);
}

const LEFT_TABS: Array<{ id: LeftTab; label: string }> = [
  { id: 'add', label: 'Add' },
  { id: 'blocks', label: 'Blocks' },
  { id: 'layers', label: 'Layers' },
];

interface ShellProps {
  src: string;
  title?: string;
  onExit?: () => void;
  theme: ThemeMode;
  onTheme(mode: ThemeMode): void;
}

function EditorShell({ src, title, onExit, theme, onTheme }: ShellProps) {
  const status = useEditorState((state) => state.status);
  const preview = useEditorState((state) => state.preview);
  const problem = useEditorState((state) => state.problem);
  const documentTitle = useEditorState((state) => state.document.title);
  const pageKey = useEditorState((state) => state.pageKey);
  const leftTab = useShell((state) => state.leftTab);
  const overlay = useShell((state) => state.overlay);
  const narrow = useShell((state) => state.narrow);
  const overlayPanels = useShell((state) => state.overlayPanels);
  const panels = usePref(panelsPref);
  const [everReady, setEverReady] = useState(false);
  const env = useEditor();
  const { store, shell } = env;
  const setNarrow = useCallback((value: boolean) => shell.setNarrow(value), [shell]);
  useNarrowWindow(setNarrow);

  useEffect(() => {
    if (status === 'ready') setEverReady(true);
  }, [status]);

  // Nothing floats over the preview.
  useEffect(() => {
    if (preview) shell.close();
  }, [preview, shell]);

  const requestExit = onExit
    ? () => {
        if (isDirty(store.getState()) && store.getState().status === 'ready') shell.open({ kind: 'exit' });
        else onExit();
      }
    : undefined;

  if (status === 'error' && !everReady) {
    return (
      <div className="lme-fullmessage" role="alert">
        <h1>The page could not be opened</h1>
        <p>{problem?.message}</p>
        <div className="lme-fullmessage__actions">
          <Button variant="primary" onClick={() => void store.load()}>
            Try again
          </Button>
          {onExit ? <Button onClick={onExit}>Leave the editor</Button> : null}
        </div>
      </div>
    );
  }

  if (!everReady && status !== 'ready') {
    return (
      <div className="lme-fullmessage" role="status">
        <span className="lme-spinner" aria-hidden="true" />
        <p>Opening the page…</p>
      </div>
    );
  }

  const open = {
    left: panelOpen({ narrow, overlayPanels }, 'left', panels),
    right: panelOpen({ narrow, overlayPanels }, 'right', panels),
  };
  const close = () => shell.close();

  return (
    <>
      {preview ? (
        <div className="lme-previewbar">
          <span>Preview</span>
          <Button variant="primary" onClick={() => store.setPreview(false)}>
            <PencilLine size={14} aria-hidden="true" />
            Back to editing
          </Button>
        </div>
      ) : (
        <>
          <TopBar
            title={title ?? documentTitle ?? pageKey}
            onExit={requestExit}
            onPageSettings={() => shell.open({ kind: 'settings' })}
            onRevisions={() => shell.open({ kind: 'revisions' })}
            theme={theme}
            onTheme={onTheme}
            panels={open}
            onTogglePanel={(side) => shell.setPanel(side)}
            onShortcuts={() => shell.open({ kind: 'shortcuts' })}
          />
          <ProblemBanner />
        </>
      )}
      <div
        className="lme-body"
        data-narrow={narrow ? '' : undefined}
        style={{ ['--lme-left-width' as string]: `${panels.left}px`, ['--lme-right-width' as string]: `${panels.right}px` }}
      >
        {preview || !open.left ? null : (
          <div className="lme-side lme-side--left">
            <aside className="lme-panel lme-left" aria-label="Add and arrange">
              <Tabs<LeftTab> tabs={LEFT_TABS} value={leftTab} onChange={(tab) => shell.setLeftTab(tab)} label="Left panel" idBase="lme-left" />
              <div className="lme-left__body" role="tabpanel" id={`lme-left-panel-${leftTab}`} aria-labelledby={`lme-left-tab-${leftTab}`}>
                {leftTab === 'add' ? <Palette /> : leftTab === 'blocks' ? <BlocksPanel /> : <Navigator />}
              </div>
              <p className="lme-left__hint">
                {leftTab === 'add' ? (
                  <>
                    <Plus size={12} aria-hidden="true" /> Drag onto the page, or click to add after the selection.
                  </>
                ) : leftTab === 'blocks' ? (
                  <>
                    <LayoutTemplate size={12} aria-hidden="true" /> Ready-made sections. Click or drag to add one.
                  </>
                ) : (
                  <>
                    <Layers size={12} aria-hidden="true" /> Drag rows to reorder. Double-click to rename.
                  </>
                )}
              </p>
            </aside>
            {narrow ? null : (
              <ResizeHandle
                side="left"
                label="Width of the left panel"
                width={panels.left}
                min={PANEL_LIMITS.left.min}
                max={PANEL_LIMITS.left.max}
                onResize={(width) => setPanelWidth('left', width)}
                onReset={() => resetPanelWidth('left')}
              />
            )}
          </div>
        )}
        <main className="lme-main" aria-label="Page">
          <Canvas src={src} />
        </main>
        {preview || !open.right ? null : (
          <div className="lme-side lme-side--right">
            {narrow ? null : (
              <ResizeHandle
                side="right"
                label="Width of the settings panel"
                width={panels.right}
                min={PANEL_LIMITS.right.min}
                max={PANEL_LIMITS.right.max}
                onResize={(width) => setPanelWidth('right', width)}
                onReset={() => resetPanelWidth('right')}
              />
            )}
            <Inspector />
          </div>
        )}
      </div>
      <Toasts />
      {overlay?.kind === 'command' ? <CommandPalette onClose={close} /> : null}
      {overlay?.kind === 'insert' ? (
        <QuickInsert
          // A new place is a new popover: the search starts empty.
          key={`${overlay.x}:${overlay.y}:${JSON.stringify(overlay.placement)}`}
          placement={overlay.placement}
          x={overlay.x}
          y={overlay.y}
          onClose={close}
        />
      ) : null}
      {overlay?.kind === 'blocks' ? <BlockBrowser placement={overlay.placement} onClose={close} /> : null}
      {overlay?.kind === 'save-block' ? <SaveBlockDialog nodeId={overlay.nodeId} onClose={close} /> : null}
      {overlay?.kind === 'shortcuts' ? <ShortcutsDialog onClose={close} /> : null}
      {overlay?.kind === 'settings' ? <PageSettingsDialog onClose={close} /> : null}
      {overlay?.kind === 'revisions' ? <RevisionsDialog onClose={close} /> : null}
      {overlay?.kind === 'exit' && onExit ? <ExitDialog onClose={close} onExit={onExit} /> : null}
    </>
  );
}

/**
 * The full-screen visual editor. Mount it on its own route; it covers the
 * viewport. The page being edited runs in an iframe at `previewUrl`, so it is
 * rendered by the host's real components and styles.
 */
export function LoomEditor(props: LoomEditorProps) {
  const { config, dataSource, pageKey, previewUrl, onExit, title, controls, autosaveDelay = 3000, theme = 'auto', onThemeChange, className } = props;
  const root = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<ContextMenuRequest | null>(null);

  const store = useMemo(
    () => createEditorStore({ config, dataSource, pageKey, title }),
    // The title only seeds a new document; changing it must not reset the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config, dataSource, pageKey],
  );
  const canvas = useMemo(() => createCanvasHandle(canvasAttrs(config)), [config]);
  const drag = useMemo(() => createDragController(store, canvas), [store, canvas]);
  const bridge = useMemo(() => createBridge(store), [store]);
  const shell = useMemo(() => createShell(), [store]);
  const actions = useMemo(() => createActions(store, shell), [store, shell]);
  const openContextMenu = useCallback((request: ContextMenuRequest) => setMenu(request), []);
  const stableControls = useMemo(() => controls ?? {}, [controls]);
  // The theme the user picked in this browser wins over the prop.
  const pickedTheme = usePref(themePref);
  const activeTheme: ThemeMode = pickedTheme ?? theme;
  const setTheme = useCallback(
    (mode: ThemeMode) => {
      themePref.set(mode);
      onThemeChange?.(mode);
    },
    [onThemeChange],
  );

  const env = useMemo<EditorEnv>(
    () => ({ store, config, dataSource, canvas, drag, controls: stableControls, openContextMenu, shell, actions }),
    [store, config, dataSource, canvas, drag, stableControls, openContextMenu, shell, actions],
  );

  // Before the iframe starts loading: the page looks for the bridge as soon as it runs.
  useLayoutEffect(() => installBridge(bridge), [bridge]);

  useEffect(() => {
    void store.load();
  }, [store]);

  useEffect(() => attachAutosave(store, autosaveDelay), [store, autosaveDelay]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      const state = store.getState();
      if (state.status !== 'ready' || !isDirty(state)) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // Only keys pressed in the editor itself (or with nothing focused), not in other host UI.
      const target = event.target as Node | null;
      if (target && target !== document.body && !root.current?.contains(target)) return;
      handleShortcut(event, store, { shell, actions });
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('keydown', onKeyDown);
      drag.cancel();
    };
  }, [store, drag, shell, actions]);

  const src = useMemo(() => buildCanvasUrl(previewUrl, pageKey), [previewUrl, pageKey]);
  const closeMenu = useCallback(() => setMenu(null), []);

  return (
    <EditorContext.Provider value={env}>
      <div ref={root} className={cx('lme-root', className)} data-theme={activeTheme}>
        <PreviewFlag />
        <EditorShell src={src} title={title} onExit={onExit} theme={activeTheme} onTheme={setTheme} />
        {menu ? (
          <Menu items={contextMenuItems(env, menu)} x={menu.x} y={menu.y} label="Element actions" onClose={closeMenu} />
        ) : null}
      </div>
    </EditorContext.Provider>
  );
}

/** Mirrors preview mode onto the root element so the stylesheet can react to it. */
function PreviewFlag() {
  const preview = useEditorState((state) => state.preview);
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    ref.current?.closest('.lme-root')?.toggleAttribute('data-preview', preview);
  }, [preview]);
  return <span ref={ref} hidden />;
}
