import { describe, expect, it } from 'vitest';
import {
  SCHEMA_VERSION,
  canPlace,
  cloneNode,
  createEmptyDocument,
  createId,
  createNode,
  duplicateNode,
  findNode,
  getArea,
  insertNode,
  instantiateTemplate,
  moveNode,
  normalizeDocument,
  removeNode,
  setStyleValue,
  updateNode,
  updateNodeProps,
  updateOverride,
  validateDocument,
  walkDocument,
  type LoomNode,
} from '@mimicak/pageloom-core';
import { config, deepFreeze, ids, n, sampleDocument } from './helpers';

describe('ids and documents', () => {
  it('creates unique, CSS-safe ids that start with a letter', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const id = createId();
      expect(id).toMatch(/^[a-z][a-z0-9]{9}$/);
      seen.add(id);
    }
    expect(seen.size).toBe(2000);
  });

  it('creates an empty document', () => {
    expect(createEmptyDocument('about/team', 'Team')).toEqual({
      schemaVersion: SCHEMA_VERSION,
      key: 'about/team',
      title: 'Team',
      root: [],
      regions: {},
      overrides: {},
      settings: {},
    });
    expect('title' in createEmptyDocument('x')).toBe(false);
  });

  it('normalises anything into a document without throwing', () => {
    for (const input of [null, undefined, 42, 'not json', [], {}]) {
      expect(normalizeDocument(input, 'k')).toEqual(createEmptyDocument('k'));
    }
    expect(normalizeDocument({ key: 'stored' }).key).toBe('stored');
    expect(normalizeDocument({ key: 'stored' }, 'given').key).toBe('given');
    expect(normalizeDocument('{"key":"json","root":[{"id":"a","type":"heading","props":{}}]}').root).toHaveLength(1);
  });

  it('repairs nodes: missing props and ids, duplicate ids, junk entries, unknown types kept', () => {
    const document = normalizeDocument({
      key: 'k',
      root: [
        { id: 'a', type: 'mystery-widget' },
        { id: 'a', type: 'heading', props: { text: 'dup' } },
        { type: 'container', children: [null, 'x', { type: 'heading' }], slots: { extra: [{ id: 'e', type: 'heading' }] } },
        { id: 'no-type' },
        7,
      ],
      regions: { side: [{ id: 's', type: 'heading' }], bad: 'nope' },
      overrides: { hero: { props: { title: 'T' }, junk: 1 }, bad: 5 },
      settings: { title: 'T' },
    });
    expect(document.root).toHaveLength(3);
    expect(document.root[0]).toEqual({ id: 'a', type: 'mystery-widget', props: {} });
    expect(document.root[1]?.id).not.toBe('a');
    expect(document.root[2]?.children).toHaveLength(1);
    expect(document.root[2]?.slots?.extra?.[0]?.id).toBe('e');
    expect(document.regions).toEqual({ side: [{ id: 's', type: 'heading', props: {} }], bad: [] });
    expect(document.overrides).toEqual({ hero: { props: { title: 'T' } } });
    expect(validateDocument(document).filter((issue) => issue.level === 'error')).toEqual([]);
  });

  it('creates nodes from the widget definition', () => {
    const heading = createNode(config, 'heading', { props: { text: 'Mine' }, meta: { label: 'Top' } });
    expect(heading.props).toEqual({ text: 'Mine', tag: 'h3' });
    expect(heading.meta).toEqual({ label: 'Top' });
    expect(heading.children).toBeUndefined();

    const container = createNode(config, 'container');
    expect(container.children).toEqual([]);
    expect(container.style).toEqual({ base: { display: 'flex' } });
    expect(container.style).not.toBe(config.registry.get('container')?.defaultStyle);

    const card = createNode(config, 'card');
    expect(card.slots).toEqual({ header: [], footer: [] });

    const hero = createNode(config, 'hero');
    expect(hero.children?.map((child) => child.type)).toEqual(['heading', 'container']);
    expect(hero.children?.[0]?.props).toEqual({ text: 'Hello', tag: 'h3' });
    expect(new Set([hero.id, ...ids(hero.children)]).size).toBe(3);

    expect(createNode(config, 'hero', { children: [] }).children).toEqual([]);
    expect(createNode(config, 'not-registered', { props: { a: 1 } })).toMatchObject({ type: 'not-registered', props: { a: 1 } });
  });

  it('instantiates templates with fresh ids', () => {
    const template = { type: 'container', children: [{ type: 'heading', props: { text: 'A' } }] };
    const first = instantiateTemplate(config, template);
    const second = instantiateTemplate(config, template);
    expect(first.children?.[0]?.props.text).toBe('A');
    expect(first.id).not.toBe(second.id);
    expect(first.children?.[0]?.id).not.toBe(second.children?.[0]?.id);
  });

  it('clones deeply with fresh ids', () => {
    const original = sampleDocument().root[0] as LoomNode;
    original.props = { nested: { list: [1, 2] } };
    const copy = cloneNode(original);
    const collect = (node: LoomNode): string[] => [node.id, ...(node.children ?? []).flatMap(collect)];
    expect(collect(copy)).toHaveLength(4);
    expect(collect(copy).some((id) => collect(original).includes(id))).toBe(false);
    expect(copy.props).toEqual(original.props);
    expect(copy.props.nested).not.toBe(original.props.nested);
  });
});

