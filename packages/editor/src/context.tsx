import { createContext, useContext, useSyncExternalStore, type ComponentType } from 'react';
import type { ControlField, Selection, LoomConfig, LoomDataSource } from '@mimicak/pageloom-core';
import type { CanvasHandle, DragController } from './drag';
import type { EditorActions, Shell, ShellState } from './shell';
import type { EditorState, EditorStore } from './store';

/** Props every control component receives, built-in or registered by the host. */
export interface ControlProps<V = unknown> {
  /** The field definition from the widget's `controls`. */
  field: ControlField;
  /** Prop name the control edits. */
  name: string;
  /** Id for the control's main input; the label points at it. */
  id: string;
  value: V | undefined;
  /** `undefined` removes the stored value (back to the default). */
  onChange(value: V | undefined): void;
  /** The other values in the same scope (the widget's props, or the repeater row). */
  values: Record<string, unknown>;
}

export type ControlComponent = ComponentType<ControlProps<any>>;

export interface ContextMenuRequest {
  selection: Selection;
  /** Position in the editor window. */
  x: number;
  y: number;
}

export interface EditorEnv {
  store: EditorStore;
  config: LoomConfig;
  dataSource: LoomDataSource;
  canvas: CanvasHandle;
  drag: DragController;
  /** Control types passed to `<LoomEditor controls>`; they win over the global registry. */
  controls: Record<string, ControlComponent>;
  openContextMenu(request: ContextMenuRequest): void;
  /** The editor chrome: active tab, open dialog or popover, toasts, zoom. */
  shell: Shell;
  /** Store operations with user feedback (toasts, recently used). */
  actions: EditorActions;
}

export const EditorContext = createContext<EditorEnv | null>(null);

/** The editor environment. Throws outside `<LoomEditor>`. */
export function useEditor(): EditorEnv {
  const env = useContext(EditorContext);
  if (!env) throw new Error('This component must be rendered inside <LoomEditor>.');
  return env;
}

/** Like `useEditor`, but returns `null` outside the editor (controls can render standalone). */
export function useEditorOptional(): EditorEnv | null {
  return useContext(EditorContext);
}

/**
 * Subscribes to one slice of the editor state. The component re-renders only
 * when the selected value changes (`Object.is`), so selectors must return a
 * primitive or an object that already lives in the state.
 */
export function useEditorState<T>(selector: (state: EditorState) => T): T {
  const { store } = useEditor();
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState()),
  );
}

/** Subscribes to one slice of the editor chrome state (same rules as `useEditorState`). */
export function useShell<T>(selector: (state: ShellState) => T): T {
  const { shell } = useEditor();
  return useSyncExternalStore(
    shell.subscribe,
    () => selector(shell.getState()),
    () => selector(shell.getState()),
  );
}
