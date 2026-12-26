import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryDataSource, LoomError, type LoomDataSource } from '@mimicak/pageloom-core';
import { attachAutosave, createEditorStore, isDirty, locate } from '../src/store';
import { childIds, loadedStore, rootIds, seedDocument, testConfig } from './helpers';

afterEach(() => {
  vi.useRealTimers();
});

describe('loading', () => {
  it('loads the stored document and starts clean', async () => {
    const { store, ids } = await loadedStore();
    const state = store.getState();
    expect(state.status).toBe('ready');
    expect(rootIds(store)).toEqual([ids.section, ids.text]);
    expect(isDirty(state)).toBe(false);
    expect(state.canUndo).toBe(false);
    expect(state.version).toBe(1);
    expect(state.unpublished).toBe(false);
  });

  it('starts an empty document when the page does not exist yet', async () => {
    const store = createEditorStore({
      config: testConfig(),
      dataSource: createMemoryDataSource(),
      pageKey: 'new/page',
      title: 'New page',
    });
    await store.load();
    const state = store.getState();
    expect(state.status).toBe('ready');
    expect(state.document.key).toBe('new/page');
    expect(state.document.title).toBe('New page');
    expect(state.document.root).toEqual([]);
    expect(state.version).toBeUndefined();
    expect(state.savedDocument).toBeNull();
  });

  it('reports a load failure', async () => {
    const dataSource = { ...createMemoryDataSource(), getDocument: () => Promise.reject(new Error('offline')) };
    const store = createEditorStore({ config: testConfig(), dataSource, pageKey: 'home' });
    await store.load();
    expect(store.getState().status).toBe('error');
    expect(store.getState().problem).toMatchObject({ kind: 'error', action: 'load', message: 'offline' });
  });
});

describe('inserting', () => {
  it('inserts a widget at a placement and selects it', async () => {
    const { store, ids } = await loadedStore();
    const id = store.insertWidget('heading', { parentId: ids.section, index: 1 });
    expect(id).toBeTruthy();
    expect(childIds(store, ids.section)).toEqual([ids.h1, id, ids.h2, ids.h3]);
    expect(store.getState().selection).toEqual({ kind: 'node', id });
    expect(isDirty(store.getState())).toBe(true);
  });

  it('without a placement, adds after the selected node', async () => {
    const { store, ids } = await loadedStore();
    store.select({ kind: 'node', id: ids.h1 });
    const id = store.insertWidget('heading');
    expect(childIds(store, ids.section)).toEqual([ids.h1, id, ids.h2, ids.h3]);
  });

  it('without a placement, fills a selected empty container', async () => {
    const { store } = await loadedStore();
    const sectionId = store.insertWidget('section', { area: { kind: 'root' }, index: 0 })!;
    const id = store.insertWidget('heading');
    expect(childIds(store, sectionId)).toEqual([id]);
  });

  it('without a selection, appends to the page', async () => {
    const { store, ids } = await loadedStore();
    const id = store.insertWidget('heading');
    expect(rootIds(store)).toEqual([ids.section, ids.text, id]);
  });

  it('walks up to the first place that accepts the widget', async () => {
    const { store, ids } = await loadedStore();
    const listId = store.insertWidget('list', { area: { kind: 'root' }, index: 2 })!;
    const itemId = store.insertWidget('list-item', { parentId: listId, index: 0 })!;
    store.select({ kind: 'node', id: itemId });
    // A heading is not allowed in a list, so it lands after the list.
    const headingId = store.insertWidget('heading');
    expect(rootIds(store)).toEqual([ids.section, ids.text, listId, headingId]);
  });

  it('refuses a placement that core does not allow, and unknown types', async () => {
    const { store, ids } = await loadedStore();
    const before = store.getState().document;
    expect(store.insertWidget('list-item', { area: { kind: 'root' }, index: 0 })).toBeNull();
    expect(store.insertWidget('heading', { parentId: ids.h1, index: 0 })).toBeNull();
    expect(store.insertWidget('nope', { area: { kind: 'root' }, index: 0 })).toBeNull();
    expect(store.getState().document).toBe(before);
  });

  it('inserts into named slots and regions, honouring a region’s allowedChildren', async () => {
    const { store } = await loadedStore();
    const columns = store.insertWidget('columns', { area: { kind: 'root' }, index: 0 })!;
    const left = store.insertWidget('heading', { parentId: columns, slot: 'left', index: 0 })!;
    expect(childIds(store, columns, 'left')).toEqual([left]);

    const unregister = store.registerRegion({ id: 'footer', allowedChildren: ['text'] });
    const area = { kind: 'region', regionId: 'footer' } as const;
    expect(store.canPlaceAt('heading', { area, index: 0 })).toBe(false);
    expect(store.insertWidget('heading', { area, index: 0 })).toBeNull();
    const text = store.insertWidget('text', { area, index: 0 });
    expect(store.getState().document.regions.footer?.map((node) => node.id)).toEqual([text]);
    unregister();
    expect(store.getState().regions.footer).toBeUndefined();
  });

  it('falls back to a region when the page has no root area', async () => {
    const { store } = await loadedStore();
    store.registerRegion({ id: 'main' });
    store.setCanvasReady(true, { hasRootArea: false });
    const id = store.insertWidget('heading');
    expect(store.getState().document.regions.main?.map((node) => node.id)).toEqual([id]);
  });
});