describe('reading the tree', () => {
  it('returns areas', () => {
    const document = sampleDocument();
    expect(getArea(document, { kind: 'root' })).toBe(document.root);
    expect(getArea(document, { kind: 'region', regionId: 'side' })).toBe(document.regions.side);
    expect(getArea(document, { kind: 'region', regionId: 'missing' })).toEqual([]);
  });

  it('walks depth-first through root, slots and regions, and can stop', () => {
    const document = sampleDocument();
    const order: string[] = [];
    walkDocument(document, (node) => void order.push(node.id));
    expect(order).toEqual(['a', 'a1', 'a2', 'a2x', 'b', 'c', 'ch', 's1', 's2']);

    const partial: string[] = [];
    walkDocument(document, (node) => {
      partial.push(node.id);
      return node.id === 'a2' ? false : undefined;
    });
    expect(partial).toEqual(['a', 'a1', 'a2']);
  });

  it('finds nodes with their location', () => {
    const document = sampleDocument();
    const deep = findNode(document, 'a2x');
    expect(deep).toMatchObject({ area: { kind: 'root' }, slot: 'default', index: 0 });
    expect(deep?.parent?.id).toBe('a2');
    expect(ids(deep?.ancestors)).toEqual(['a', 'a2']);

    const top = findNode(document, 'b');
    expect(top).toMatchObject({ parent: null, index: 1, ancestors: [] });
    expect(top && 'slot' in top).toBe(false);

    expect(findNode(document, 'ch')).toMatchObject({ slot: 'header', index: 0 });
    expect(findNode(document, 's2')).toMatchObject({ area: { kind: 'region', regionId: 'side' }, index: 1 });
    expect(findNode(document, 'nope')).toBeNull();
  });

  it('checks placements', () => {
    const document = sampleDocument();
    document.root.push(n('l', 'list', { children: [] }), n('locked', 'container', { children: [n('inner', 'container', { children: [] })], meta: { locked: true } }), n('odd', 'not-registered', { children: [] }));
    const root = { area: { kind: 'root' as const }, index: 0 };

    expect(canPlace(config, document, 'heading', root)).toBe(true);
    expect(canPlace(config, document, 'heading', { area: { kind: 'region', regionId: 'new' }, index: 0 })).toBe(true);
    expect(canPlace(config, document, 'item', root)).toBe(false);
    expect(canPlace(config, document, 'heading', { ...root, index: -1 })).toBe(false);

    expect(canPlace(config, document, 'heading', { parentId: 'a', index: 0 })).toBe(true);
    expect(canPlace(config, document, 'heading', { parentId: 'a', slot: 'default', index: 99 })).toBe(true);
    expect(canPlace(config, document, 'heading', { parentId: 'missing', index: 0 })).toBe(false);
    expect(canPlace(config, document, 'heading', { parentId: 'b', index: 0 })).toBe(false);

    expect(canPlace(config, document, 'heading', { parentId: 'c', slot: 'header', index: 0 })).toBe(true);
    expect(canPlace(config, document, 'heading', { parentId: 'c', slot: 'nope', index: 0 })).toBe(false);
    expect(canPlace(config, document, 'heading', { parentId: 'c', index: 0 })).toBe(false);

    expect(canPlace(config, document, 'item', { parentId: 'l', index: 0 })).toBe(true);
    expect(canPlace(config, document, 'heading', { parentId: 'l', index: 0 })).toBe(false);
    expect(canPlace(config, document, 'item', { parentId: 'a', index: 0 })).toBe(false);

    expect(canPlace(config, document, 'heading', { parentId: 'locked', index: 0 })).toBe(false);
    expect(canPlace(config, document, 'heading', { parentId: 'inner', index: 0 })).toBe(false);

    expect(canPlace(config, document, 'heading', { parentId: 'odd', index: 0 })).toBe(true);
    expect(canPlace(config, document, 'heading', { parentId: 'odd', slot: 'x', index: 0 })).toBe(false);
    expect(canPlace(config, document, 'unregistered', { parentId: 'a', index: 0 })).toBe(true);
  });
});

