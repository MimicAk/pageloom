import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EDIT_QUERY_PARAM, type LoomConfig, type LoomDataSource } from '@pageloom/core';
import { ClipboardPaste, Copy, CopyPlus, CornerLeftUp, Layers, PencilLine, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { createBridge, installBridge } from './bridge';
import { Canvas } from './canvas/Canvas';
import { EditorContext, useEditor, useEditorState, type ContextMenuRequest, type ControlComponent, type EditorEnv } from './context';
import { builtinControls } from './controls';
import { registerBuiltinControls } from './controls/registry';
import { ExitDialog, PageSettingsDialog, RevisionsDialog } from './dialogs';
import { canvasAttrs } from './dom';
import { createCanvasHandle, createDragController } from './drag';
import { handleShortcut } from './keyboard';
import { Inspector } from './panels/Inspector';
import { Navigator } from './panels/Navigator';
import { Palette } from './panels/Palette';
import { attachAutosave, createEditorStore, isDirty, locate } from './store';
import { MOD, ProblemBanner, TopBar } from './TopBar';
import { Button, cx, Menu, Tabs, type MenuItem } from './ui';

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
  /** Colour scheme of the editor UI. `auto` follows the system. Default `auto`. */
  theme?: 'light' | 'dark' | 'auto';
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
    const location = locate(state.document, selection.id);
    const locked = !!location?.node.meta?.locked;
    return [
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
        id: 'duplicate',
        label: 'Duplicate',
        icon: <CopyPlus size={14} aria-hidden="true" />,
        shortcut: `${MOD}D`,
        separatorBefore: true,
        onSelect: () => store.duplicateNode(selection.id),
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
        id: 'delete',
        label: 'Delete',
        icon: <Trash2 size={14} aria-hidden="true" />,
        shortcut: 'Del',
        danger: true,
        disabled: locked,
        separatorBefore: true,
        onSelect: () => store.removeNode(selection.id),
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

type LeftTab = 'add' | 'layers';

function EditorShell({ src, title, onExit }: { src: string; title?: string; onExit?: () => void }) {
  const status = useEditorState((state) => state.status);
  const preview = useEditorState((state) => state.preview);
  const problem = useEditorState((state) => state.problem);
  const documentTitle = useEditorState((state) => state.document.title);
  const pageKey = useEditorState((state) => state.pageKey);
  const [leftTab, setLeftTab] = useState<LeftTab>('add');
  const [dialog, setDialog] = useState<'settings' | 'revisions' | 'exit' | null>(null);
  const [everReady, setEverReady] = useState(false);
  const env = useEditor();
  const { store } = env;

  useEffect(() => {
    if (status === 'ready') setEverReady(true);
  }, [status]);

  const requestExit = onExit
    ? () => {
        if (isDirty(store.getState()) && store.getState().status === 'ready') setDialog('exit');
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
            onPageSettings={() => setDialog('settings')}
            onRevisions={() => setDialog('revisions')}
          />
          <ProblemBanner />
        </>
      )}
      <div className="lme-body">
        {preview ? null : (
          <aside className="lme-panel lme-left" aria-label="Add and arrange">
            <Tabs<LeftTab>
              tabs={[
                { id: 'add', label: 'Add' },
                { id: 'layers', label: 'Layers' },
              ]}
              value={leftTab}
              onChange={setLeftTab}
              label="Left panel"
              idBase="lme-left"
            />
            <div className="lme-left__body" role="tabpanel" id={`lme-left-panel-${leftTab}`} aria-labelledby={`lme-left-tab-${leftTab}`}>
              {leftTab === 'add' ? <Palette /> : <Navigator />}
            </div>
            <p className="lme-left__hint">
              {leftTab === 'add' ? (
                <>
                  <Plus size={12} aria-hidden="true" /> Drag onto the page, or click to add after the selection.
                </>
              ) : (
                <>
                  <Layers size={12} aria-hidden="true" /> Drag rows to reorder. Double-click to rename.
                </>
              )}
            </p>
          </aside>
        )}
        <main className="lme-main" aria-label="Page">
          <Canvas src={src} />
        </main>
        {preview ? null : <Inspector />}
      </div>
      {dialog === 'settings' ? <PageSettingsDialog onClose={() => setDialog(null)} /> : null}
      {dialog === 'revisions' ? <RevisionsDialog onClose={() => setDialog(null)} /> : null}
      {dialog === 'exit' && onExit ? <ExitDialog onClose={() => setDialog(null)} onExit={onExit} /> : null}
    </>
  );
}

/**
 * The full-screen visual editor. Mount it on its own route; it covers the
 * viewport. The page being edited runs in an iframe at `previewUrl`, so it is
 * rendered by the host's real components and styles.
 */
export function LoomEditor(props: LoomEditorProps) {
  const { config, dataSource, pageKey, previewUrl, onExit, title, controls, autosaveDelay = 3000, theme = 'auto', className } = props;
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
  const openContextMenu = useCallback((request: ContextMenuRequest) => setMenu(request), []);
  const stableControls = useMemo(() => controls ?? {}, [controls]);

  const env = useMemo<EditorEnv>(
    () => ({ store, config, dataSource, canvas, drag, controls: stableControls, openContextMenu }),
    [store, config, dataSource, canvas, drag, stableControls, openContextMenu],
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
      handleShortcut(event, store);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('keydown', onKeyDown);
      drag.cancel();
    };
  }, [store, drag]);

  const src = useMemo(() => buildCanvasUrl(previewUrl, pageKey), [previewUrl, pageKey]);
  const closeMenu = useCallback(() => setMenu(null), []);

  return (
    <EditorContext.Provider value={env}>
      <div ref={root} className={cx('lme-root', className)} data-theme={theme}>
        <PreviewFlag />
        <EditorShell src={src} title={title} onExit={onExit} />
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
