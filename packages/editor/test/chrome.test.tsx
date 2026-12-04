// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  BRIDGE_GLOBAL,
  createMemoryDataSource,
  defineLoom,
  type BlockDefinition,
  type EditorBridge,
  type LoomConfig,
  type LoomNode,
} from '@mimicak/pageloom-core';
import { LoomEditor } from '../src';
import {
  addUserBlock,
  allBlocks,
  deleteUserBlock,
  exportUserBlocks,
  groupBlocks,
  importUserBlocks,
  layoutTemplate,
  listUserBlocks,
  nodeToTemplate,
  renameUserBlock,
  restoreUserBlock,
  USER_BLOCK_CATEGORY,
  USER_BLOCKS_KEY,
  wireframe,
} from '../src/blocks';
import { crumbsFor } from '../src/canvas/Breadcrumb';
import { gapPoint, nudgeIntoView, placeToolbar, pointInView } from '../src/canvas/placement';
import type { EditorEnv } from '../src/context';
import { formatLength, parseLength, parseLengthInput, stepLength, unitOf, withUnitOf } from '../src/controls/unit';
import { shortcutGroups } from '../src/dialogs';
import { fuzzyMatch, highlightParts, searchItem, searchList } from '../src/fuzzy';
import { handleShortcut } from '../src/keyboard';
import { changedProps, fieldMatches } from '../src/panels/Inspector';
import { branchIds, createCollapseStore, filterTree } from '../src/panels/Navigator';
import { styleOverrides } from '../src/panels/StyleTab';
import { commandItems, insertItems } from '../src/picker';
import {
  clampPanelWidth,
  MAX_RECENTS,
  palettePref,
  PANEL_LIMITS,
  panelsPref,
  pushRecent,
  resetPanelWidth,
  sectionsPref,
  setPanelWidth,
  setSectionOpen,
  themePref,
  toggleCollapsed,
  toggleFavourite,
} from '../src/prefs';
import { clampZoom, createActions, createShell, nextZoom, panelOpen } from '../src/shell';
import { locate } from '../src/store';
import { nextTheme, saveState } from '../src/TopBar';
import { childIds, loadedStore, rootIds, seedDocument, testConfig } from './helpers';

afterEach(() => {
  cleanup();
  document.body.querySelectorAll('iframe').forEach((frame) => frame.remove());
  vi.restoreAllMocks();
  localStorage.clear();
});

const HERO: BlockDefinition = {
  id: 'hero',
  title: 'Hero with heading',
  category: 'Hero',
  keywords: ['banner'],
  template: { type: 'section', children: [{ type: 'heading', props: { text: 'Welcome' } }, { type: 'text' }] },
};
const PAIR: BlockDefinition = {
  id: 'pair',
  title: 'Two headings',
  category: 'Content',
  template: [{ type: 'heading', props: { text: 'A' } }, { type: 'heading', props: { text: 'B' } }],
};

/** A loaded store with the editor chrome around it, the way `<LoomEditor>` builds it. */
async function loadedEnv() {
  const loaded = await loadedStore();
  const shell = createShell();
  const actions = createActions(loaded.store, shell);
  const env = { store: loaded.store, config: loaded.config, shell, actions } as unknown as EditorEnv;
  return { ...loaded, shell, actions, env };
}

const bridge = () => (window as unknown as Record<string, EditorBridge | undefined>)[BRIDGE_GLOBAL];

function paintCanvas(frame: HTMLIFrameElement) {
  const doc = frame.contentDocument!;
  const html = (nodes: LoomNode[]): string =>
    nodes.map((node) => `<div data-lm-id="${node.id}">${html(node.children ?? [])}</div>`).join('');
  doc.body.innerHTML = `<div data-lm-root="home">${html(bridge()!.getState().document.root)}</div>`;
}

/** Mounts the whole editor on the seed document (or an empty page) with a canvas that follows the DOM contract. */
async function mount(options: { config?: LoomConfig; empty?: boolean } = {}) {
  const config = options.config ?? testConfig();
  const seed = seedDocument(config);
  const dataSource = createMemoryDataSource(options.empty ? [] : [seed.document]);
  const view = render(<LoomEditor config={config} dataSource={dataSource} pageKey="home" previewUrl="/pages/home" autosaveDelay={0} />);
  await screen.findByRole('button', { name: 'Publish' });
  const frame = screen.getByTitle('Page preview') as HTMLIFrameElement;
  const b = bridge()!;
  const blank = document.createElement('iframe');
  document.body.append(blank);
  Object.defineProperty(frame, 'contentDocument', { configurable: true, get: () => blank.contentDocument });
  Object.defineProperty(frame, 'contentWindow', { configurable: true, get: () => blank.contentWindow });
  act(() => {
    paintCanvas(frame);
    b.canvasReady({ pageKey: 'home' });
  });
  fireEvent.load(frame);
  b.subscribe(() => paintCanvas(frame));
  /** Selects a node the way a user does: a click on its element in the canvas. */
  const select = (id: string) => {
    fireEvent.click(frame.contentDocument!.querySelector(`[data-lm-id="${id}"]`)!);
  };
  return { ...seed, config, dataSource, view, frame, bridge: b, select };
}

const rootTypes = (b: EditorBridge) => b.getState().document.root.map((node) => node.type);

// ---------------------------------------------------------------------------