describe('moving', () => {
  it('reorders inside a list using on-screen indexes', async () => {
    const { store, ids } = await loadedStore();
    // Drop h1 after h3 (index 3 among the current children).
    expect(store.moveNode(ids.h1, { parentId: ids.section, index: 3 })).toBe(true);
    expect(childIds(store, ids.section)).toEqual([ids.h2, ids.h3, ids.h1]);
    // Drop h1 before h3.
    expect(store.moveNode(ids.h1, { parentId: ids.section, index: 1 })).toBe(true);
    expect(childIds(store, ids.section)).toEqual([ids.h2, ids.h1, ids.h3]);
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.h1 });
  });

  it('treats a drop right before or after itself as no move', async () => {
    const { store, ids } = await loadedStore();
    const before = store.getState().document;
    expect(store.canMoveTo(ids.h2, { parentId: ids.section, index: 1 })).toBe(false);
    expect(store.moveNode(ids.h2, { parentId: ids.section, index: 1 })).toBe(false);
    expect(store.moveNode(ids.h2, { parentId: ids.section, index: 2 })).toBe(false);
    expect(store.getState().document).toBe(before);
    expect(store.getState().canUndo).toBe(false);
  });

  it('moves between a container and the page', async () => {
    const { store, ids } = await loadedStore();
    expect(store.moveNode(ids.h2, { area: { kind: 'root' }, index: 0 })).toBe(true);
    expect(rootIds(store)).toEqual([ids.h2, ids.section, ids.text]);
    expect(childIds(store, ids.section)).toEqual([ids.h1, ids.h3]);
    expect(store.moveNode(ids.text, { parentId: ids.section, index: 0 })).toBe(true);
    expect(childIds(store, ids.section)).toEqual([ids.text, ids.h1, ids.h3]);
  });

  it('refuses moving a node into itself, a descendant, or a place that does not accept it', async () => {
    const { store, ids } = await loadedStore();
    const inner = store.insertWidget('section', { parentId: ids.section, index: 0 })!;
    expect(store.moveNode(ids.section, { parentId: ids.section, index: 0 })).toBe(false);
    expect(store.moveNode(ids.section, { parentId: inner, index: 0 })).toBe(false);
    expect(store.moveNode(ids.text, { parentId: ids.h1, index: 0 })).toBe(false);
    expect(store.moveNode('missing', { area: { kind: 'root' }, index: 0 })).toBe(false);
  });

  it('does not move a locked node', async () => {
    const { store, ids } = await loadedStore();
    store.setMeta({ kind: 'node', id: ids.h1 }, { locked: true });
    expect(store.moveNode(ids.h1, { parentId: ids.section, index: 3 })).toBe(false);
  });
});