describe('changing the tree', () => {
  it('never mutates its input', () => {
    const document = deepFreeze(sampleDocument());
    expect(() => {
      insertNode(document, n('x'), { parentId: 'a2', index: 0 });
      insertNode(document, n('x'), { area: { kind: 'region', regionId: 'new' }, index: 0 });
      moveNode(document, 'a2x', { area: { kind: 'root' }, index: 0 });
      moveNode(document, 'b', { parentId: 'c', slot: 'footer', index: 0 });
      removeNode(document, 'a1');
      duplicateNode(document, 'a');
      updateNodeProps(document, 'a2x', { text: 'x' });
      updateNode(document, 'a2x', { style: { base: { color: 'red' } }, meta: { label: 'L' } });
      updateOverride(document, 'hero', { props: { a: 1 } });
    }).not.toThrow();
  });

  it('inserts with structural sharing', () => {
    const document = sampleDocument();
    const next = insertNode(document, n('x'), { parentId: 'a2', index: 0 });
    expect(ids(findNode(next, 'a2')?.node.children)).toEqual(['x', 'a2x']);
    expect(next).not.toBe(document);
    expect(next.root).not.toBe(document.root);
    expect(next.root[0]).not.toBe(document.root[0]);
    // Untouched siblings, subtrees and regions keep their identity.
    expect(next.root[0]?.children?.[0]).toBe(document.root[0]?.children?.[0]);
    expect(next.root[1]).toBe(document.root[1]);
    expect(next.root[2]).toBe(document.root[2]);
    expect(next.regions).toBe(document.regions);
    expect(findNode(next, 'a2x')?.node).toBe(findNode(document, 'a2x')?.node);
  });

  it('inserts into areas and named slots, clamping the index', () => {
    const document = sampleDocument();
    expect(ids(insertNode(document, n('x'), { area: { kind: 'root' }, index: 1 }).root)).toEqual(['a', 'x', 'b', 'c']);
    expect(ids(insertNode(document, n('x'), { area: { kind: 'root' }, index: 99 }).root)).toEqual(['a', 'b', 'c', 'x']);
    expect(ids(insertNode(document, n('x'), { area: { kind: 'root' }, index: -5 }).root)).toEqual(['x', 'a', 'b', 'c']);

    const inRegion = insertNode(document, n('x'), { area: { kind: 'region', regionId: 'fresh' }, index: 0 });
    expect(ids(inRegion.regions.fresh)).toEqual(['x']);
    expect(inRegion.regions.side).toBe(document.regions.side);
    expect(inRegion.root).toBe(document.root);

    const inSlot = insertNode(document, n('x'), { parentId: 'c', slot: 'footer', index: 0 });
    expect(ids(findNode(inSlot, 'c')?.node.slots?.footer)).toEqual(['x']);
    expect(findNode(inSlot, 'c')?.node.slots?.header).toBe(document.root[2]?.slots?.header);

    const newList = insertNode(document, n('x'), { parentId: 'b', index: 0 });
    expect(ids(findNode(newList, 'b')?.node.children)).toEqual(['x']);

    expect(insertNode(document, n('x'), { parentId: 'missing', index: 0 })).toBe(document);
  });

  it('removes nodes', () => {
    const document = sampleDocument();
    const next = removeNode(document, 'a2');
    expect(ids(next.root[0]?.children)).toEqual(['a1']);
    expect(findNode(next, 'a2x')).toBeNull();
    expect(next.root[1]).toBe(document.root[1]);
    expect(ids(removeNode(document, 's1').regions.side)).toEqual(['s2']);
    expect(findNode(removeNode(document, 'ch'), 'c')?.node.slots?.header).toEqual([]);
    expect(removeNode(document, 'missing')).toBe(document);
  });

  it('moves between lists', () => {
    const document = sampleDocument();
    const toRoot = moveNode(document, 'a2x', { area: { kind: 'root' }, index: 1 });
    expect(ids(toRoot.root)).toEqual(['a', 'a2x', 'b', 'c']);
    expect(findNode(toRoot, 'a2')?.node.children).toEqual([]);
    expect(findNode(toRoot, 'a2x')?.node).toBe(findNode(document, 'a2x')?.node);

    const toSlot = moveNode(document, 'b', { parentId: 'c', slot: 'header', index: 1 });
    expect(ids(toSlot.root)).toEqual(['a', 'c']);
    expect(ids(findNode(toSlot, 'c')?.node.slots?.header)).toEqual(['ch', 'b']);

    const toRegion = moveNode(document, 'a', { area: { kind: 'region', regionId: 'side' }, index: 1 });
    expect(ids(toRegion.regions.side)).toEqual(['s1', 'a', 's2']);
    expect(ids(toRegion.root)).toEqual(['b', 'c']);
  });

  it('reorders inside one list using indexes of the list before the move', () => {
    const document = sampleDocument();
    const root = { kind: 'root' as const };
    expect(ids(moveNode(document, 'a', { area: root, index: 3 }).root)).toEqual(['b', 'c', 'a']);
    expect(ids(moveNode(document, 'a', { area: root, index: 2 }).root)).toEqual(['b', 'a', 'c']);
    expect(ids(moveNode(document, 'c', { area: root, index: 0 }).root)).toEqual(['c', 'a', 'b']);
    expect(ids(moveNode(document, 'c', { area: root, index: 1 }).root)).toEqual(['a', 'c', 'b']);
    // Dropping a node before or after itself changes nothing.
    expect(moveNode(document, 'b', { area: root, index: 1 })).toBe(document);
    expect(moveNode(document, 'b', { area: root, index: 2 })).toBe(document);
    expect(moveNode(document, 'a2', { parentId: 'a', index: 99 })).toBe(document);
    expect(ids(findNode(moveNode(document, 'a2', { parentId: 'a', index: 0 }), 'a')?.node.children)).toEqual(['a2', 'a1']);
  });

  it('refuses impossible moves', () => {
    const document = sampleDocument();
    expect(moveNode(document, 'a', { parentId: 'a', index: 0 })).toBe(document);
    expect(moveNode(document, 'a', { parentId: 'a2', index: 0 })).toBe(document);
    expect(moveNode(document, 'b', { parentId: 'missing', index: 0 })).toBe(document);
    expect(moveNode(document, 'missing', { area: { kind: 'root' }, index: 0 })).toBe(document);
  });

  it('duplicates right after the original', () => {
    const document = sampleDocument();
    const { document: next, newId } = duplicateNode(document, 'a');
    expect(ids(next.root)).toEqual(['a', newId, 'b', 'c']);
    const copy = findNode(next, newId)?.node;
    expect(copy?.children?.map((child) => child.type)).toEqual(['heading', 'container']);
    expect(copy?.children?.[0]?.id).not.toBe('a1');
    expect(validateDocument(next).filter((issue) => issue.code === 'duplicate_id')).toEqual([]);

    const inner = duplicateNode(document, 'a1');
    expect(ids(findNode(inner.document, 'a')?.node.children)).toEqual(['a1', inner.newId, 'a2']);
    expect(duplicateNode(document, 'missing')).toEqual({ document, newId: '' });
  });

  it('updates props by shallow merge', () => {
    const document = updateNodeProps(sampleDocument(), 'a2x', { text: 'Hi', level: 2 });
    const next = updateNodeProps(document, 'a2x', { text: 'Bye', level: undefined, extra: undefined });
    expect(findNode(next, 'a2x')?.node.props).toEqual({ text: 'Bye' });
    expect(next.root[1]).toBe(document.root[1]);
    expect(updateNodeProps(next, 'a2x', { text: 'Bye' })).toBe(next);
    expect(updateNodeProps(next, 'missing', { text: 'x' })).toBe(next);
  });

  it('replaces props, style and meta', () => {
    const document = sampleDocument();
    const style = { base: { color: 'red' } };
    const next = updateNode(document, 'b', { style, meta: { label: 'B' } });
    expect(findNode(next, 'b')?.node).toEqual({ id: 'b', type: 'heading', props: {}, style, meta: { label: 'B' } });
    expect(findNode(next, 'b')?.node.props).toBe(findNode(document, 'b')?.node.props);

    const cleared = updateNode(next, 'b', { style: undefined, props: { text: 'new' } });
    expect(findNode(cleared, 'b')?.node).toEqual({ id: 'b', type: 'heading', props: { text: 'new' }, meta: { label: 'B' } });
    expect(updateNode(next, 'b', { style })).toBe(next);
    expect(updateNode(next, 'b', {})).toBe(next);
  });

  it('merges and removes editable overrides', () => {
    const document = sampleDocument();
    const first = updateOverride(document, 'hero', { props: { title: 'A', sub: 'B' } });
    expect(first.overrides).toEqual({ hero: { props: { title: 'A', sub: 'B' } } });
    expect(first.root).toBe(document.root);

    const second = updateOverride(first, 'hero', { props: { sub: undefined, cta: 'Go' }, style: { base: { color: 'red' } } });
    expect(second.overrides.hero).toEqual({ props: { title: 'A', cta: 'Go' }, style: { base: { color: 'red' } } });
    expect(updateOverride(second, 'hero', { props: { title: 'A' } })).toBe(second);

    const third = updateOverride(second, 'hero', { style: undefined });
    expect(third.overrides.hero).toEqual({ props: { title: 'A', cta: 'Go' } });

    expect(updateOverride(third, 'hero', null).overrides).toEqual({});
    expect(updateOverride(document, 'hero', null)).toBe(document);
  });
});

