// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BRIDGE_GLOBAL, createMemoryDataSource, type EditorBridge, type LoomNode } from '@mimicak/pageloom-core';
import { buildCanvasUrl, LoomEditor } from '../src';
import { canvasCss } from '../src/canvas/Canvas';
import { groupWidgets } from '../src/panels/Palette';
import { navPlacement, rowZone } from '../src/panels/Navigator';
import { declarationsFor, inheritedDeclarations, parseStyleInput, styleTargetFor } from '../src/panels/styleGroups';
import { attributeProblem, rowsToAttributes } from '../src/panels/AdvancedTab';
import { statusText } from '../src/TopBar';
import { formatWhen } from '../src/dialogs';
import { loadedStore, seedDocument, testConfig } from './helpers';

afterEach(() => {
  cleanup();
  document.body.querySelectorAll('iframe').forEach((frame) => frame.remove());
  vi.restoreAllMocks();
  // Recently used widgets, panel widths and the theme are remembered per browser.
  localStorage.clear();
});

const bridge = () => (window as unknown as Record<string, EditorBridge | undefined>)[BRIDGE_GLOBAL];

/** Renders the bridge's document into the iframe the way the page runtime does (DOM contract only). */
function paintCanvas(frame: HTMLIFrameElement) {
  const doc = frame.contentDocument!;
  const html = (nodes: LoomNode[]): string =>
    nodes
      .map(
        (node) =>
          `<div data-lm-id="${node.id}">${
            node.type === 'heading' ? `<span data-lm-inline="text">${String(node.props.text ?? 'Hello')}</span>` : ''
          }${html(node.children ?? [])}</div>`,
      )
      .join('');
  doc.body.innerHTML = `<div data-lm-root="home">${html(bridge()!.getState().document.root)}</div><p data-lm-editable="hero"><span data-lm-inline="text">Source</span></p>`;
}

async function mount(extra: Partial<Parameters<typeof LoomEditor>[0]> = {}) {
  const config = testConfig();
  const seed = seedDocument(config);
  const dataSource = createMemoryDataSource([seed.document]);
  const view = render(
    <LoomEditor config={config} dataSource={dataSource} pageKey="home" previewUrl="/pages/home?x=1" autosaveDelay={0} {...extra} />,
  );
  await screen.findByRole('button', { name: 'Publish' });
  const frame = screen.getByTitle('Page preview') as HTMLIFrameElement;
  const b = bridge()!;
  // jsdom does not load the page address, so the frame has no document: give it a real blank one.
  const blank = document.createElement('iframe');
  document.body.append(blank);
  Object.defineProperty(frame, 'contentDocument', { configurable: true, get: () => blank.contentDocument });
  Object.defineProperty(frame, 'contentWindow', { configurable: true, get: () => blank.contentWindow });
  act(() => {
    paintCanvas(frame);
    b.registerEditable({ id: 'hero', title: 'Hero text', controls: { text: { type: 'text', label: 'Text', inline: true } }, defaultProps: { text: 'Source' } });
    b.canvasReady({ pageKey: 'home' });
  });
  fireEvent.load(frame);
  b.subscribe(() => paintCanvas(frame));
  return { ...seed, config, dataSource, view, frame, bridge: b, doc: frame.contentDocument! };
}