describe('removing and selection', () => {
  it('selects the next sibling after deleting the selected node', async () => {
    const { store, ids } = await loadedStore();
    store.select({ kind: 'node', id: ids.h2 });
    store.removeNode(ids.h2);
    expect(childIds(store, ids.section)).toEqual([ids.h1, ids.h3]);
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.h3 });
  });

  it('selects the previous sibling when the last one is deleted, then the parent, then nothing', async () => {
    const { store, ids } = await loadedStore();
    store.select({ kind: 'node', id: ids.h3 });
    store.removeNode(ids.h3);
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.h2 });
    store.removeNode(ids.h2);
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.h1 });
    store.removeNode(ids.h1);
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.section });
    store.removeNode(ids.section);
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.text });
    store.removeNode(ids.text);
    expect(store.getState().selection).toBeNull();
    expect(rootIds(store)).toEqual([]);
  });

  it('moves the selection out when an ancestor of it is deleted', async () => {
    const { store, ids } = await loadedStore();
    store.select({ kind: 'node', id: ids.h2 });
    store.removeNode(ids.section);
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.text });
  });

  it('keeps the selection when another node is deleted', async () => {
    const { store, ids } = await loadedStore();
    store.select({ kind: 'node', id: ids.h1 });
    store.removeNode(ids.text);
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.h1 });
  });

  it('does not delete a locked node', async () => {
    const { store, ids } = await loadedStore();
    store.setMeta({ kind: 'node', id: ids.text }, { locked: true });
    store.removeNode(ids.text);
    expect(rootIds(store)).toContain(ids.text);
  });

  it('selects, hovers, and climbs to the parent', async () => {
    const { store, ids } = await loadedStore();
    store.select({ kind: 'node', id: 'missing' });
    expect(store.getState().selection).toBeNull();
    store.select({ kind: 'node', id: ids.h1 });
    store.setHover({ kind: 'node', id: ids.h2 });
    expect(store.getState().hover).toEqual({ kind: 'node', id: ids.h2 });
    store.selectParent();
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.section });
    store.selectParent();
    expect(store.getState().selection).toBeNull();
  });
});

