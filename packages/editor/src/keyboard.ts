import type { EditorActions, Shell } from './shell';
import type { EditorStore } from './store';

/** The parts of the editor chrome the shortcuts reach. Without them only the document shortcuts work. */
export interface ShortcutEnv {
  shell: Shell;
  actions: EditorActions;
}

/** Whether the event target is something the user types into (in either window's realm). */
export function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || element.nodeType !== 1) return false;
  const tag = element.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (element as HTMLInputElement).type;
    return !['checkbox', 'radio', 'button', 'range', 'color', 'file', 'submit', 'reset'].includes(type);
  }
  if (element.isContentEditable) return true;
  const editable = element.closest?.('[contenteditable]');
  return !!editable && editable.getAttribute('contenteditable') !== 'false';
}

/**
 * Editor shortcuts. Attached to both the editor document and the canvas
 * document. Returns true when the event was handled.
 */
export function handleShortcut(event: KeyboardEvent, store: EditorStore, env?: ShortcutEnv): boolean {
  if (event.defaultPrevented || event.isComposing) return false;
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const done = () => {
    event.preventDefault();
    return true;
  };

  if (mod && !event.altKey && key === 's') {
    void (env ? env.actions.save() : store.save());
    return done();
  }

  const target = event.target as Element | null;
  // Dialogs, menus and popovers handle their own keys.
  const inSurface = !!target?.closest?.('dialog,[role="menu"],[role="dialog"]');

  // The command palette opens from anywhere, a text field included.
  if (env && mod && !event.altKey && !event.shiftKey && key === 'k' && !inSurface && !store.getState().preview) {
    env.shell.open({ kind: 'command' });
    return done();
  }
  if (env && mod && !event.altKey && (key === '\\' || event.code === 'Backslash') && !inSurface) {
    env.shell.togglePanels();
    return done();
  }

  if (isTypingTarget(target)) return false;
  if (inSurface) return false;

  const state = store.getState();
  if (state.preview) {
    if (key === 'Escape') {
      store.setPreview(false);
      return done();
    }
    return false;
  }

  const selectedNode = state.selection?.kind === 'node' ? state.selection.id : null;

  if (mod && !event.altKey) {
    if (key === 'z') {
      if (event.shiftKey) store.redo();
      else store.undo();
      return done();
    }
    if (key === 'y') {
      store.redo();
      return done();
    }
    if (key === 'd') {
      if (selectedNode) {
        if (env) env.actions.duplicateNode(selectedNode);
        else store.duplicateNode(selectedNode);
      }
      return done();
    }
    if (key === 'c') {
      const text = target?.ownerDocument?.getSelection?.()?.toString();
      if (text) return false;
      return selectedNode && store.copy(selectedNode) ? done() : false;
    }
    if (key === 'v') {
      return store.paste() ? done() : false;
    }
    return false;
  }

  if (event.altKey) {
    // Alt+arrows move the selected element among its siblings (the navigator rows handle their own).
    if (selectedNode && (key === 'ArrowUp' || key === 'ArrowDown')) {
      store.moveBy(selectedNode, key === 'ArrowUp' ? -1 : 1);
      return done();
    }
    return false;
  }

  if (env && (key === '/' || key === '?')) {
    env.shell.open({ kind: key === '/' ? 'command' : 'shortcuts' });
    return done();
  }

  if (key === 'Delete' || key === 'Backspace') {
    if (!selectedNode) return false;
    if (env) env.actions.deleteNode(selectedNode);
    else store.removeNode(selectedNode);
    return done();
  }
  if (key === 'Escape') {
    if (!state.selection) return false;
    store.selectParent();
    return done();
  }
  return false;
}