describe('toolbar placement', () => {
  const bar = { width: 220, height: 28 };
  const viewport = { width: 1000, height: 600 };

  it('sits above the element when there is room', () => {
    const placed = placeToolbar({ left: 100, top: 200, width: 300, height: 80 }, bar, viewport);
    expect(placed).toMatchObject({ side: 'above', left: 100, top: 200 - 10 - 28, visible: true });
  });

  it('goes below an element at the top of the page, so the first line stays readable', () => {
    const box = { left: 0, top: 0, width: 1000, height: 60 };
    const placed = placeToolbar(box, bar, viewport);
    expect(placed.side).toBe('below');
    expect(placed.top).toBeGreaterThanOrEqual(box.top + box.height);
    // The same holds a few pixels down the page: not enough room above for the bar and its gap.
    expect(placeToolbar({ ...box, top: 30 }, bar, viewport).side).toBe('below');
    expect(placeToolbar({ ...box, top: 38 }, bar, viewport).side).toBe('above');
  });

  it('goes inside, in the top right corner, when the element fills the viewport', () => {
    const placed = placeToolbar({ left: 0, top: -200, width: 1000, height: 2000 }, bar, viewport);
    expect(placed.side).toBe('inside');
    expect(placed.left).toBe(1000 - 220 - 6);
    expect(placed.top).toBe(6);
  });

  it('never leaves the viewport', () => {
    const cases = [
      { left: 950, top: 300, width: 200, height: 40 },
      { left: -400, top: 300, width: 300, height: 40 },
      { left: 400, top: 590, width: 100, height: 400 },
      { left: 0, top: 0, width: 1000, height: 600 },
      { left: 900, top: 0, width: 100, height: 20 },
    ];
    for (const box of cases) {
      const placed = placeToolbar(box, bar, viewport);
      expect(placed.left).toBeGreaterThanOrEqual(0);
      expect(placed.left + bar.width).toBeLessThanOrEqual(viewport.width);
      expect(placed.top).toBeGreaterThanOrEqual(0);
      expect(placed.top + bar.height).toBeLessThanOrEqual(viewport.height);
    }
  });

  it('reports an element that is scrolled out of view', () => {
    expect(placeToolbar({ left: 0, top: -500, width: 100, height: 100 }, bar, viewport).visible).toBe(false);
    expect(placeToolbar({ left: 0, top: 700, width: 100, height: 100 }, bar, viewport).visible).toBe(false);
  });

  it('puts the insert point in the gap between two siblings', () => {
    const above = { left: 0, top: 0, width: 400, height: 100 };
    const below = { left: 0, top: 120, width: 400, height: 100 };
    const between = gapPoint(above, below, 'column')!;
    expect(between.y).toBe(110);
    expect(between.x).toBe(200);
    const first = gapPoint(null, above, 'column')!;
    expect(first.y).toBe(0);
    expect(pointInView(first, viewport, -12)).toBe(true);
    // On the very edge of the viewport the button is pulled inside it.
    expect(nudgeIntoView(first, viewport).y).toBeGreaterThan(0);
    const side = gapPoint({ left: 0, top: 0, width: 100, height: 50 }, { left: 140, top: 0, width: 100, height: 50 }, 'row')!;
    expect(side.x).toBe(120);
    expect(gapPoint(null, null, 'column')).toBeNull();
  });
});

describe('unit input', () => {
  it('parses stored values', () => {
    expect(parseLength(24)).toEqual({ number: 24, unit: 'px' });
    expect(parseLength('1.5rem')).toEqual({ number: 1.5, unit: 'rem' });
    expect(parseLength('50%')).toEqual({ number: 50, unit: '%' });
    expect(parseLength('-8PX')).toEqual({ number: -8, unit: 'px' });
    expect(parseLength('auto')).toBeNull();
    expect(parseLength('calc(100% - 2rem)')).toBeNull();
    expect(unitOf('auto')).toBe('auto');
    expect(unitOf('var(--gap)')).toBe('custom');
    expect(unitOf(undefined)).toBe('');
    expect(unitOf('10vh')).toBe('vh');
  });

  it('turns what was typed into a stored value', () => {
    expect(parseLengthInput('24')).toBe(24);
    expect(parseLengthInput('24', 'rem')).toBe('24rem');
    expect(parseLengthInput('2em', 'px')).toBe('2em');
    expect(parseLengthInput('12px', '%')).toBe(12);
    expect(parseLengthInput(' ')).toBeUndefined();
    expect(parseLengthInput('auto')).toBe('auto');
    expect(parseLengthInput('calc(1px + 2%)')).toBe('calc(1px + 2%)');
    expect(parseLengthInput('7', 'auto')).toBe(7);
    expect(formatLength(1.23456, 'em')).toBe('1.235em');
  });

  it('steps with the arrow keys: 1, 10 with Shift, a tenth with Alt', () => {
    expect(stepLength(10, 1)).toBe(11);
    expect(stepLength(10, -1, { shift: true })).toBe(0);
    expect(stepLength('50%', 1, { shift: true })).toBe('60%');
    expect(stepLength('1rem', 1)).toBe('1.1rem');
    expect(stepLength('1rem', 1, { shift: true })).toBe('2rem');
    expect(stepLength(10, 1, { alt: true })).toBe(10.1);
    expect(stepLength(undefined, 1, { unit: 'vw' })).toBe('1vw');
    expect(stepLength('auto', -1)).toBe(-1);
    // Scrubbing is the same step, several at a time.
    expect(stepLength(10, 1, { count: -4 })).toBe(6);
  });

  it('changes the unit and keeps the number', () => {
    expect(withUnitOf(24, 'rem')).toBe('24rem');
    expect(withUnitOf('50%', 'px')).toBe(50);
    expect(withUnitOf('50%', 'auto')).toBe('auto');
    expect(withUnitOf('calc(1px)', 'px')).toBeUndefined();
  });
});

describe('search', () => {
  it('matches title, keywords and description, best first', () => {
    const widgets = [
      { title: 'Heading', keywords: ['title'], description: 'A line of large text.' },
      { title: 'Testimonial', keywords: ['quote'], description: 'What a customer said.' },
      { title: 'Image', description: 'A picture with a heading below.' },
    ];
    const titles = (query: string) => searchList(query, widgets, (widget) => widget).map((entry) => entry.item.title);
    expect(titles('head')).toEqual(['Heading', 'Image']);
    expect(titles('quote')).toEqual(['Testimonial']);
    expect(titles('customer said')).toEqual(['Testimonial']);
    expect(titles('zzz')).toEqual([]);
    expect(titles('')).toEqual(['Heading', 'Testimonial', 'Image']);
    // Letters in order, starting on a word: "tstm" finds Testimonial.
    expect(titles('tstm')).toEqual(['Testimonial']);
  });

  it('reports what to highlight in the title', () => {
    const hit = searchItem('head', { title: 'Sub heading' })!;
    expect(hit.ranges).toEqual([[4, 8]]);
    expect(highlightParts('Sub heading', hit.ranges)).toEqual([
      { text: 'Sub ', match: false },
      { text: 'head', match: true },
      { text: 'ing', match: false },
    ]);
    expect(fuzzyMatch('xyz', 'Heading')).toBeNull();
    // A keyword match has nothing to mark in the title.
    expect(searchItem('title', { title: 'Heading', keywords: ['title'] })!.ranges).toEqual([]);
  });
});

describe('palette preferences', () => {
  it('toggles favourites and collapsed categories', () => {
    const start = palettePref.get();
    const one = toggleFavourite(start, 'heading');
    expect(one.favourites).toEqual(['heading']);
    expect(toggleFavourite(one, 'heading').favourites).toEqual([]);
    expect(toggleCollapsed(start, 'layout').collapsed).toEqual(['layout']);
  });

  it('keeps the recently used list short, newest first, without repeats', () => {
    let prefs = palettePref.get();
    for (const type of ['a', 'b', 'a', 'c']) prefs = pushRecent(prefs, type);
    expect(prefs.recents).toEqual(['c', 'a', 'b']);
    for (let i = 0; i < 20; i++) prefs = pushRecent(prefs, `w${i}`);
    expect(prefs.recents).toHaveLength(MAX_RECENTS);
    expect(prefs.recents[0]).toBe('w19');
  });

  it('survives broken stored data', () => {
    localStorage.setItem('lme-palette', '{not json');
    expect(palettePref.get().favourites).toEqual([]);
    localStorage.setItem('lme-palette', JSON.stringify({ favourites: 'heading', recents: [1, 'text'], density: 'huge' }));
    expect(palettePref.get()).toEqual({ collapsed: [], favourites: [], recents: ['text'], density: 'grid' });
  });
});

