import { createEmptyDocument, defineLoom, type LoomDocument, type LoomNode } from '@mimicak/pageloom-core';

export const config = defineLoom({
  widgets: [
    {
      type: 'container',
      title: 'Container',
      component: null,
      container: true,
      defaultStyle: { base: { display: 'flex' } },
    },
    {
      type: 'heading',
      title: 'Heading',
      component: null,
      controls: {
        text: { type: 'text', default: 'Heading', inline: true },
        tag: { type: 'select', default: 'h2' },
        link: { type: 'link' },
      },
      defaultProps: { tag: 'h3' },
    },
    { type: 'card', title: 'Card', component: null, slots: ['header', 'footer'] },
    { type: 'list', title: 'List', component: null, container: true, allowedChildren: ['item'] },
    { type: 'item', title: 'Item', component: null, allowedParents: ['list'] },
    {
      type: 'hero',
      title: 'Hero',
      component: null,
      container: true,
      defaultChildren: [{ type: 'heading', props: { text: 'Hello' } }, { type: 'container' }],
    },
  ],
});

export const n = (id: string, type = 'heading', extra: Partial<LoomNode> = {}): LoomNode => ({
  id,
  type,
  props: {},
  ...extra,
});

/**
 * root:    a(container)[ a1, a2(container)[ a2x ] ], b, c(card){ header:[ch], footer:[] }
 * regions: side:[ s1, s2 ]
 */
export function sampleDocument(): LoomDocument {
  const document = createEmptyDocument('home', 'Home');
  document.root = [
    n('a', 'container', { children: [n('a1'), n('a2', 'container', { children: [n('a2x')] })] }),
    n('b'),
    n('c', 'card', { slots: { header: [n('ch')], footer: [] } }),
  ];
  document.regions = { side: [n('s1'), n('s2')] };
  return document;
}

export const ids = (nodes: LoomNode[] | undefined): string[] => (nodes ?? []).map((node) => node.id);

/** Recursively freezes a value so any mutation throws in strict mode. */
export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