describe('setStyleValue', () => {
  it('sets base, hover and breakpoint values', () => {
    let style = setStyleValue(undefined, 'base', 'color', 'red');
    style = setStyleValue(style, 'hover', 'color', 'blue');
    style = setStyleValue(style, 'tablet', 'fontSize', 14);
    style = setStyleValue(style, 'mobile', 'fontSize', 12);
    expect(style).toEqual({
      base: { color: 'red' },
      hover: { color: 'blue' },
      responsive: { tablet: { fontSize: 14 }, mobile: { fontSize: 12 } },
    });
  });

  it('removes values and cleans up empty groups', () => {
    const start = { base: { color: 'red', margin: 0 }, responsive: { tablet: { fontSize: 14 } } };
    expect(setStyleValue(start, 'base', 'color', undefined)).toEqual({ base: { margin: 0 }, responsive: start.responsive });
    expect(setStyleValue(start, 'tablet', 'fontSize', '')).toEqual({ base: start.base });
    expect(setStyleValue({ hover: { color: 'red' } }, 'hover', 'color', undefined)).toEqual({});
    expect(setStyleValue(undefined, 'base', 'color', undefined)).toEqual({});
  });

  it('does not mutate and returns the same object when nothing changes', () => {
    const start = deepFreeze({ base: { color: 'red' }, responsive: { tablet: { fontSize: 14 } } });
    expect(setStyleValue(start, 'base', 'color', 'red')).toBe(start);
    expect(setStyleValue(start, 'mobile', 'color', undefined)).toBe(start);
    const next = setStyleValue(start, 'base', 'color', 'blue');
    expect(next.responsive).toBe(start.responsive);
    expect(start.base.color).toBe('red');
  });
});

