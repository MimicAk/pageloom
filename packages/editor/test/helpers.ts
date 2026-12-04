import {
  createEmptyDocument,
  createMemoryDataSource,
  createNode,
  defineLoom,
  insertNode,
  type LoomConfig,
  type LoomDataSource,
  type LoomDocument,
} from '@mimicak/pageloom-core';
import { createEditorStore, type EditorStore } from '../src/store';

export function testConfig(): LoomConfig {
  return defineLoom({
    widgets: [
      { type: 'section', title: 'Section', category: 'layout', icon: 'square', component: null, container: true },
      { type: 'columns', title: 'Columns', category: 'layout', component: null, slots: ['left', 'right'] },
      {
        type: 'heading',
        title: 'Heading',
        category: 'basic',
        keywords: ['title'],
        component: null,
        controls: {
          text: { type: 'text', label: 'Text', default: 'Hello', inline: true },
          level: {
            type: 'select',
            label: 'Level',
            default: 'h2',
            options: [
              { label: 'H1', value: 'h1' },
              { label: 'H2', value: 'h2' },
            ],
          },
          showLink: { type: 'toggle', label: 'Has a link' },
          link: { type: 'link', label: 'Link', when: { field: 'showLink', truthy: true } },
        },
      },
      { type: 'text', title: 'Text', component: null, controls: { html: { type: 'richtext', inline: true } } },
      { type: 'list', title: 'List', component: null, container: true, allowedChildren: ['list-item'] },
      { type: 'list-item', title: 'List item', component: null, allowedParents: ['list'] },
      { type: 'app/card', title: 'Product card', component: null, propsMode: 'spread' },
      { type: 'secret', title: 'Secret', component: null, hidden: true },
    ],
    tokens: { colors: [{ id: 'brand', label: 'Brand', value: '#0f766e' }] },
  });
}

export interface Seed {
  document: LoomDocument;
  ids: { section: string; h1: string; h2: string; h3: string; text: string };
}

/** root: section[h1, h2, h3], text */
export function seedDocument(config: LoomConfig, key = 'home'): Seed {
  const section = createNode(config, 'section');
  const h1 = createNode(config, 'heading', { props: { text: 'One' } });
  const h2 = createNode(config, 'heading', { props: { text: 'Two' } });
  const h3 = createNode(config, 'heading', { props: { text: 'Three' } });
  const text = createNode(config, 'text');
  let document = createEmptyDocument(key, 'Home');
  document = insertNode(document, section, { area: { kind: 'root' }, index: 0 });
  document = insertNode(document, text, { area: { kind: 'root' }, index: 1 });
  document = insertNode(document, h1, { parentId: section.id, index: 0 });
  document = insertNode(document, h2, { parentId: section.id, index: 1 });
  document = insertNode(document, h3, { parentId: section.id, index: 2 });
  return { document, ids: { section: section.id, h1: h1.id, h2: h2.id, h3: h3.id, text: text.id } };
}

export interface Loaded extends Seed {
  config: LoomConfig;
  dataSource: LoomDataSource;
  store: EditorStore;
}

/** A store loaded with the seed document from an in-memory data source. */
export async function loadedStore(): Promise<Loaded> {
  const config = testConfig();
  const seed = seedDocument(config);
  const dataSource = createMemoryDataSource([seed.document]);
  const store = createEditorStore({ config, dataSource, pageKey: 'home' });
  await store.load();
  return { ...seed, config, dataSource, store };
}

export const rootIds = (store: EditorStore): string[] => store.getState().document.root.map((node) => node.id);

export function childIds(store: EditorStore, parentId: string, slot?: string): string[] {
  const visit = (nodes: LoomDocument['root']): string[] | null => {
    for (const node of nodes) {
      if (node.id === parentId) return ((slot ? node.slots?.[slot] : node.children) ?? []).map((child) => child.id);
      const lists = [node.children ?? [], ...Object.values(node.slots ?? {})];
      for (const list of lists) {
        const found = visit(list);
        if (found) return found;
      }
    }
    return null;
  };
  const state = store.getState();
  return visit([...state.document.root, ...Object.values(state.document.regions).flat()]) ?? [];
}
