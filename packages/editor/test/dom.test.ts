// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { defineLoom, type Placement } from '@mimicak/pageloom-core';
import {
  attrSelector,
  canvasAttrs,
  elementFor,
  emptyValue,
  placementFromEmpty,
  resolveDrop,
  targetFromElement,
  type DropContext,
} from '../src/dom';
import { loadedStore, type Loaded } from './helpers';

const attrs = canvasAttrs({ classPrefix: 'lm' });

/** Gives every element with a `data-box="left,top,width,height"` attribute that rectangle. */
function installLayout(doc: Document) {
  const boxOf = (element: Element) => {
    const [left = 0, top = 0, width = 0, height = 0] = (element.getAttribute('data-box') ?? '').split(',').map(Number);
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) };
  };
  for (const element of Array.from(doc.querySelectorAll('[data-box]'))) {
    element.getBoundingClientRect = () => boxOf(element) as DOMRect;
  }
  // The deepest element whose box contains the point, like a browser's hit test.
  doc.elementFromPoint = (x: number, y: number) => {
    let hit: Element | null = null;
    for (const element of Array.from(doc.querySelectorAll('[data-box]'))) {
      const box = boxOf(element);
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) hit = element;
    }
    return hit ?? doc.body;
  };
}

describe('attribute names', () => {
  it('builds every attribute from the configured prefix', () => {
    expect(canvasAttrs(defineLoom({ classPrefix: 'acme' }))).toEqual({
      id: 'data-acme-id',
      root: 'data-acme-root',
      region: 'data-acme-region',
      editable: 'data-acme-editable',
      empty: 'data-acme-empty',
      inline: 'data-acme-inline',
    });
    expect(attrs.id).toBe('data-lm-id');
  });

  it('escapes attribute values in selectors', () => {
    expect(attrSelector('data-x')).toBe('[data-x]');
    expect(attrSelector('data-x', 'a"b\\c')).toBe('[data-x="a\\"b\\\\c"]');
    document.body.innerHTML = '<p data-lm-editable=\'hero "title"\'></p>';
    expect(elementFor(document, attrs, { kind: 'editable', id: 'hero "title"' })).toBe(document.querySelector('p'));
  });
});