describe('editing nodes', () => {
  it('duplicates right after the original and selects the copy', async () => {
    const { store, ids } = await loadedStore();
    const copy = store.duplicateNode(ids.h1)!;
    expect(copy).not.toBe(ids.h1);
    expect(childIds(store, ids.section)).toEqual([ids.h1, copy, ids.h2, ids.h3]);
    expect(locate(store.getState().document, copy)?.node.props.text).toBe('One');
    expect(store.getState().selection).toEqual({ kind: 'node', id: copy });
    expect(store.duplicateNode('missing')).toBeNull();
  });

  it('sets and removes props', async () => {
    const { store, ids } = await loadedStore();
    const target = { kind: 'node', id: ids.h1 } as const;
    store.setProp(target, 'text', 'Changed');
    expect(locate(store.getState().document, ids.h1)?.node.props.text).toBe('Changed');
    store.setProp(target, 'text', undefined);
    expect(locate(store.getState().document, ids.h1)?.node.props).not.toHaveProperty('text');
  });

  it('writes styles for base, hover and a breakpoint, and removes empty styles', async () => {
    const { store, ids } = await loadedStore();
    const target = { kind: 'node', id: ids.h1 } as const;
    store.setStyle(target, 'base', 'color', 'red');
    store.setStyle(target, 'hover', 'color', 'blue');
    store.setStyles(target, 'mobile', { paddingTop: '8px', paddingBottom: '8px' });
    expect(locate(store.getState().document, ids.h1)?.node.style).toEqual({
      base: { color: 'red' },
      hover: { color: 'blue' },
      responsive: { mobile: { paddingTop: '8px', paddingBottom: '8px' } },
    });
    store.setStyle(target, 'base', 'color', undefined);
    store.setStyle(target, 'hover', 'color', '');
    store.setStyles(target, 'mobile', { paddingTop: undefined, paddingBottom: undefined });
    expect(locate(store.getState().document, ids.h1)?.node).not.toHaveProperty('style');
  });

  it('applies several declarations as one undo step', async () => {
    const { store, ids } = await loadedStore();
    store.setStyles({ kind: 'node', id: ids.h1 }, 'base', { marginTop: '4px', marginBottom: '4px' });
    store.undo();
    expect(locate(store.getState().document, ids.h1)?.node.style).toBeUndefined();
  });

  it('keeps quick edits of the same properties apart when each has its own merge key', async () => {
    const { store, ids } = await loadedStore();
    const target = { kind: 'node', id: ids.h1 } as const;
    store.setStyles(target, 'base', { width: '80%' }, 'resize:1');
    store.setStyles(target, 'base', { width: '60%' }, 'resize:2');
    store.undo();
    expect(locate(store.getState().document, ids.h1)?.node.style).toEqual({ base: { width: '80%' } });
    // Without a key, the same quick edits merge as before.
    store.setStyles(target, 'base', { width: '50%' });
    store.setStyles(target, 'base', { width: '40%' });
    store.undo();
    expect(locate(store.getState().document, ids.h1)?.node.style).toEqual({ base: { width: '80%' } });
  });

  it('renames, hides and writes meta, dropping empty values', async () => {
    const { store, ids, config } = await loadedStore();
    store.renameNode(ids.h1, '  Hero title ');
    expect(locate(store.getState().document, ids.h1)?.node.meta?.label).toBe('Hero title');
    store.toggleHidden(ids.h1);
    expect(locate(store.getState().document, ids.h1)?.node.meta?.hiddenOn).toEqual(config.breakpoints.map((b) => b.id));
    store.toggleHidden(ids.h1);
    store.renameNode(ids.h1, '');
    expect(locate(store.getState().document, ids.h1)?.node).not.toHaveProperty('meta');
    store.setMeta({ kind: 'node', id: ids.h1 }, { className: 'big', attributes: {} });
    expect(locate(store.getState().document, ids.h1)?.node.meta).toEqual({ className: 'big' });
  });

  it('updates the page title and settings', async () => {
    const { store } = await loadedStore();
    store.updatePage({ title: 'New title', settings: { description: 'About', customCss: 'a{}' } });
    expect(store.getState().document.title).toBe('New title');
    expect(store.getState().document.settings).toMatchObject({ description: 'About', customCss: 'a{}' });
    store.updateSettings({ description: '' });
    expect(store.getState().document.settings).not.toHaveProperty('description');
    store.setTitle('Other');
    expect(store.getState().document.title).toBe('Other');
    const before = store.getState().document;
    store.updatePage({ title: 'Other', settings: {} });
    expect(store.getState().document).toBe(before);
  });
});

