import type { EditorStore } from './store';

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
export function handleShortcut(event: KeyboardEvent, store: EditorStore): boolean {
  if (event.defaultPrevented || event.isComposing) return false;
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const done = () => {
    event.preventDefault();
    return true;
  };

  if (mod && !event.altKey && key === 's') {
    void store.save();
    return done();
  }

  const target = event.target as Element | null;
  if (isTypingTarget(target)) return false;
  // Dialogs and menus handle their own keys.
  if (target?.closest?.('dialog,[role="menu"]')) return false;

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
      if (selectedNode) store.duplicateNode(selectedNode);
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

  if (event.altKey) return false;

  if (key === 'Delete' || key === 'Backspace') {
    if (!selectedNode) return false;
    store.removeNode(selectedNode);
    return done();
  }
  if (key === 'Escape') {
    if (!state.selection) return false;
    store.selectParent();
    return done();
  }
  return false;
}