describe('<LoomEditor>', () => {
  it('loads the page, installs the bridge and points the canvas at the page with the edit flag', async () => {
    const { frame, bridge: b, view, ids } = await mount({ title: 'Home page' });
    expect(new URL(frame.src).searchParams.get('lm-edit')).toBe('1');
    expect(new URL(frame.src).searchParams.get('x')).toBe('1');
    expect(b.version).toBe(1);
    expect(b.getState().document.root.map((node) => node.id)).toEqual([ids.section, ids.text]);
    expect(screen.getByText('Home page')).toBeTruthy();
    expect(view.container.querySelector('.lme-root')?.getAttribute('data-theme')).toBe('auto');
    // The editor adds its own styles to the canvas, built from the configured prefix.
    expect(frame.contentDocument!.querySelector('style[data-lme-canvas]')?.textContent).toContain('[data-lm-empty]');
    view.unmount();
    expect(bridge()).toBeUndefined();
  });

  it('adds a widget from the palette by click, and undoes it', async () => {
    const { bridge: b } = await mount();
    expect(screen.getByRole('button', { name: /Save draft/ }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Heading/ }));
    expect(b.getState().document.root).toHaveLength(3);
    expect(b.getState().selection?.kind).toBe('node');
    expect(screen.getAllByText('Unsaved changes').length).toBeGreaterThan(0);
    // The new heading is selected: its controls show on the right.
    const settings = screen.getByRole('complementary', { name: 'Element settings' });
    expect((within(settings).getByLabelText('Text') as HTMLInputElement).value).toBe('Hello');
    fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(b.getState().document.root).toHaveLength(2);
    // Hidden widgets are not offered; bound components sit under "Your components".
    expect(screen.queryByRole('button', { name: /Secret/ })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Your components' })).getByRole('button', { name: /Product card/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search widgets'), { target: { value: 'title' } });
    expect(screen.getByRole('button', { name: /Heading/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Section/ })).toBeNull();
  });

  it('selects from the canvas, edits a prop in the panel and writes it to the live document', async () => {
    const { doc, bridge: b, ids } = await mount();
    fireEvent.click(doc.querySelector(`[data-lm-id="${ids.h2}"] span`)!);
    expect(b.getState().selection).toEqual({ kind: 'node', id: ids.h2 });
    const settings = screen.getByRole('complementary', { name: 'Element settings' });
    const input = within(settings).getByLabelText('Text') as HTMLInputElement;
    expect(input.value).toBe('Two');
    fireEvent.change(input, { target: { value: 'Second' } });
    expect(doc.querySelector(`[data-lm-id="${ids.h2}"]`)?.textContent).toBe('Second');
    // A field with a `when` condition appears once its condition holds.
    expect(within(settings).queryByLabelText('Link')).toBeNull();
    fireEvent.click(within(settings).getByRole('switch', { name: 'Has a link' }));
    expect(within(settings).getByLabelText('Link')).toBeTruthy();
    // Clicking empty page space clears the selection.
    fireEvent.click(doc.body);
    expect(b.getState().selection).toBeNull();
    expect(screen.getByText('Select something on the page to change it.')).toBeTruthy();
  });

  it('writes styles per breakpoint and state from the Style tab, with a reset', async () => {
    const { doc, bridge: b, ids } = await mount();
    fireEvent.click(doc.querySelector(`[data-lm-id="${ids.h1}"]`)!);
    fireEvent.click(screen.getByRole('tab', { name: 'Style' }));
    const node = () => b.getState().document.root[0]!.children![0]!;
    fireEvent.change(screen.getByLabelText('Size'), { target: { value: '32' } });
    expect(node().style).toEqual({ base: { fontSize: 32 } });
    fireEvent.click(screen.getByRole('button', { name: /^Mobile/ }));
    expect((screen.getByLabelText('Size') as HTMLInputElement).placeholder).toBe('32');
    fireEvent.change(screen.getByLabelText('Size'), { target: { value: '1.5rem' } });
    fireEvent.click(screen.getByRole('button', { name: 'On hover' }));
    fireEvent.change(screen.getByLabelText('Text colour'), { target: { value: 'red' } });
    expect(node().style).toEqual({ base: { fontSize: 32 }, responsive: { mobile: { fontSize: '1.5rem' } }, hover: { color: 'red' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset Text colour' }));
    expect(node().style?.hover).toBeUndefined();
  });

  it('writes meta from the Advanced tab', async () => {
    const { doc, bridge: b, ids } = await mount();
    fireEvent.click(doc.querySelector(`[data-lm-id="${ids.text}"]`)!);
    fireEvent.click(screen.getByRole('tab', { name: 'Advanced' }));
    fireEvent.change(screen.getByLabelText('Name in the navigator'), { target: { value: 'Intro' } });
    fireEvent.change(screen.getByLabelText('CSS classes'), { target: { value: 'lead' } });
    fireEvent.change(screen.getByLabelText('HTML id'), { target: { value: 'intro text!' } });
    fireEvent.click(screen.getByLabelText('Tablet'));
    expect(b.getState().document.root[1]!.meta).toEqual({ label: 'Intro', className: 'lead', htmlId: 'introtext', hiddenOn: ['tablet'] });
    expect(screen.getByRole('heading', { name: 'Intro' })).toBeTruthy();
  });

  it('edits an <Editable> through overrides and resets it to source', async () => {
    const { doc, bridge: b } = await mount();
    fireEvent.click(doc.querySelector('[data-lm-editable="hero"] span')!);
    expect(b.getState().selection).toEqual({ kind: 'editable', id: 'hero' });
    const settings = screen.getByRole('complementary', { name: 'Element settings' });
    expect(within(settings).getByRole('heading', { name: 'Hero text' })).toBeTruthy();
    const input = within(settings).getByLabelText('Text') as HTMLInputElement;
    expect(input.value).toBe('Source');
    fireEvent.change(input, { target: { value: 'Edited' } });
    expect(b.getState().document.overrides.hero).toEqual({ props: { text: 'Edited' } });
    fireEvent.click(within(settings).getByRole('button', { name: 'Reset to source' }));
    expect(b.getState().document.overrides.hero).toBeUndefined();
    expect((within(settings).getByLabelText('Text') as HTMLInputElement).value).toBe('Source');
  });

  it('edits text in place on double-click and commits it to the prop', async () => {
    const { doc, bridge: b, ids } = await mount();
    const span = doc.querySelector(`[data-lm-id="${ids.h3}"] span`) as HTMLElement;
    fireEvent.doubleClick(span);
    expect(span.hasAttribute('contenteditable')).toBe(true);
    expect(b.getState().selection).toEqual({ kind: 'node', id: ids.h3 });
    span.textContent = 'Third, edited';
    fireEvent.keyDown(span, { key: 'Enter' });
    expect(b.getState().document.root[0]!.children![2]!.props.text).toBe('Third, edited');
  });

  it('runs shortcuts pressed inside the canvas and opens the context menu there', async () => {
    const { doc, bridge: b, ids } = await mount();
    fireEvent.contextMenu(doc.querySelector(`[data-lm-id="${ids.text}"]`)!);
    const menu = screen.getByRole('menu');
    const names = within(menu).getAllByRole('menuitem').map((item) => item.textContent ?? '');
    for (const wanted of ['Select parent', 'Duplicate', 'Copy', 'Paste', 'Delete']) {
      expect(names.some((name) => name.includes(wanted))).toBe(true);
    }
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Duplicate/ }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(b.getState().document.root).toHaveLength(3);
    fireEvent.keyDown(doc.body, { key: 'z', ctrlKey: true });
    expect(b.getState().document.root).toHaveLength(2);
    fireEvent.click(doc.querySelector(`[data-lm-id="${ids.text}"]`)!);
    fireEvent.keyDown(doc.body, { key: 'Delete' });
    expect(b.getState().document.root.map((node) => node.id)).toEqual([ids.section]);
  });

  it('shows the page as a tree with select, rename, hide and reorder', async () => {
    const { bridge: b, ids } = await mount();
    fireEvent.click(screen.getByRole('tab', { name: 'Layers' }));
    const tree = screen.getByRole('tree');
    const rows = within(tree).getAllByRole('treeitem');
    expect(rows).toHaveLength(5);
    fireEvent.click(rows[1]!);
    expect(b.getState().selection).toEqual({ kind: 'node', id: ids.h1 });
    expect(rows[1]!.getAttribute('aria-selected')).toBe('true');

    // Alt+ArrowDown is the keyboard form of drag-to-reorder.
    fireEvent.keyDown(within(tree).getAllByRole('treeitem')[1]!, { key: 'ArrowDown', altKey: true });
    expect(b.getState().document.root[0]!.children!.map((node) => node.id)).toEqual([ids.h2, ids.h1, ids.h3]);
  });

  it('saves, publishes, and guards against leaving with unsaved changes', async () => {
    const onExit = vi.fn();
    const { dataSource } = await mount({ onExit });
    fireEvent.click(screen.getByRole('button', { name: /Heading/ }));
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Save draft/ }));
    await waitFor(async () => expect((await dataSource.getDocument('home', 'draft'))?.document.root).toHaveLength(3));
    await waitFor(() => {
      const clean = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(clean);
      expect(clean.defaultPrevented).toBe(false);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(async () => expect((await dataSource.getDocument('home', 'published'))?.document.root).toHaveLength(3));
  });

  it('offers a way forward after a save conflict', async () => {
    const { dataSource, document: seed } = await mount();
    await dataSource.saveDraft('home', seed, { baseVersion: 1 });
    fireEvent.click(screen.getByRole('button', { name: /Heading/ }));
    fireEvent.click(screen.getByRole('button', { name: /Save draft/ }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getAllByRole('button').length).toBeGreaterThanOrEqual(2);
  });

  it('hides the editor chrome in preview', async () => {
    const { view, frame } = await mount();
    fireEvent.click(screen.getByRole('button', { name: /Preview/ }));
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'Element settings' })).toBeNull();
    expect(frame.contentDocument!.documentElement.hasAttribute('data-lme-preview')).toBe(true);
    expect(view.container.querySelector('.lme-overlay')).toBeNull();
  });
});