describe('validateDocument', () => {
  it('accepts a sound document', () => {
    expect(validateDocument(sampleDocument())).toEqual([]);
    expect(validateDocument(sampleDocument(), config)).toEqual([]);
  });

  it('reports structural errors', () => {
    const document = sampleDocument();
    document.root.push(n('a1'), { id: '', type: 'heading', props: {} }, { id: 'q', type: '', props: {} });
    const codes = validateDocument(document).map((issue) => `${issue.level}:${issue.code}`);
    expect(codes).toEqual(['error:duplicate_id', 'error:invalid_node', 'error:invalid_node']);
    expect(validateDocument(null as never)[0]).toMatchObject({ level: 'error', code: 'invalid_document' });
    expect(validateDocument({} as never).every((issue) => issue.level === 'error')).toBe(true);
  });

  it('reports registry and breakpoint warnings when given a config', () => {
    const document = createEmptyDocument('k');
    document.schemaVersion = SCHEMA_VERSION + 1;
    document.root = [
      n('u', 'unknown-thing'),
      n('h', 'heading', { children: [n('h1')] }),
      n('c', 'card', { slots: { bogus: [n('c1')] } }),
      n('l', 'list', { children: [n('l1')] }),
      n('i', 'item'),
      n('s', 'heading', { style: { responsive: { watch: { color: 'red' } } }, meta: { hiddenOn: ['tv'] } }),
    ];
    const issues = validateDocument(document, config);
    expect(issues.every((issue) => issue.level === 'warning')).toBe(true);
    expect(issues.map((issue) => `${issue.code}:${issue.nodeId ?? ''}`)).toEqual([
      'newer_schema:',
      'unknown_widget:u',
      'not_a_container:h',
      'unknown_slot:c',
      'child_not_allowed:l1',
      'parent_not_allowed:i',
      'unknown_breakpoint:s',
      'unknown_breakpoint:s',
    ]);
  });
});