describe('editable overrides', () => {
  it('writes props, styles and meta to document.overrides and resets them', async () => {
    const { store } = await loadedStore();
    const unregister = store.registerEditable({ id: 'hero-title', title: 'Hero title', defaultProps: { text: 'Source' } });
    const target = { kind: 'editable', id: 'hero-title' } as const;
    store.select(target);
    store.setProp(target, 'text', 'Edited');
    store.setProp(target, 'tone', 'loud');
    store.setStyle(target, 'base', 'color', 'red');
    store.setMeta(target, { className: 'x' });
    expect(store.getState().document.overrides['hero-title']).toEqual({
      props: { text: 'Edited', tone: 'loud' },
      style: { base: { color: 'red' } },
      meta: { className: 'x' },
    });

    store.resetOverride('hero-title', 'tone');
    expect(store.getState().document.overrides['hero-title']?.props).toEqual({ text: 'Edited' });

    store.resetOverride('hero-title');
    expect(store.getState().document.overrides).not.toHaveProperty('hero-title');

    unregister();
    expect(store.getState().editables).toEqual({});
    expect(store.getState().selection).toBeNull();
  });

  it('drops an override once nothing is left in it, and ignores resets of nothing', async () => {
    const { store } = await loadedStore();
    const target = { kind: 'editable', id: 'cta' } as const;
    const clean = store.getState().document;
    store.setProp(target, 'label', undefined);
    store.resetOverride('cta');
    expect(store.getState().document).toBe(clean);
    store.setProp(target, 'label', 'Buy');
    store.setProp(target, 'label', undefined);
    expect(store.getState().document.overrides).not.toHaveProperty('cta');
  });
});

describe('clipboard', () => {
  it('copies the selection and pastes a fresh copy after it', async () => {
    const { store, ids } = await loadedStore();
    expect(store.copy()).toBe(false);
    store.select({ kind: 'node', id: ids.h2 });
    expect(store.copy()).toBe(true);
    const pasted = store.paste()!;
    expect(pasted).not.toBe(ids.h2);
    expect(childIds(store, ids.section)).toEqual([ids.h1, ids.h2, pasted, ids.h3]);
    expect(locate(store.getState().document, pasted)?.node.props.text).toBe('Two');
    expect(store.getState().selection).toEqual({ kind: 'node', id: pasted });
  });

  it('pastes a whole subtree with new ids', async () => {
    const { store, ids } = await loadedStore();
    store.copy(ids.section);
    store.select(null);
    const pasted = store.paste()!;
    expect(rootIds(store)).toEqual([ids.section, ids.text, pasted]);
    const copies = childIds(store, pasted);
    expect(copies).toHaveLength(3);
    expect(copies).not.toContain(ids.h1);
  });

  it('returns null when there is nothing to paste', async () => {
    const { store } = await loadedStore();
    expect(store.paste()).toBeNull();
  });
});

describe('undo and redo', () => {
  it('walks back and forward through changes', async () => {
    const { store, ids } = await loadedStore();
    const initial = store.getState().document;
    store.removeNode(ids.text);
    const afterRemove = store.getState().document;
    store.setProp({ kind: 'node', id: ids.h1 }, 'text', 'A');
    expect(store.getState().canUndo).toBe(true);
    expect(store.getState().canRedo).toBe(false);

    store.undo();
    expect(store.getState().document).toBe(afterRemove);
    store.undo();
    expect(store.getState().document).toBe(initial);
    expect(store.getState().canUndo).toBe(false);
    expect(isDirty(store.getState())).toBe(false);
    store.undo();
    expect(store.getState().document).toBe(initial);

    store.redo();
    expect(store.getState().document).toBe(afterRemove);
    store.redo();
    expect(locate(store.getState().document, ids.h1)?.node.props.text).toBe('A');
    expect(store.getState().canRedo).toBe(false);
  });

  it('merges consecutive edits of the same field into one step', async () => {
    const { store, ids } = await loadedStore();
    const initial = store.getState().document;
    const target = { kind: 'node', id: ids.h1 } as const;
    for (const text of ['H', 'He', 'Hey']) store.setProp(target, 'text', text, 'prop:text');
    store.undo();
    expect(store.getState().document).toBe(initial);
  });

  it('clears a selection that points at a node undo removed', async () => {
    const { store } = await loadedStore();
    const id = store.insertWidget('heading')!;
    expect(store.getState().selection).toEqual({ kind: 'node', id });
    store.undo();
    expect(store.getState().selection).toBeNull();
    store.redo();
    expect(locate(store.getState().document, id)).not.toBeNull();
  });

  it('drops the redo steps after a new change', async () => {
    const { store, ids } = await loadedStore();
    store.removeNode(ids.text);
    store.undo();
    store.removeNode(ids.h1);
    expect(store.getState().canRedo).toBe(false);
  });
});

