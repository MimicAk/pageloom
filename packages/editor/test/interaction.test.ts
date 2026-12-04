// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { beginInlineEdit, EDITING_ATTR } from '../src/inline';
import { handleShortcut, isTypingTarget } from '../src/keyboard';
import { locate } from '../src/store';
import { childIds, loadedStore, rootIds, type Loaded } from './helpers';

function press(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('keyboard shortcuts', () => {
  let loaded: Loaded;

  beforeEach(async () => {
    loaded = await loadedStore();
    document.body.innerHTML = '<div id="page" tabindex="0"></div><input id="field" /><textarea id="area"></textarea><div id="rich" contenteditable="true"><b id="inner">x</b></div><input id="check" type="checkbox" />';
    const { store } = loaded;
    document.body.onkeydown = (event) => {
      handleShortcut(event, store);
    };
  });

  const page = () => document.getElementById('page')!;

  it('deletes the selected node with Delete and Backspace', () => {
    const { store, ids } = loaded;
    store.select({ kind: 'node', id: ids.text });
    expect(press(page(), { key: 'Delete' }).defaultPrevented).toBe(true);
    expect(rootIds(store)).toEqual([ids.section]);
    store.select({ kind: 'node', id: ids.h1 });
    press(page(), { key: 'Backspace' });
    expect(childIds(store, ids.section)).toEqual([ids.h2, ids.h3]);
  });

  it('does nothing for Delete without a selection', () => {
    const before = loaded.store.getState().document;
    expect(press(page(), { key: 'Delete' }).defaultPrevented).toBe(false);
    expect(loaded.store.getState().document).toBe(before);
  });

  it('undoes and redoes with Ctrl or Cmd', () => {
    const { store, ids } = loaded;
    store.removeNode(ids.text);
    press(page(), { key: 'z', ctrlKey: true });
    expect(rootIds(store)).toEqual([ids.section, ids.text]);
    press(page(), { key: 'Z', metaKey: true, shiftKey: true });
    expect(rootIds(store)).toEqual([ids.section]);
    press(page(), { key: 'z', metaKey: true });
    press(page(), { key: 'y', ctrlKey: true });
    expect(rootIds(store)).toEqual([ids.section]);
  });

  it('duplicates, copies and pastes', () => {
    const { store, ids } = loaded;
    store.select({ kind: 'node', id: ids.h1 });
    expect(press(page(), { key: 'd', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(childIds(store, ids.section)).toHaveLength(4);
    store.select({ kind: 'node', id: ids.text });
    press(page(), { key: 'c', metaKey: true });
    press(page(), { key: 'v', metaKey: true });
    expect(rootIds(store)).toHaveLength(3);
    expect(store.getState().selection?.id).toBe(rootIds(store)[2]);
  });

  it('selects the parent with Escape', () => {
    const { store, ids } = loaded;
    store.select({ kind: 'node', id: ids.h1 });
    press(page(), { key: 'Escape' });
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.section });
    press(page(), { key: 'Escape' });
    expect(store.getState().selection).toBeNull();
    expect(press(page(), { key: 'Escape' }).defaultPrevented).toBe(false);
  });

  it('saves with Ctrl+S, also from inside a field', () => {
    const save = vi.spyOn(loaded.store, 'save').mockResolvedValue(true);
    expect(press(page(), { key: 's', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(press(document.getElementById('field')!, { key: 's', metaKey: true }).defaultPrevented).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('never fires editing shortcuts while typing in a field', () => {
    const { store, ids } = loaded;
    store.select({ kind: 'node', id: ids.text });
    const before = store.getState().document;
    for (const id of ['field', 'area', 'rich', 'inner']) {
      const target = document.getElementById(id)!;
      expect(press(target, { key: 'Delete' }).defaultPrevented).toBe(false);
      expect(press(target, { key: 'Backspace' }).defaultPrevented).toBe(false);
      expect(press(target, { key: 'z', ctrlKey: true }).defaultPrevented).toBe(false);
      expect(press(target, { key: 'd', ctrlKey: true }).defaultPrevented).toBe(false);
      expect(press(target, { key: 'v', ctrlKey: true }).defaultPrevented).toBe(false);
      expect(press(target, { key: 'Escape' }).defaultPrevented).toBe(false);
    }
    expect(store.getState().document).toBe(before);
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.text });
  });

  it('knows what counts as typing', () => {
    expect(isTypingTarget(document.getElementById('field'))).toBe(true);
    expect(isTypingTarget(document.getElementById('area'))).toBe(true);
    expect(isTypingTarget(document.getElementById('inner'))).toBe(true);
    expect(isTypingTarget(document.getElementById('check'))).toBe(false);
    expect(isTypingTarget(page())).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });

  it('leaves a text selection to the browser’s own copy', () => {
    const { store, ids } = loaded;
    store.select({ kind: 'node', id: ids.text });
    const spy = vi.spyOn(document, 'getSelection').mockReturnValue({ toString: () => 'some text' } as Selection);
    expect(press(page(), { key: 'c', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(store.getState().clipboard).toBeNull();
    spy.mockRestore();
  });

  it('in preview, Escape leaves preview and nothing else is active', () => {
    const { store, ids } = loaded;
    store.select({ kind: 'node', id: ids.text });
    store.setPreview(true);
    press(page(), { key: 'Delete' });
    expect(rootIds(store)).toContain(ids.text);
    press(page(), { key: 'Escape' });
    expect(store.getState().preview).toBe(false);
  });

  it('works for events that come from another document (the canvas iframe)', () => {
    const { store, ids } = loaded;
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const inner = frame.contentDocument!;
    inner.body.innerHTML = '<p id="in-canvas" tabindex="0">text</p><input id="canvas-field" />';
    inner.addEventListener('keydown', (event) => {
      handleShortcut(event, store);
    });
    store.select({ kind: 'node', id: ids.text });
    const view = frame.contentWindow as unknown as typeof globalThis;
    const fromField = new view.KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true });
    inner.getElementById('canvas-field')!.dispatchEvent(fromField);
    expect(rootIds(store)).toContain(ids.text);
    const fromPage = new view.KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true });
    inner.getElementById('in-canvas')!.dispatchEvent(fromPage);
    expect(fromPage.defaultPrevented).toBe(true);
    expect(rootIds(store)).not.toContain(ids.text);
  });
});

describe('inline text editing', () => {
  const make = (html = 'Hello') => {
    document.body.innerHTML = `<h2><span id="t">${html}</span></h2>`;
    return document.getElementById('t')!;
  };

  it('makes the element editable and commits on Enter', () => {
    const element = make();
    const original = element.firstChild;
    const onCommit = vi.fn();
    const onEnd = vi.fn();
    beginInlineEdit(element, { mode: 'text', onCommit, onEnd });
    expect(element.hasAttribute('contenteditable')).toBe(true);
    expect(element.hasAttribute(EDITING_ATTR)).toBe(true);
    element.textContent = 'Hello\n  world\n';
    const enter = press(element, { key: 'Enter' });
    expect(enter.defaultPrevented).toBe(true);
    expect(onCommit).toHaveBeenCalledWith('Hello world');
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(element.hasAttribute('contenteditable')).toBe(false);
    expect(element.hasAttribute(EDITING_ATTR)).toBe(false);
    // The renderer's own text node is back, with its old value, for the renderer to update.
    expect(element.firstChild).toBe(original);
    expect(element.textContent).toBe('Hello');
  });

  it('commits on blur and cancels on Escape', () => {
    let element = make();
    const onCommit = vi.fn();
    beginInlineEdit(element, { mode: 'text', onCommit });
    element.textContent = 'Blurred';
    element.dispatchEvent(new FocusEvent('blur'));
    expect(onCommit).toHaveBeenCalledWith('Blurred');

    element = make();
    onCommit.mockClear();
    beginInlineEdit(element, { mode: 'text', onCommit });
    element.firstChild!.nodeValue = 'Typed over';
    press(element, { key: 'Escape' });
    expect(onCommit).not.toHaveBeenCalled();
    expect(element.textContent).toBe('Hello');
  });

  it('does not commit an unchanged value', () => {
    const element = make();
    const onCommit = vi.fn();
    beginInlineEdit(element, { mode: 'text', onCommit });
    press(element, { key: 'Enter' });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('keeps Enter for line breaks in multi-line text and commits rich text as sanitised HTML', () => {
    let element = make('Line');
    const onCommit = vi.fn();
    beginInlineEdit(element, { mode: 'textarea', onCommit });
    expect(press(element, { key: 'Enter' }).defaultPrevented).toBe(false);
    expect(onCommit).not.toHaveBeenCalled();
    press(element, { key: 'Enter', ctrlKey: true });

    element = make('<p>Old</p>');
    beginInlineEdit(element, { mode: 'richtext', onCommit });
    expect(element.getAttribute('contenteditable')).toBe('true');
    element.innerHTML = '<p>New <em>text</em><script>x()</script></p>';
    element.dispatchEvent(new FocusEvent('blur'));
    const html = onCommit.mock.calls[onCommit.mock.calls.length - 1]?.[0] as string;
    expect(html).toContain('<em>text</em>');
    expect(html).not.toContain('script');
    expect(element.innerHTML).toBe('<p>Old</p>');
  });

  it('keeps its keys away from the editor shortcuts', async () => {
    const { store, ids } = await loadedStore();
    const element = make();
    document.body.onkeydown = (event) => {
      handleShortcut(event, store);
    };
    store.select({ kind: 'node', id: ids.text });
    beginInlineEdit(element, { mode: 'text', onCommit: () => {} });
    press(element, { key: 'Backspace' });
    press(element, { key: 'z', ctrlKey: true });
    expect(locate(store.getState().document, ids.text)).not.toBeNull();
    document.body.onkeydown = null;
  });
});