describe('finding targets', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div data-lm-root="home">
        <section data-lm-id="s1"><h2 data-lm-id="h1"><span data-lm-inline="text">Hi</span></h2></section>
      </div>
      <header data-lm-editable="hero"><b>Title</b></header>
      <footer>plain</footer>`;
  });

  it('resolves an element to the nearest node or editable', () => {
    expect(targetFromElement(document.querySelector('span'), attrs)?.selection).toEqual({ kind: 'node', id: 'h1' });
    expect(targetFromElement(document.querySelector('section'), attrs)?.selection).toEqual({ kind: 'node', id: 's1' });
    expect(targetFromElement(document.querySelector('b'), attrs)?.selection).toEqual({ kind: 'editable', id: 'hero' });
    expect(targetFromElement(document.querySelector('footer'), attrs)).toBeNull();
    expect(targetFromElement(null, attrs)).toBeNull();
  });

  it('finds the element of a selection', () => {
    expect(elementFor(document, attrs, { kind: 'node', id: 'h1' })?.tagName).toBe('H2');
    expect(elementFor(document, attrs, { kind: 'editable', id: 'hero' })?.tagName).toBe('HEADER');
    expect(elementFor(document, attrs, { kind: 'node', id: 'missing' })).toBeNull();
    expect(elementFor(document, attrs, null)).toBeNull();
    expect(elementFor(null, attrs, { kind: 'node', id: 'h1' })).toBeNull();
  });
});

describe('empty placeholders', () => {
  it('parses the placeholder value into a placement and back', () => {
    const cases: Array<[string, Placement]> = [
      ['root', { area: { kind: 'root' }, index: 0 }],
      ['region:side/bar', { area: { kind: 'region', regionId: 'side/bar' }, index: 0 }],
      ['n1:default', { parentId: 'n1', slot: undefined, index: 0 }],
      ['n1:left', { parentId: 'n1', slot: 'left', index: 0 }],
    ];
    for (const [value, placement] of cases) {
      expect(placementFromEmpty(value)).toEqual(placement);
      expect(emptyValue(placement)).toBe(value);
    }
    expect(placementFromEmpty('')).toBeNull();
  });
});

describe('resolveDrop', () => {
  let loaded: Loaded;
  let emptySection: string;
  let columns: string;

  const context = (overrides: Partial<DropContext> = {}): DropContext => ({
    attrs,
    config: loaded.config,
    document: loaded.store.getState().document,
    accepts: (placement) => loaded.store.canPlaceAt('heading', placement),
    ...overrides,
  });

  beforeEach(async () => {
    loaded = await loadedStore();
    const { store, ids } = loaded;
    emptySection = store.insertWidget('section', { area: { kind: 'root' }, index: 2 })!;
    columns = store.insertWidget('columns', { area: { kind: 'root' }, index: 3 })!;
    store.registerRegion({ id: 'side' });
    // Page: section (column of 3 headings), text, an empty section, columns with two empty slots, and a region.
    document.body.innerHTML = `
      <div data-lm-root="home" data-box="0,0,800,700">
        <section data-lm-id="${ids.section}" data-box="0,0,800,300">
          <div class="inner" data-box="0,0,800,300">
            <h2 data-lm-id="${ids.h1}" data-box="20,20,760,80"></h2>
            <h2 data-lm-id="${ids.h2}" data-box="20,110,760,80"></h2>
            <h2 data-lm-id="${ids.h3}" data-box="20,200,760,80"></h2>
          </div>
        </section>
        <div data-lm-id="${ids.text}" data-box="0,300,800,100"></div>
        <section data-lm-id="${emptySection}" data-box="0,400,800,100">
          <div data-lm-empty="${emptySection}:default" data-box="10,410,780,80"></div>
        </section>
        <div data-lm-id="${columns}" data-box="0,500,800,100">
          <div class="left" data-box="0,500,400,100"><div data-lm-empty="${columns}:left" data-box="10,510,380,80"></div></div>
          <div class="right" data-box="400,500,400,100"><div data-lm-empty="${columns}:right" data-box="410,510,380,80"></div></div>
        </div>
      </div>
      <aside data-lm-region="side" data-box="0,720,800,80">
        <div data-lm-empty="region:side" data-box="0,720,800,80"></div>
      </aside>`;
    installLayout(document);
  });

  it('drops between siblings by their vertical middles', () => {
    const { ids } = loaded;
    expect(resolveDrop(document, { x: 400, y: 40 }, context())?.placement).toEqual({ parentId: ids.section, slot: undefined, index: 0 });
    const between = resolveDrop(document, { x: 400, y: 90 }, context());
    expect(between?.placement).toEqual({ parentId: ids.section, slot: undefined, index: 1 });
    expect(between?.line).toMatchObject({ top: 104, height: 2 });
    expect(between?.highlight).toEqual({ left: 0, top: 0, width: 800, height: 300 });
    expect(resolveDrop(document, { x: 400, y: 270 }, context())?.placement).toMatchObject({ parentId: ids.section, index: 3 });
  });

  it('drops into a container from its padding, and next to it from its outer band', () => {
    const { ids } = loaded;
    // Left padding of the section, well inside vertically: into the section.
    expect(resolveDrop(document, { x: 8, y: 150 }, context())?.placement).toMatchObject({ parentId: ids.section, index: 2 });
    // Top band of the section: before the section, on the page.
    expect(resolveDrop(document, { x: 8, y: 4 }, context())?.placement).toEqual({ area: { kind: 'root' }, index: 0 });
    // Bottom band: after the section.
    expect(resolveDrop(document, { x: 8, y: 296 }, context())?.placement).toEqual({ area: { kind: 'root' }, index: 1 });
  });

  it('drops next to a node that cannot contain anything', () => {
    expect(resolveDrop(document, { x: 400, y: 320 }, context())?.placement).toEqual({ area: { kind: 'root' }, index: 1 });
    expect(resolveDrop(document, { x: 400, y: 380 }, context())?.placement).toEqual({ area: { kind: 'root' }, index: 2 });
  });

  it('targets empty placeholders: default slot, named slots and regions', () => {
    const empty = resolveDrop(document, { x: 400, y: 450 }, context());
    expect(empty?.placement).toEqual({ parentId: emptySection, slot: undefined, index: 0 });
    expect(empty?.line).toBeNull();
    expect(empty?.highlight).toEqual({ left: 10, top: 410, width: 780, height: 80 });
    expect(resolveDrop(document, { x: 100, y: 550 }, context())?.placement).toEqual({ parentId: columns, slot: 'left', index: 0 });
    expect(resolveDrop(document, { x: 600, y: 550 }, context())?.placement).toEqual({ parentId: columns, slot: 'right', index: 0 });
    expect(resolveDrop(document, { x: 400, y: 760 }, context())?.placement).toEqual({
      area: { kind: 'region', regionId: 'side' },
      index: 0,
    });
  });

  it('skips places that do not accept the dragged widget and tries the next one out', () => {
    const { store } = loaded;
    // A list item is only allowed in a list: nothing on this page takes it.
    const refuses = context({ accepts: (placement) => store.canPlaceAt('list-item', placement) });
    expect(resolveDrop(document, { x: 400, y: 90 }, refuses)).toBeNull();
    expect(resolveDrop(document, { x: 400, y: 450 }, refuses)).toBeNull();
    // Something refused inside the section still lands next to it.
    const onlyTopLevel = context({ accepts: (placement) => 'area' in placement });
    expect(resolveDrop(document, { x: 400, y: 90 }, onlyTopLevel)?.placement).toEqual({ area: { kind: 'root' }, index: 0 });
  });

  it('when moving: offers no drop on the dragged node itself and only real moves elsewhere', () => {
    const { store, ids } = loaded;
    const moving = (id: string) => context({ draggedId: id, accepts: (placement) => store.canMoveTo(id, placement) });
    expect(resolveDrop(document, { x: 400, y: 150 }, moving(ids.h2))).toBeNull();
    // h2 dropped on the lower half of h3: after h3.
    expect(resolveDrop(document, { x: 400, y: 260 }, moving(ids.h2))?.placement).toMatchObject({ parentId: ids.section, index: 3 });
    // h1 dropped on the upper half of h2 would not move it: the next candidate (around the section) is not offered either
    // inside the section, so the result is a move out of it or nothing, never a no-op.
    const result = resolveDrop(document, { x: 400, y: 120 }, moving(ids.h1));
    if (result) expect(store.canMoveTo(ids.h1, result.placement)).toBe(true);
    // A section cannot be dropped into itself.
    expect(resolveDrop(document, { x: 400, y: 150 }, moving(ids.section))).toBeNull();
  });

  it('lays out a row container by horizontal middles', () => {
    const { ids } = loaded;
    const inner = document.querySelector('.inner')!;
    const boxes = ['20,20,240,260', '270,20,240,260', '520,20,240,260'];
    Array.from(inner.children).forEach((child, index) => child.setAttribute('data-box', boxes[index]!));
    installLayout(document);
    const drop = resolveDrop(document, { x: 300, y: 150 }, context());
    expect(drop?.placement).toMatchObject({ parentId: ids.section, index: 1 });
    expect(drop?.line).toMatchObject({ left: 264, width: 2, top: 20, height: 260 });
    expect(resolveDrop(document, { x: 700, y: 150 }, context())?.placement).toMatchObject({ index: 3 });
  });

  it('ignores hidden (zero-size) siblings when measuring but keeps document indexes', () => {
    const { ids } = loaded;
    document.querySelector(attrSelector(attrs.id, ids.h1))!.setAttribute('data-box', '0,0,0,0');
    installLayout(document);
    // Above the middle of h2, the first visible child: insert before h2, which is index 1 in the document.
    expect(resolveDrop(document, { x: 400, y: 120 }, context())?.placement).toMatchObject({ parentId: ids.section, index: 1 });
  });

  it('falls back to the nearest area when the pointer is over none', () => {
    document.querySelector('[data-lm-root]')!.setAttribute('data-box', '0,0,800,600');
    installLayout(document);
    // In the gap between the page (ends at 600) and the region (starts at 720): nothing under the pointer.
    const drop = resolveDrop(document, { x: 400, y: 640 }, context());
    expect(drop?.placement).toEqual({ area: { kind: 'root' }, index: 4 });
  });
});