describe('view state', () => {
  it('switches breakpoint, style state and preview', async () => {
    const { store } = await loadedStore();
    store.setBreakpoint('mobile');
    expect(store.getState().breakpoint).toBe('mobile');
    store.setBreakpoint('watch');
    expect(store.getState().breakpoint).toBe('mobile');
    store.setStyleState('hover');
    expect(store.getState().styleState).toBe('hover');
    store.setHover({ kind: 'editable', id: 'x' });
    store.setPreview(true);
    expect(store.getState().preview).toBe(true);
    expect(store.getState().hover).toBeNull();
  });

  it('notifies subscribers only when something changed', async () => {
    const { store, ids } = await loadedStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.select({ kind: 'node', id: ids.h1 });
    store.select({ kind: 'node', id: ids.h1 });
    store.setBreakpoint('desktop');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.select(null);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('saving and publishing', () => {
  it('saves the draft with the base version and becomes clean', async () => {
    const { store, ids, dataSource } = await loadedStore();
    const saveDraft = vi.spyOn(dataSource, 'saveDraft');
    store.removeNode(ids.text);
    expect(await store.save()).toBe(true);
    expect(saveDraft).toHaveBeenCalledWith('home', store.getState().document, { baseVersion: 1 });
    const state = store.getState();
    expect(isDirty(state)).toBe(false);
    expect(state.version).toBe(2);
    expect(state.unpublished).toBe(true);
    expect(state.busy).toBe('idle');
    expect((await dataSource.getDocument('home', 'draft'))?.document.root).toHaveLength(1);
  });

  it('stays dirty when the document changed while the save was in flight', async () => {
    const { store, ids } = await loadedStore();
    store.removeNode(ids.text);
    const saving = store.save();
    store.removeNode(ids.h1);
    await saving;
    expect(isDirty(store.getState())).toBe(true);
  });

  it('reports a conflict, and can overwrite or reload', async () => {
    const { store, ids, dataSource, document } = await loadedStore();
    // Someone else saves first.
    await dataSource.saveDraft('home', document, { baseVersion: 1 });
    store.removeNode(ids.text);
    expect(await store.save()).toBe(false);
    expect(store.getState().problem).toMatchObject({ kind: 'conflict', action: 'save' });
    expect(isDirty(store.getState())).toBe(true);

    expect(await store.save({ overwrite: true })).toBe(true);
    expect(store.getState().problem).toBeNull();
    expect(store.getState().version).toBe(3);

    // And the other way out: take the server's version.
    await dataSource.saveDraft('home', document);
    store.removeNode(ids.h1);
    await store.save();
    expect(store.getState().problem?.kind).toBe('conflict');
    await store.load();
    expect(store.getState().problem).toBeNull();
    expect(isDirty(store.getState())).toBe(false);
    expect(rootIds(store)).toEqual([ids.section, ids.text]);
    expect(store.getState().canUndo).toBe(false);
  });

  it('keeps the changes and explains other save errors', async () => {
    const { store, ids, dataSource } = await loadedStore();
    vi.spyOn(dataSource, 'saveDraft').mockRejectedValueOnce(new LoomError('forbidden', 'nope', 403));
    store.removeNode(ids.text);
    expect(await store.save()).toBe(false);
    const problem = store.getState().problem;
    expect(problem?.kind).toBe('error');
    expect(problem?.message).toMatch(/not allowed/i);
    expect(isDirty(store.getState())).toBe(true);
    store.dismissProblem();
    expect(store.getState().problem).toBeNull();
  });

  it('publishes, saving first when there are unsaved changes', async () => {
    const { store, ids, dataSource } = await loadedStore();
    store.removeNode(ids.text);
    expect(await store.publish()).toBe(true);
    expect(store.getState().unpublished).toBe(false);
    expect(isDirty(store.getState())).toBe(false);
    expect((await dataSource.getDocument('home', 'published'))?.document.root).toHaveLength(1);
  });

  it('does not publish when the save before it fails', async () => {
    const { store, ids, dataSource } = await loadedStore();
    const publish = vi.spyOn(dataSource, 'publish');
    vi.spyOn(dataSource, 'saveDraft').mockRejectedValueOnce(new Error('offline'));
    store.removeNode(ids.text);
    expect(await store.publish()).toBe(false);
    expect(publish).not.toHaveBeenCalled();
    expect(store.getState().problem?.action).toBe('save');
  });

  it('restores a revision as an undoable change', async () => {
    const { store, ids, dataSource } = await loadedStore();
    store.removeNode(ids.text);
    await store.save();
    const revisions = await dataSource.listRevisions('home');
    const original = revisions[revisions.length - 1]!;
    expect(await store.restoreRevision(original.id)).toBe(true);
    expect(store.getState().document.root).toHaveLength(2);
    expect(isDirty(store.getState())).toBe(false);
    store.undo();
    expect(store.getState().document.root).toHaveLength(1);
    expect(await store.restoreRevision('missing')).toBe(false);
    expect(store.getState().problem?.action).toBe('restore');
  });
});

describe('autosave', () => {
  const setup = async () => {
    const loaded = await loadedStore();
    vi.useFakeTimers();
    const saveDraft = vi.spyOn(loaded.dataSource, 'saveDraft');
    return { ...loaded, saveDraft };
  };

  it('saves once after a pause in editing', async () => {
    const { store, ids, saveDraft } = await setup();
    const detach = attachAutosave(store, 1000);
    store.setProp({ kind: 'node', id: ids.h1 }, 'text', 'a');
    await vi.advanceTimersByTimeAsync(600);
    store.setProp({ kind: 'node', id: ids.h1 }, 'text', 'ab');
    await vi.advanceTimersByTimeAsync(600);
    expect(saveDraft).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(saveDraft).toHaveBeenCalledTimes(1);
    expect(isDirty(store.getState())).toBe(false);
    detach();
  });

  it('does not retry on its own while a problem is showing', async () => {
    const { store, ids, saveDraft } = await setup();
    saveDraft.mockRejectedValue(new LoomError('conflict', 'stale', 409));
    const detach = attachAutosave(store, 1000);
    store.removeNode(ids.text);
    await vi.advanceTimersByTimeAsync(1100);
    expect(saveDraft).toHaveBeenCalledTimes(1);
    store.removeNode(ids.h1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(saveDraft).toHaveBeenCalledTimes(1);
    detach();
  });

  it('is off with a delay of 0 and stops when detached', async () => {
    const { store, ids, saveDraft } = await setup();
    attachAutosave(store, 0);
    const detach = attachAutosave(store, 1000);
    store.removeNode(ids.text);
    detach();
    await vi.advanceTimersByTimeAsync(5000);
    expect(saveDraft).not.toHaveBeenCalled();
  });
});

describe('canvas registrations', () => {
  it('tracks canvas readiness and whether the page has a root area', async () => {
    const config = testConfig();
    const dataSource: LoomDataSource = createMemoryDataSource([seedDocument(config).document]);
    const store = createEditorStore({ config, dataSource, pageKey: 'home' });
    expect(store.getState().canvasReady).toBe(false);
    store.setCanvasReady(true, { hasRootArea: false });
    expect(store.getState()).toMatchObject({ canvasReady: true, hasRootArea: false });
  });

  it('keeps a newer registration when an older one for the same id unmounts', async () => {
    const { store } = await loadedStore();
    const first = store.registerEditable({ id: 'a', defaultProps: {} });
    store.registerEditable({ id: 'a', title: 'Second', defaultProps: {} });
    first();
    expect(store.getState().editables.a?.title).toBe('Second');
  });
});