describe('small pure pieces', () => {
  it('builds the canvas address', () => {
    expect(buildCanvasUrl('/pages/home', 'home', 'https://site.test/admin')).toBe('https://site.test/pages/home?lm-edit=1');
    expect(buildCanvasUrl((key) => `/p/${key}?lang=en#top`, 'a/b', 'https://site.test/')).toBe('https://site.test/p/a/b?lang=en&lm-edit=1#top');
  });

  it('builds the canvas stylesheet from the configured attribute name', () => {
    const css = canvasCss({ empty: 'data-acme-empty' } as Parameters<typeof canvasCss>[0], '#123456');
    expect(css).toContain('[data-acme-empty]');
    expect(css).not.toContain('data-lm-');
  });

  it('groups the palette by category and filters by search', () => {
    const config = testConfig();
    const groups = groupWidgets(config);
    expect(groups.length).toBeGreaterThan(1);
    expect(groups.flatMap((group) => group.widgets.map((widget) => widget.type))).toContain('heading');
    expect(groupWidgets(config, 'zzz')).toEqual([]);
  });

  it('maps navigator drop zones to placements', async () => {
    const { store, ids } = await loadedStore();
    expect(rowZone(100, 30, 103, true)).toBe('before');
    expect(rowZone(100, 30, 115, true)).toBe('inside');
    expect(rowZone(100, 30, 127, true)).toBe('after');
    expect(rowZone(100, 30, 110, false)).toBe('before');
    expect(rowZone(100, 30, 120, false)).toBe('after');
    expect(navPlacement(store, ids.h2, 'before')).toMatchObject({ parentId: ids.section, index: 1 });
    expect(navPlacement(store, ids.h2, 'after')).toMatchObject({ parentId: ids.section, index: 2 });
    expect(navPlacement(store, 'missing', 'after')).toBeNull();
  });

  it('resolves style targets and inherited values', () => {
    const config = testConfig();
    expect(styleTargetFor(config, 'desktop', 'normal')).toBe('base');
    expect(styleTargetFor(config, 'mobile', 'normal')).toBe('mobile');
    expect(styleTargetFor(config, 'mobile', 'hover')).toBe('hover');
    const style = { base: { color: 'red', fontSize: 20 }, hover: { color: 'blue' }, responsive: { tablet: { fontSize: 18 }, mobile: { fontSize: 16 } } };
    expect(declarationsFor(style, 'base')).toEqual({ color: 'red', fontSize: 20 });
    expect(declarationsFor(style, 'mobile')).toEqual({ fontSize: 16 });
    expect(declarationsFor(undefined, 'hover')).toEqual({});
    expect(inheritedDeclarations(config, style, 'base')).toEqual({});
    expect(inheritedDeclarations(config, style, 'mobile')).toEqual({ color: 'red', fontSize: 18 });
    expect(parseStyleInput('24')).toBe(24);
    expect(parseStyleInput('50%')).toBe('50%');
    expect(parseStyleInput('  ')).toBeUndefined();
  });

  it('validates custom attributes', () => {
    expect(attributeProblem('data-track')).toBeNull();
    expect(attributeProblem('onclick')).not.toBeNull();
    expect(attributeProblem('bad name')).not.toBeNull();
    expect(rowsToAttributes([{ name: ' data-a ', value: '1' }, { name: 'onload', value: 'x()' }, { name: '', value: 'y' }])).toEqual({ 'data-a': '1' });
  });

  it('words the status line and revision times', () => {
    const doc = seedDocument(testConfig()).document;
    const base = { busy: 'idle', problem: null, unpublished: false, document: doc, savedDocument: doc } as unknown as Parameters<typeof statusText>[0];
    expect(typeof statusText(base)).toBe('string');
    expect(statusText({ ...base, savedDocument: null })).toBe('Unsaved changes');
    expect(formatWhen('not a date', Date.now())).toBe('not a date');
  });
});