describe('palette in the editor', () => {
  it('filters with highlighted matches and says when nothing matches', async () => {
    await mount();
    const search = screen.getByLabelText('Search widgets');
    fireEvent.change(search, { target: { value: 'head' } });
    const item = screen.getByRole('button', { name: /Heading/ });
    expect(item.querySelector('mark')?.textContent).toBe('Head');
    expect(screen.queryByRole('button', { name: /Section/ })).toBeNull();
    // A keyword finds it too.
    fireEvent.change(search, { target: { value: 'title' } });
    expect(screen.getByRole('button', { name: /Heading/ })).toBeTruthy();

    fireEvent.change(search, { target: { value: 'nothing-like-this' } });
    expect(screen.getByText(/No widget matches/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear the search' })[0]!);
    expect(screen.getByRole('button', { name: /Section/ })).toBeTruthy();
  });

  it('never lets a label break mid-word: the full name is in the tooltip', async () => {
    await mount();
    const item = screen.getByRole('button', { name: 'Product card' });
    expect(item.getAttribute('title')).toContain('Product card');
    expect(item.querySelector('.lme-palette__name')).toBeTruthy();
  });

  it('pins favourites and remembers them', async () => {
    await mount();
    const star = screen.getByRole('switch', { name: 'Favourite: Heading' });
    expect(star.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(star);
    const favourites = screen.getByRole('region', { name: 'Favourites' });
    expect(within(favourites).getByRole('button', { name: 'Heading' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('lme-palette')!).favourites).toEqual(['heading']);
    fireEvent.click(within(favourites).getByRole('switch', { name: 'Favourite: Heading' }));
    expect(screen.queryByRole('region', { name: 'Favourites' })).toBeNull();
  });

  it('lists what was used recently', async () => {
    const { bridge: b } = await mount();
    expect(screen.queryByRole('region', { name: 'Recently used' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Text' }));
    expect(rootTypes(b)).toContain('text');
    const recents = screen.getByRole('region', { name: 'Recently used' });
    expect(within(recents).getByRole('button', { name: 'Text' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('lme-palette')!).recents).toEqual(['text']);
  });

  it('collapses a category, shows its count, and remembers it', async () => {
    await mount();
    const toggle = screen.getByRole('button', { name: /Layout/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toContain('2');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Section' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('lme-palette')!).collapsed).toEqual(['layout']);
  });

  it('switches between grid and list', async () => {
    await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Show widgets as a list' }));
    expect(document.querySelector('.lme-palette')?.getAttribute('data-density')).toBe('list');
    expect(JSON.parse(localStorage.getItem('lme-palette')!).density).toBe('list');
    expect(screen.getByRole('button', { name: 'Show widgets as a grid' })).toBeTruthy();
  });

  it('shows a widget that is registered after the editor mounted', async () => {
    const { config } = await mount();
    expect(screen.queryByRole('button', { name: 'Countdown' })).toBeNull();
    act(() => {
      config.registry.register({ type: 'countdown', title: 'Countdown', category: 'marketing', component: null });
    });
    expect(screen.getByRole('button', { name: 'Countdown' })).toBeTruthy();
    act(() => {
      config.registry.unregister('countdown');
    });
    expect(screen.queryByRole('button', { name: 'Countdown' })).toBeNull();
  });
});

describe('blocks', () => {
  it('inserts a block as one undo step and selects it', async () => {
    const { store, ids } = await loadedStore();
    const before = rootIds(store);
    const inserted = store.insertTemplate(HERO.template, { area: { kind: 'root' }, index: 0 })!;
    expect(inserted).toHaveLength(1);
    expect(rootIds(store)).toEqual([inserted[0], ...before]);
    const section = locate(store.getState().document, inserted[0]!)!.node;
    expect(section.children?.map((child) => child.type)).toEqual(['heading', 'text']);
    expect(section.children?.[0]?.props.text).toBe('Welcome');
    expect(store.getState().selection).toEqual({ kind: 'node', id: inserted[0] });
    store.undo();
    expect(rootIds(store)).toEqual(before);
    expect(ids.section).toBe(before[0]);
  });

  it('inserts a block of several nodes in order, after the selection by default', async () => {
    const { store, ids } = await loadedStore();
    store.select({ kind: 'node', id: ids.h1 });
    const inserted = store.insertTemplate(PAIR.template)!;
    expect(inserted).toHaveLength(2);
    expect(childIds(store, ids.section)).toEqual([ids.h1, ...inserted, ids.h2, ids.h3]);
    store.undo();
    expect(childIds(store, ids.section)).toEqual([ids.h1, ids.h2, ids.h3]);
  });

  it('refuses a block that cannot go there, and one with an unknown widget', async () => {
    const { store, actions, shell } = await loadedEnv();
    const list = store.insertWidget('list', { area: { kind: 'root' }, index: 0 })!;
    expect(store.canInsertTemplate(HERO.template, { parentId: list, index: 0 })).toBe(false);
    expect(actions.insertBlock(HERO, { parentId: list, index: 0 })).toBeNull();
    expect(shell.getState().toasts.at(-1)).toMatchObject({ kind: 'error' });
    expect(actions.insertBlock({ title: 'Broken', template: { type: 'not-registered' } })).toBeNull();
    expect(shell.getState().toasts.at(-1)?.message).toContain('not-registered');
  });

  it('gives feedback with an undo for an inserted block', async () => {
    const { store, actions, shell } = await loadedEnv();
    const before = rootIds(store);
    expect(actions.insertBlock(HERO, { area: { kind: 'root' }, index: 0 })).toHaveLength(1);
    const toast = shell.getState().toasts.at(-1)!;
    expect(toast).toMatchObject({ kind: 'success', message: 'Hero with heading added.' });
    toast.action!.run();
    expect(rootIds(store)).toEqual(before);
  });

  it('stores user blocks in this browser', async () => {
    const { store, ids } = await loadedStore();
    const section = locate(store.getState().document, ids.section)!.node;
    const block = addUserBlock('  My section  ', section, 'Three headings');
    expect(block).toMatchObject({ title: 'My section', category: USER_BLOCK_CATEGORY, user: true, description: 'Three headings' });
    // Ids are not part of a block: every insert gets new ones.
    expect(JSON.stringify(block.template)).not.toContain(ids.section);
    expect(nodeToTemplate(section).children).toHaveLength(3);
    const stored = JSON.parse(localStorage.getItem(USER_BLOCKS_KEY)!);
    expect(stored).toHaveLength(1);
    expect(stored[0].title).toBe('My section');

    renameUserBlock(block.id, 'Renamed');
    expect(listUserBlocks()[0]?.title).toBe('Renamed');
    renameUserBlock(block.id, '   ');
    expect(listUserBlocks()[0]?.title).toBe('Renamed');

    const removed = deleteUserBlock(block.id)!;
    expect(listUserBlocks()).toEqual([]);
    restoreUserBlock(removed);
    expect(listUserBlocks()).toHaveLength(1);

    const inserted = store.insertTemplate(listUserBlocks()[0]!.template, { area: { kind: 'root' }, index: 0 })!;
    expect(locate(store.getState().document, inserted[0]!)!.node.children).toHaveLength(3);
    expect(inserted[0]).not.toBe(ids.section);
  });

  it('exports and imports user blocks as JSON', async () => {
    const { store, ids } = await loadedStore();
    addUserBlock('One', locate(store.getState().document, ids.h1)!.node);
    addUserBlock('Two', locate(store.getState().document, ids.section)!.node);
    const text = exportUserBlocks();
    expect(JSON.parse(text)).toMatchObject({ format: 'pageloom-blocks', version: 1 });

    // Importing what is already there adds nothing.
    expect(importUserBlocks(text)).toEqual({ added: 0, skipped: 2 });
    localStorage.clear();
    expect(listUserBlocks()).toEqual([]);
    expect(importUserBlocks(text)).toEqual({ added: 2, skipped: 0 });
    expect(listUserBlocks().map((block) => block.title).sort()).toEqual(['One', 'Two']);
    expect(listUserBlocks().every((block) => block.user && block.category === USER_BLOCK_CATEGORY)).toBe(true);

    expect(importUserBlocks('not json').error).toBeTruthy();
    expect(importUserBlocks('{"blocks":[]}').error).toBeTruthy();
    // Entries that are not blocks are skipped, the rest is taken.
    expect(importUserBlocks(JSON.stringify([{ title: 'Bad' }, { title: 'Good', template: { type: 'text' } }]))).toEqual({ added: 1, skipped: 1 });
  });

  it('ignores stored blocks that are not valid', () => {
    localStorage.setItem(USER_BLOCKS_KEY, JSON.stringify([{ id: 'x', title: 'Ok', template: { type: 'text' } }, { id: 'y' }, 'nonsense']));
    expect(listUserBlocks().map((block) => block.title)).toEqual(['Ok']);
    localStorage.setItem(USER_BLOCKS_KEY, 'broken');
    expect(listUserBlocks()).toEqual([]);
  });

  it('groups by category, user blocks under "My blocks", and searches', async () => {
    const { store, ids } = await loadedStore();
    addUserBlock('Mine', locate(store.getState().document, ids.h1)!.node);
    const all = allBlocks({ blocks: [HERO, PAIR] }, listUserBlocks());
    const groups = groupBlocks(all);
    expect(groups.map((group) => group.title).sort()).toEqual(['Content', 'Hero', USER_BLOCK_CATEGORY].sort());
    expect(groupBlocks(all, 'banner').flatMap((group) => group.blocks.map((entry) => entry.block.title))).toEqual(['Hero with heading']);
    expect(groupBlocks(all, 'zzz')).toEqual([]);
  });

  it('draws a wireframe from the template tree', () => {
    const config = testConfig();
    const boxes = wireframe(config, [HERO.template as never]);
    expect(boxes).toHaveLength(1);
    expect(boxes[0]).toMatchObject({ kind: 'box' });
    expect(boxes[0]!.children.map((child) => child.kind)).toEqual(['heading', 'text']);
  });

  it('builds the layout choices from plain containers, or the columns widget when it fits', () => {
    const config = testConfig();
    // The test config has a `columns` widget with two named slots: usable for two equal columns only.
    expect(layoutTemplate(config, 'cols-2')).toMatchObject({ type: 'columns' });
    const three = layoutTemplate(config, 'cols-3')!;
    expect(three.type).toBe('section');
    expect(three.style?.base).toMatchObject({ display: 'flex', flexDirection: 'row' });
    expect(three.children).toHaveLength(3);
    expect(three.children?.[0]?.style?.base?.flex).toBe('1 1 0%');
    const sidebar = layoutTemplate(config, 'sidebar-left')!;
    expect(sidebar.children?.map((child) => child.style?.base?.flex)).toEqual(['1 1 0%', '2 1 0%']);
    // Stacked on the narrowest breakpoint.
    const narrowest = config.breakpoints[config.breakpoints.length - 1]!;
    expect(sidebar.style?.responsive?.[narrowest.id]).toMatchObject({ flexDirection: 'column' });
    expect(layoutTemplate(config, 'cols-1')).toMatchObject({ type: 'section' });

    // A columns widget with a `layout` option named by the ratios is used for every multi-column choice.
    const rich = defineLoom({
      widgets: [
        { type: 'container', title: 'Container', component: null, container: true },
        {
          type: 'columns',
          title: 'Columns',
          component: null,
          container: true,
          controls: {
            layout: {
              type: 'select',
              options: [
                { label: '2', value: '1-1' },
                { label: '3', value: '1-1-1' },
                { label: 'Side', value: '1-2' },
              ],
            },
          },
          defaultChildren: [{ type: 'container', props: { direction: 'column' } }],
        },
      ],
    });
    expect(layoutTemplate(rich, 'cols-3')).toMatchObject({ type: 'columns', props: { layout: '1-1-1' } });
    expect(layoutTemplate(rich, 'cols-3')!.children).toHaveLength(3);
    expect(layoutTemplate(rich, 'sidebar-left')).toMatchObject({ type: 'columns', props: { layout: '1-2' } });
    // No such option: back to containers.
    expect(layoutTemplate(rich, 'cols-4')).toMatchObject({ type: 'container' });
    // Without any container widget there is nothing to build with.
    expect(layoutTemplate(defineLoom({ widgets: [{ type: 'text', title: 'Text', component: null }] }), 'cols-2')).toBeNull();
  });
});

describe('block library in the editor', () => {
  const withBlocks = () => ({ ...testConfig(), blocks: [HERO, PAIR] });

  it('lists blocks by category in the Blocks tab and inserts on click', async () => {
    const { bridge: b } = await mount({ config: withBlocks() });
    fireEvent.click(screen.getByRole('tab', { name: 'Blocks' }));
    expect(screen.getByRole('region', { name: 'Hero' })).toBeTruthy();
    expect(document.querySelector('.lme-wire')).toBeTruthy();
    const before = b.getState().document.root.length;
    fireEvent.click(screen.getByRole('button', { name: /Two headings/ }));
    expect(b.getState().document.root.length).toBe(before + 2);
    expect(await screen.findByText('Two headings added.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(b.getState().document.root.length).toBe(before);

    fireEvent.change(screen.getByLabelText('Search blocks'), { target: { value: 'banner' } });
    expect(screen.queryByRole('button', { name: /Two headings/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Hero with heading/ })).toBeTruthy();
  });

  it('saves the selection as a block', async () => {
    const { bridge: b, ids, select } = await mount({ config: withBlocks() });
    select(ids.section);
    fireEvent.click(screen.getByRole('tab', { name: 'Blocks' }));
    fireEvent.click(screen.getByRole('button', { name: /Save selection/ }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Block name'), { target: { value: 'Intro' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save block' }));
    expect(listUserBlocks().map((block) => block.title)).toEqual(['Intro']);
    expect(screen.getByRole('region', { name: USER_BLOCK_CATEGORY })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Intro' })).toBeTruthy();
  });
});

describe('empty page', () => {
  it('offers layouts and the block library instead of an empty strip', async () => {
    const { bridge: b } = await mount({ empty: true });
    expect(screen.getByRole('heading', { name: 'Start this page' })).toBeTruthy();
    const layouts = screen.getByRole('list', { name: 'Layouts for the first section' });
    expect(within(layouts).getAllByRole('button')).toHaveLength(6);
    fireEvent.click(within(layouts).getByRole('button', { name: '3 columns' }));
    const root = b.getState().document.root;
    expect(root).toHaveLength(1);
    expect(root[0]!.children).toHaveLength(3);
    expect(root[0]!.style?.base).toMatchObject({ display: 'flex' });
    // The first column is selected, ready to receive a widget.
    expect(b.getState().selection).toEqual({ kind: 'node', id: root[0]!.children![0]!.id });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Start this page' })).toBeNull());
  });

  it('opens the block browser from the empty page', async () => {
    await mount({ empty: true, config: { ...testConfig(), blocks: [HERO] } });
    fireEvent.click(screen.getByRole('button', { name: /Browse blocks/ }));
    const dialog = screen.getByRole('dialog', { name: 'Block library' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Hero with heading/ }));
    expect(rootTypes(bridge()!)).toEqual(['section']);
    expect(screen.queryByRole('dialog', { name: 'Block library' })).toBeNull();
  });
});

describe('quick insert and commands', () => {
  it('offers recent widgets, the widgets that fit, then blocks', async () => {
    const { env, store, config } = await loadedEnv();
    (config as { blocks?: BlockDefinition[] }).blocks = [HERO];
    const list = store.insertWidget('list', { area: { kind: 'root' }, index: 0 })!;
    const atRoot = insertItems(env, { area: { kind: 'root' }, index: 0 }, ['text', 'gone']);
    expect(atRoot[0]).toMatchObject({ id: 'text', group: 'Recently used' });
    expect(atRoot.filter((item) => item.group === 'Widgets').map((item) => item.id)).toEqual(
      expect.arrayContaining(['section', 'heading', 'text', 'list', 'app/card']),
    );
    expect(atRoot.some((item) => item.id === 'secret' || item.id === 'list-item')).toBe(false);
    expect(atRoot.at(-1)).toMatchObject({ id: 'block:hero', group: 'Blocks' });
    // Inside a list only list items fit: no other widget, no block.
    expect(insertItems(env, { parentId: list, index: 0 }, []).map((item) => item.id)).toEqual(['list-item']);
  });

  it('inserts at the place the popover was opened for', async () => {
    const { env, store, ids } = await loadedEnv();
    const place = { parentId: ids.section, index: 1 };
    insertItems(env, place, []).find((item) => item.id === 'text')!.run();
    const children = childIds(store, ids.section);
    expect(children).toHaveLength(4);
    expect(locate(store.getState().document, children[1]!)!.node.type).toBe('text');
    expect(palettePref.get().recents).toEqual(['text']);
  });

  it('lists the commands that apply and runs them', async () => {
    const { env, store, shell, ids, dataSource } = await loadedEnv();
    const ids0 = commandItems(env).map((item) => item.id);
    expect(ids0).toEqual(expect.arrayContaining(['insert', 'preview', 'publish', 'page-settings', 'shortcuts', 'browse-blocks']));
    expect(ids0).not.toContain('duplicate');
    expect(ids0).not.toContain('save');
    expect(ids0.filter((id) => id.startsWith('breakpoint-')).length).toBe(env.config.breakpoints.length - 1);

    store.select({ kind: 'node', id: ids.h2 });
    const run = (id: string) => commandItems(env).find((item) => item.id === id)!.run();
    run('select-parent');
    expect(store.getState().selection).toEqual({ kind: 'node', id: ids.section });
    store.select({ kind: 'node', id: ids.h2 });
    run('duplicate');
    expect(childIds(store, ids.section)).toHaveLength(4);
    store.select({ kind: 'node', id: ids.h1 });
    run('move-down');
    expect(childIds(store, ids.section)[1]).toBe(ids.h1);
    run('delete');
    expect(childIds(store, ids.section)).not.toContain(ids.h1);
    expect(shell.getState().toasts.at(-1)).toMatchObject({ message: 'Heading deleted.' });
    shell.getState().toasts.at(-1)!.action!.run();
    expect(childIds(store, ids.section)).toContain(ids.h1);

    run('preview');
    expect(store.getState().preview).toBe(true);
    store.setPreview(false);
    run('page-settings');
    expect(shell.getState().overlay).toEqual({ kind: 'settings' });
    run('shortcuts');
    expect(shell.getState().overlay).toEqual({ kind: 'shortcuts' });
    const other = env.config.breakpoints.find((b) => b.id !== store.getState().breakpoint)!;
    run(`breakpoint-${other.id}`);
    expect(store.getState().breakpoint).toBe(other.id);

    expect(commandItems(env).map((item) => item.id)).toContain('save');
    const save = vi.spyOn(dataSource, 'saveDraft');
    run('save');
    await waitFor(() => expect(save).toHaveBeenCalled());
    const publish = vi.spyOn(dataSource, 'publish');
    run('publish');
    await waitFor(() => expect(publish).toHaveBeenCalled());
    await waitFor(() => expect(shell.getState().toasts.some((toast) => toast.message.startsWith('Published'))).toBe(true));
  });

  it('wraps the selection in a container', async () => {
    const { env, store, ids } = await loadedEnv();
    store.select({ kind: 'node', id: ids.text });
    commandItems(env).find((item) => item.id === 'wrap')!.run();
    const location = locate(store.getState().document, ids.text)!;
    expect(location.parent?.type).toBe('section');
    expect(rootIds(store)).toEqual([ids.section, location.parent!.id]);
    store.undo();
    expect(rootIds(store)).toEqual([ids.section, ids.text]);
  });

  it('opens with / and Ctrl+K, filters, and runs with Enter', async () => {
    const { bridge: b, ids, select } = await mount();
    select(ids.h1);
    fireEvent.keyDown(document.body, { key: '/' });
    const palette = screen.getByRole('dialog', { name: 'Command palette' });
    const input = within(palette).getByRole('combobox');
    expect(document.activeElement).toBe(input);
    expect(within(palette).getAllByRole('option').length).toBeGreaterThan(10);

    fireEvent.change(input, { target: { value: 'duplic' } });
    const options = within(palette).getAllByRole('option');
    expect(options[0]!.textContent).toContain('Duplicate');
    expect(options[0]!.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull();
    expect(b.getState().document.root[0]!.children).toHaveLength(4);

    // Ctrl+K works from a text field too; arrow keys move through the list.
    const search = screen.getByLabelText('Search widgets');
    search.focus();
    fireEvent.keyDown(search, { key: 'k', ctrlKey: true });
    const again = screen.getByRole('dialog', { name: 'Command palette' });
    const field = within(again).getByRole('combobox');
    fireEvent.change(field, { target: { value: 'insert text' } });
    expect(within(again).getAllByRole('option')[0]!.textContent).toContain('Insert Text');
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    fireEvent.keyDown(field, { key: 'ArrowUp' });
    expect(within(again).getAllByRole('option')[0]!.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull();

    fireEvent.keyDown(document.body, { key: '/' });
    const third = within(screen.getByRole('dialog', { name: 'Command palette' })).getByRole('combobox');
    fireEvent.change(third, { target: { value: 'no such command at all' } });
    expect(screen.getByRole('dialog', { name: 'Command palette' }).querySelector('[role="option"]')).toBeNull();
  });

  it('opens quick insert from the command palette and inserts after the selection', async () => {
    const { bridge: b, ids, select } = await mount();
    select(ids.h1);
    fireEvent.keyDown(document.body, { key: '/' });
    const input = within(screen.getByRole('dialog', { name: 'Command palette' })).getByRole('combobox');
    fireEvent.change(input, { target: { value: 'insert widget or block' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    const popover = screen.getByRole('dialog', { name: 'Insert an element here' });
    const field = within(popover).getByRole('combobox');
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: 'text' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.queryByRole('dialog', { name: 'Insert an element here' })).toBeNull();
    const children = b.getState().document.root[0]!.children!;
    expect(children.map((child) => child.type)).toEqual(['heading', 'text', 'heading', 'heading']);
  });

  it('shows the shortcuts with ?', async () => {
    await mount();
    fireEvent.keyDown(document.body, { key: '?' });
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(within(dialog).getByText('Open the command palette')).toBeTruthy();
    expect(shortcutGroups('Ctrl').flatMap((group) => group.items).length).toBeGreaterThan(20);
  });

  it('moves the selection with Alt+arrows and leaves text fields alone', async () => {
    const { store, env, ids, shell } = await loadedEnv();
    const key = (init: KeyboardEventInit, target: EventTarget = document.body) => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      Object.defineProperty(event, 'target', { value: target });
      return handleShortcut(event, store, env);
    };
    store.select({ kind: 'node', id: ids.h1 });
    expect(key({ key: 'ArrowDown', altKey: true })).toBe(true);
    expect(childIds(store, ids.section)).toEqual([ids.h2, ids.h1, ids.h3]);
    expect(key({ key: 'ArrowUp', altKey: true })).toBe(true);
    expect(childIds(store, ids.section)).toEqual([ids.h1, ids.h2, ids.h3]);

    const input = document.createElement('input');
    document.body.append(input);
    expect(key({ key: '/' }, input)).toBe(false);
    expect(key({ key: 'Delete' }, input)).toBe(false);
    expect(shell.getState().overlay).toBeNull();
    expect(key({ key: 'k', ctrlKey: true }, input)).toBe(true);
    expect(shell.getState().overlay).toEqual({ kind: 'command' });
    input.remove();
  });
});

describe('breadcrumb', () => {
  it('lists the ancestors of the selection', async () => {
    const { store, config, ids } = await loadedStore();
    expect(crumbsFor(store.getState(), config)).toEqual([]);
    store.select({ kind: 'node', id: ids.h2 });
    expect(crumbsFor(store.getState(), config)).toEqual([
      { id: null, label: 'Page', current: false },
      { id: ids.section, label: 'Section', current: false },
      { id: ids.h2, label: 'Heading', current: true },
    ]);
    store.renameNode(ids.section, 'Intro');
    expect(crumbsFor(store.getState(), config)[1]?.label).toBe('Intro');
  });

  it('selects an ancestor on click', async () => {
    const { bridge: b, ids, select } = await mount();
    expect(screen.getByText(/Nothing selected/)).toBeTruthy();
    select(ids.h2);
    const path = screen.getByRole('navigation', { name: 'Path to the selected element' });
    expect(within(path).getByText('Heading').getAttribute('aria-current')).toBe('location');
    fireEvent.click(within(path).getByRole('button', { name: 'Section' }));
    expect(b.getState().selection).toEqual({ kind: 'node', id: ids.section });
    expect(within(path).queryByRole('button', { name: 'Section' })).toBeNull();
    fireEvent.click(within(path).getByRole('button', { name: 'Page' }));
    expect(b.getState().selection).toBeNull();
  });
});

describe('panels', () => {
  it('clamps and remembers panel widths', () => {
    expect(clampPanelWidth('left', 10)).toBe(PANEL_LIMITS.left.min);
    expect(clampPanelWidth('left', 9999)).toBe(PANEL_LIMITS.left.max);
    expect(clampPanelWidth('right', Number.NaN)).toBe(PANEL_LIMITS.right.initial);
    setPanelWidth('left', 333.4);
    setPanelWidth('right', 5000);
    expect(JSON.parse(localStorage.getItem('lme-panels')!)).toMatchObject({ left: 333, right: PANEL_LIMITS.right.max });
    resetPanelWidth('left');
    expect(panelsPref.get().left).toBe(PANEL_LIMITS.left.initial);
    localStorage.setItem('lme-panels', JSON.stringify({ left: 'wide', right: 100, leftOpen: 'no' }));
    expect(panelsPref.get()).toEqual({
      left: PANEL_LIMITS.left.initial,
      right: PANEL_LIMITS.right.min,
      leftOpen: true,
      rightOpen: true,
    });
  });

  it('resizes with the handle, persists the width, and resets on double-click', async () => {
    await mount();
    const handle = screen.getByRole('separator', { name: 'Width of the left panel' });
    expect(handle.getAttribute('aria-valuenow')).toBe(String(PANEL_LIMITS.left.initial));
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(panelsPref.get().left).toBe(PANEL_LIMITS.left.initial + 16);
    expect(JSON.parse(localStorage.getItem('lme-panels')!).left).toBe(PANEL_LIMITS.left.initial + 16);
    expect((document.querySelector('.lme-body') as HTMLElement).style.getPropertyValue('--lme-left-width')).toBe(
      `${PANEL_LIMITS.left.initial + 16}px`,
    );
    fireEvent.keyDown(handle, { key: 'End' });
    expect(panelsPref.get().left).toBe(PANEL_LIMITS.left.max);
    fireEvent.doubleClick(handle);
    expect(panelsPref.get().left).toBe(PANEL_LIMITS.left.initial);

    // The right handle grows its panel towards the left.
    const right = screen.getByRole('separator', { name: 'Width of the settings panel' });
    fireEvent.keyDown(right, { key: 'ArrowLeft', shiftKey: true });
    expect(panelsPref.get().right).toBe(PANEL_LIMITS.right.initial + 48);
  });

  it('starts with the remembered widths', async () => {
    localStorage.setItem('lme-panels', JSON.stringify({ left: 400, right: 300, leftOpen: true, rightOpen: true }));
    await mount();
    const body = document.querySelector('.lme-body') as HTMLElement;
    expect(body.style.getPropertyValue('--lme-left-width')).toBe('400px');
    expect(body.style.getPropertyValue('--lme-right-width')).toBe('300px');
  });

  it('collapses with the buttons and Ctrl+\\, and remembers it', async () => {
    await mount();
    expect(screen.getByRole('complementary', { name: 'Add and arrange' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide the left panel' }));
    expect(screen.queryByRole('complementary', { name: 'Add and arrange' })).toBeNull();
    expect(panelsPref.get().leftOpen).toBe(false);
    expect(screen.getByRole('complementary', { name: 'Element settings' })).toBeTruthy();

    // Either one showing: the shortcut hides both. Both hidden: it shows both.
    fireEvent.keyDown(document.body, { key: '\\', ctrlKey: true });
    expect(screen.queryByRole('complementary', { name: 'Add and arrange' })).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'Element settings' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('lme-panels')!)).toMatchObject({ leftOpen: false, rightOpen: false });
    fireEvent.keyDown(document.body, { key: '\\', ctrlKey: true });
    expect(screen.getByRole('complementary', { name: 'Add and arrange' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Element settings' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide the settings panel' }));
    expect(screen.queryByRole('complementary', { name: 'Element settings' })).toBeNull();
    expect(panelsPref.get()).toMatchObject({ leftOpen: true, rightOpen: false });
  });

  it('opens panels over the canvas, one at a time, in a narrow window', () => {
    const shell = createShell();
    expect(panelOpen(shell.getState(), 'left')).toBe(true);
    shell.setNarrow(true);
    expect(panelOpen(shell.getState(), 'left')).toBe(false);
    expect(panelOpen(shell.getState(), 'right')).toBe(false);
    shell.setPanel('left');
    expect(shell.getState().overlayPanels).toEqual({ left: true, right: false });
    shell.setPanel('right', true);
    expect(shell.getState().overlayPanels).toEqual({ left: false, right: true });
    shell.togglePanels();
    expect(shell.getState().overlayPanels).toEqual({ left: false, right: false });
    shell.togglePanels();
    expect(shell.getState().overlayPanels).toEqual({ left: true, right: false });
    // None of this touched what is remembered for a wide window.
    expect(panelsPref.get()).toMatchObject({ leftOpen: true, rightOpen: true });
    shell.setNarrow(false);
    shell.togglePanels();
    expect(panelsPref.get()).toMatchObject({ leftOpen: false, rightOpen: false });
  });

  it('remembers open sections per widget type', async () => {
    const { bridge: b, ids, select } = await mount();
    setSectionOpen('heading:style:spacing', false);
    expect(sectionsPref.get()).toEqual({ 'heading:style:spacing': false });
    select(ids.h1);
    const panel = screen.getByRole('complementary', { name: 'Element settings' });
    fireEvent.click(within(panel).getByRole('tab', { name: 'Style' }));
    const spacing = within(panel).getByRole('button', { name: 'Spacing' });
    expect(spacing.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(spacing);
    expect(sectionsPref.get()['heading:style:spacing']).toBe(true);
    // Another heading shares the state; it is keyed by widget type, not by element.
    select(ids.h2);
    fireEvent.click(within(panel).getByRole('tab', { name: 'Style' }));
    expect(within(panel).getByRole('button', { name: 'Spacing' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('filters the controls of the right panel', async () => {
    const { bridge: b, ids, select } = await mount();
    select(ids.h1);
    const panel = screen.getByRole('complementary', { name: 'Element settings' });
    expect(within(panel).getByLabelText('Level')).toBeTruthy();
    const filter = within(panel).getByLabelText('Filter the settings below');
    fireEvent.change(filter, { target: { value: 'level' } });
    expect(within(panel).getByLabelText('Level')).toBeTruthy();
    expect(within(panel).queryByLabelText('Text')).toBeNull();
    fireEvent.change(filter, { target: { value: 'zzz' } });
    expect(within(panel).getByText(/No content setting matches/)).toBeTruthy();
    // The filter belongs to the element it was typed for.
    select(ids.h2);
    expect((within(panel).getByLabelText('Filter the settings below') as HTMLInputElement).value).toBe('');

    expect(fieldMatches('level', { type: 'select', label: 'Level' }, 'Content', 'lev')).toBe(true);
    expect(fieldMatches('level', { type: 'select', label: 'Level' }, 'Content', 'content lev')).toBe(true);
    expect(fieldMatches('level', { type: 'select', label: 'Level' }, 'Content', 'colour')).toBe(false);
  });

  it('marks changed values and resets them to the default', async () => {
    expect(changedProps({ text: 'Hello', level: 'h2' }, { text: 'One', level: 'h2' })).toEqual({ text: 'One' });
    const { bridge: b, ids, select } = await mount();
    select(ids.h1);
    const panel = screen.getByRole('complementary', { name: 'Element settings' });
    fireEvent.click(within(panel).getByRole('button', { name: /Reset to default/ }));
    expect(b.getState().document.root[0]!.children![0]!.props.text).toBe('Hello');
  });

  it('shows on which other breakpoints a style value is set', () => {
    const config = testConfig();
    const [base, second] = config.breakpoints;
    const style = { base: { fontSize: 20 }, responsive: { [second!.id]: { fontSize: 16, color: 'red' } }, hover: { color: 'blue' } };
    expect(styleOverrides(config, style, ['fontSize'], 'base')).toEqual([{ target: second!.id, label: second!.label, breakpoint: second!.id }]);
    expect(styleOverrides(config, style, ['fontSize'], second!.id)).toEqual([{ target: 'base', label: base!.label, breakpoint: base!.id }]);
    expect(styleOverrides(config, style, ['color'], 'base').map((entry) => entry.target)).toEqual([second!.id, 'hover']);
    expect(styleOverrides(config, style, ['margin'], 'base')).toEqual([]);
    expect(styleOverrides(config, undefined, ['color'], 'base')).toEqual([]);
  });
});

describe('top bar', () => {
  it('names the save state', async () => {
    const { store, ids } = await loadedStore();
    expect(saveState(store.getState())).toBe('saved');
    store.setProp({ kind: 'node', id: ids.h1 }, 'text', 'Changed');
    expect(saveState(store.getState())).toBe('unsaved');
    expect(saveState({ ...store.getState(), busy: 'saving' })).toBe('saving');
    expect(saveState({ ...store.getState(), problem: { kind: 'error', action: 'save', message: 'Offline' } as never })).toBe('error');
  });

  it('offers a retry after a failed save, and toasts a successful one', async () => {
    const { ids, dataSource, select } = await mount();
    const save = vi.spyOn(dataSource, 'saveDraft').mockRejectedValueOnce(new Error('Offline'));
    select(ids.h1);
    fireEvent.change(within(screen.getByRole('complementary', { name: 'Element settings' })).getByLabelText('Text'), {
      target: { value: 'Changed' },
    });
    expect(document.querySelector('.lme-status')?.getAttribute('data-state')).toBe('unsaved');
    fireEvent.click(screen.getByRole('button', { name: /Save draft/ }));
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(document.querySelector('.lme-status')?.getAttribute('data-state')).toBe('error');
    fireEvent.click(retry);
    expect(await screen.findByText('Draft saved.')).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.lme-status')?.getAttribute('data-state')).toBe('saved');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    // A toast goes away when dismissed.
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss this message' }));
    expect(screen.queryByText('Draft saved.')).toBeNull();
  });

  it('switches the theme and remembers it over the prop', async () => {
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('auto');
    expect(nextTheme('auto')).toBe('light');
    const { view } = await mount();
    const root = view.container.querySelector('.lme-root')!;
    expect(root.getAttribute('data-theme')).toBe('auto');
    fireEvent.click(screen.getByRole('button', { name: /^Theme: System/ }));
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(themePref.get()).toBe('light');
    expect(localStorage.getItem('lme-theme')).toBe('"light"');
    fireEvent.click(screen.getByRole('button', { name: /^Theme: Light/ }));
    expect(root.getAttribute('data-theme')).toBe('dark');
  });

  it('zooms in steps between 50 and 150 percent', async () => {
    expect(clampZoom(10)).toBe(50);
    expect(clampZoom(999)).toBe(150);
    expect(nextZoom(100, 1)).toBe(125);
    expect(nextZoom(100, -1)).toBe(90);
    expect(nextZoom(150, 1)).toBe(150);
    expect(nextZoom(62, -1)).toBe(50);
    await mount();
    const select = screen.getByLabelText('Zoom level') as HTMLSelectElement;
    expect(select.value).toBe('fit');
    fireEvent.change(select, { target: { value: '125' } });
    expect(select.value).toBe('125');
    expect((screen.getByTitle('Page preview') as HTMLIFrameElement).style.transform).toBe('scale(1.25)');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(select.value).toBe('150');
    expect((screen.getByRole('button', { name: 'Zoom in' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(select.value).toBe('125');
    fireEvent.change(select, { target: { value: 'fit' } });
    expect(select.value).toBe('fit');
  });

  it('sets a custom canvas width from the edge handle', async () => {
    await mount();
    const handles = screen.getAllByRole('separator', { name: 'Canvas width' });
    expect(handles).toHaveLength(2);
    fireEvent.keyDown(handles[1]!, { key: 'ArrowLeft' });
    expect(screen.getByRole('button', { name: 'Custom width' })).toBeTruthy();
    fireEvent.doubleClick(handles[1]!);
    expect(screen.queryByRole('button', { name: 'Custom width' })).toBeNull();
  });

  it('stacks a few toasts and replaces a repeated message', () => {
    const shell = createShell();
    const first = shell.notify({ kind: 'info', message: 'One' });
    shell.notify({ kind: 'info', message: 'One' });
    expect(shell.getState().toasts).toHaveLength(1);
    expect(shell.getState().toasts[0]!.id).not.toBe(first);
    for (const message of ['Two', 'Three', 'Four', 'Five']) shell.notify({ kind: 'info', message });
    expect(shell.getState().toasts.map((toast) => toast.message)).toEqual(['Two', 'Three', 'Four', 'Five']);
    shell.dismiss(shell.getState().toasts[0]!.id);
    expect(shell.getState().toasts).toHaveLength(3);
  });
});

describe('layers', () => {
  it('filters the tree and keeps the ancestors of a match', async () => {
    const { store, config, ids } = await loadedStore();
    const document = store.getState().document;
    expect(filterTree(document, config, '  ')).toBeNull();
    expect(filterTree(document, config, 'heading')).toEqual(new Set([ids.section, ids.h1, ids.h2, ids.h3]));
    expect(filterTree(document, config, 'text')).toEqual(new Set([ids.text]));
    expect(filterTree(document, config, 'nope')!.size).toBe(0);
    store.renameNode(ids.h2, 'Pricing title');
    expect(filterTree(store.getState().document, config, 'pricing')).toEqual(new Set([ids.section, ids.h2]));
    expect(branchIds(document)).toEqual([ids.section]);
  });

  it('keeps collapsed rows in a store of its own', () => {
    const collapse = createCollapseStore();
    const listener = vi.fn();
    collapse.subscribe(listener);
    collapse.toggle('a');
    expect(collapse.isCollapsed('a')).toBe(true);
    collapse.expand(['b']);
    expect(listener).toHaveBeenCalledTimes(1);
    collapse.expand(['a']);
    expect(collapse.isCollapsed('a')).toBe(false);
    collapse.setCollapsed(['x', 'y']);
    expect(collapse.isCollapsed('y')).toBe(true);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('searches, collapses all, locks and renames in the Layers tab', async () => {
    const { bridge: b, ids, select } = await mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    const tree = screen.getByRole('tree');
    expect(within(tree).getAllByRole('treeitem')).toHaveLength(5);

    fireEvent.click(screen.getByRole('button', { name: 'Collapse all layers' }));
    expect(within(tree).getAllByRole('treeitem')).toHaveLength(2);
    // Selecting a hidden row from elsewhere opens the branches above it.
    select(ids.h3);
    expect(within(tree).getAllByRole('treeitem')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all layers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Expand all layers' }));
    expect(within(tree).getAllByRole('treeitem')).toHaveLength(5);

    fireEvent.change(screen.getByLabelText('Find a layer'), { target: { value: 'text' } });
    expect(within(screen.getByRole('tree')).getAllByRole('treeitem')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Find a layer'), { target: { value: 'zzz' } });
    expect(screen.getByText(/No layer matches/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Find a layer'), { target: { value: '' } });

    fireEvent.click(screen.getByRole('button', { name: 'Lock Text' }));
    expect(b.getState().document.root[1]!.meta?.locked).toBe(true);
    expect(screen.getByRole('button', { name: 'Unlock Text' }).getAttribute('aria-pressed')).toBe('true');

    const row = within(screen.getByRole('tree')).getAllByRole('treeitem')[0]!;
    fireEvent.doubleClick(row);
    const input = screen.getByLabelText('Rename Section');
    fireEvent.change(input, { target: { value: 'Intro' } });
    fireEvent.blur(input);
    expect(b.getState().document.root[0]!.meta?.label).toBe('Intro');
    expect(within(screen.getByRole('tree')).getAllByRole('treeitem')[0]!.getAttribute('aria-label')).toBe('Intro');
  });
});
