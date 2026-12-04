// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { createNode, defineLoom, normalizeControls, type LoomNode } from '@mimicak/pageloom-core';
import { LoomPage, builtinCategories, builtinWidgets, getBaseCss, resolveIcon } from '../src/index';
import * as api from '../src/index';
import { renderDocument } from '../src/server';
import { Providers, installBridge, makeConfig, makeDocument, type FakeBridge } from './helpers';

let fake: FakeBridge | null = null;

afterEach(() => {
  cleanup();
  fake?.uninstall();
  fake = null;
  vi.restoreAllMocks();
});

const FIRST_SET = [
  'container', 'grid', 'heading', 'text', 'image', 'button', 'spacer', 'divider', 'video', 'icon', 'icon-box',
  'html', 'tabs', 'accordion', 'gallery', 'carousel', 'testimonial', 'counter', 'progress', 'alert',
  'social-icons', 'form', 'nav-menu',
];

const ADDED = [
  'columns', 'section', 'icon-list', 'image-box', 'star-rating', 'price-table', 'price-list', 'flip-box',
  'call-to-action', 'countdown', 'animated-headline', 'toggle', 'blockquote', 'table', 'timeline', 'team-member',
  'logo-strip', 'hotspot', 'image-compare', 'steps', 'stats', 'badge', 'card', 'map', 'embed', 'audio', 'modal',
  'off-canvas', 'table-of-contents', 'breadcrumbs', 'search-form', 'share-buttons', 'code-block', 'back-to-top',
  'anchor', 'newsletter', 'faq', 'marquee', 'tooltip-text', 'read-more',
];

const ALL = [...FIRST_SET, ...ADDED];
const KNOWN_CATEGORIES = ['layout', 'basic', 'media', 'interactive', 'custom', ...builtinCategories.map((c) => c.id)];

function camel(type: string): string {
  return type.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
}

/** One node of every widget, each created the way the editor creates it (defaults and default children). */
function everyNode(): { nodes: LoomNode[]; ids: Map<string, string> } {
  const config = makeConfig();
  const ids = new Map<string, string>();
  const nodes = ALL.map((type) => {
    const node = createNode(config, type);
    node.id = `w-${type}`;
    ids.set(type, node.id);
    return node;
  });
  return { nodes, ids };
}

describe('the built-in widget set', () => {
  it('has the 23 first widgets and the 40 added ones, each once', () => {
    const types = builtinWidgets.map((widget) => widget.type);
    expect(ADDED).toHaveLength(40);
    expect([...types].sort()).toEqual([...ALL].sort());
    expect(new Set(types).size).toBe(types.length);
  });

  it('exports every widget by name', () => {
    const exported = api as unknown as Record<string, { type?: string }>;
    for (const type of ALL) {
      expect(exported[camel(type)]?.type, `export "${camel(type)}"`).toBe(type);
    }
  });

  it('gives every widget a title, an icon that exists, keywords, a known category and a controls schema', () => {
    for (const widget of builtinWidgets) {
      expect(widget.propsMode, widget.type).toBe('node');
      expect(widget.title, widget.type).toBeTruthy();
      expect(resolveIcon(widget.icon), `${widget.type} icon "${widget.icon}"`).toBeTruthy();
      expect(widget.keywords?.length, `${widget.type} keywords`).toBeGreaterThan(0);
      expect(KNOWN_CATEGORIES, `${widget.type} category "${widget.category}"`).toContain(widget.category);
      const sections = normalizeControls(widget.controls);
      expect(sections.length, `${widget.type} controls`).toBeGreaterThan(0);
      for (const section of sections) {
        for (const [name, field] of Object.entries(section.fields)) {
          expect(field.type, `${widget.type}.${name} type`).toBeTruthy();
          expect(field.label, `${widget.type}.${name} label`).toBeTruthy();
          if (field.type === 'select') expect(field.options?.length, `${widget.type}.${name} options`).toBeGreaterThan(0);
          if (field.type === 'repeater') expect(field.fields, `${widget.type}.${name} fields`).toBeTruthy();
        }
      }
    }
  });

  it('only stores default props that a control can edit', () => {
    for (const widget of builtinWidgets) {
      const names = new Set(normalizeControls(widget.controls).flatMap((section) => Object.keys(section.fields)));
      for (const prop of Object.keys(widget.defaultProps ?? {})) {
        expect(names.has(prop), `${widget.type}: default prop "${prop}" has no control`).toBe(true);
      }
    }
  });

  it('marks top-level text props of the added widgets as inline-editable where they are shown as text', () => {
    const expectInline: Record<string, string[]> = {
      card: ['title', 'text'],
      'image-box': ['title', 'text'],
      blockquote: ['quote', 'author'],
      badge: ['text'],
      'price-table': ['title', 'price'],
      'call-to-action': ['title', 'text', 'primaryText'],
      'flip-box': ['title', 'backTitle'],
      'team-member': ['name', 'role'],
      'tooltip-text': ['text'],
      'read-more': ['html'],
      modal: ['title', 'triggerText'],
      'off-canvas': ['title', 'triggerText'],
      'table-of-contents': ['title'],
      newsletter: ['buttonLabel'],
      'animated-headline': ['before', 'after'],
    };
    for (const [type, props] of Object.entries(expectInline)) {
      const widget = builtinWidgets.find((candidate) => candidate.type === type)!;
      const fields = Object.assign({}, ...normalizeControls(widget.controls).map((section) => section.fields));
      for (const prop of props) expect(fields[prop]?.inline, `${type}.${prop}`).toBe(true);
    }
  });

  it('names the three extra palette categories, and defineLoom accepts them', () => {
    expect(builtinCategories.map((category) => category.id)).toEqual(['content', 'marketing', 'navigation']);
    const config = defineLoom({ widgets: builtinWidgets, categories: builtinCategories });
    expect(config.categories.find((category) => category.id === 'marketing')?.title).toBe('Marketing');
    const used = new Set(builtinWidgets.map((widget) => widget.category));
    for (const category of builtinCategories) expect(used.has(category.id), category.id).toBe(true);
  });
});

describe('rendering every widget from its defaults', () => {
  it('view mode: no errors, and every node root carries data-lm-id and its widget class', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { nodes, ids } = everyNode();
    const { container } = render(
      <Providers config={makeConfig()}>
        <LoomPage pageKey="p" document={makeDocument('p', { root: nodes })} />
      </Providers>,
    );
    for (const type of ALL) {
      const root = container.querySelector(`[data-lm-id="${ids.get(type)}"]`);
      expect(root, type).toBeTruthy();
      expect(root!.className, type).toContain(`lm-w-${type}`);
      expect(root!.className, type).toContain(`lm-n-w-${type}`);
    }
    expect(container.querySelector('.lm-error')).toBeNull();
    expect(container.querySelector('.lm-missing')).toBeNull();
    // Nothing is marked for inline editing or as an empty slot outside the editor.
    expect(container.querySelector('[data-lm-inline]')).toBeNull();
    expect(container.querySelector('[data-lm-empty]')).toBeNull();
    expect(errors).not.toHaveBeenCalled();
  });

  it('server: every widget renders to static markup with its data-lm-id, without touching the DOM', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { nodes, ids } = everyNode();
    const { html, css } = renderDocument(makeDocument('p', { root: nodes }), makeConfig());
    for (const type of ALL) expect(html, type).toContain(`data-lm-id="${ids.get(type)}"`);
    expect(html).not.toContain('data-lm-empty');
    expect(html).not.toContain('data-lm-inline');
    expect(css).toContain('.lm-w-countdown');
    expect(errors).not.toHaveBeenCalled();
  });

  it('edit mode: no errors, every node root carries data-lm-id, and no widget failed', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { nodes, ids } = everyNode();
    const document = makeDocument('p', { root: nodes });
    fake = installBridge(document);
    const { container } = render(
      <Providers config={makeConfig()}>
        <LoomPage pageKey="p" />
      </Providers>,
    );
    for (const type of ALL) {
      const root = container.querySelector(`[data-lm-id="${ids.get(type)}"]`);
      expect(root, type).toBeTruthy();
      expect(root!.className, type).toContain(`lm-w-${type}`);
    }
    expect(container.querySelector('.lm-error')).toBeNull();
    expect(container.querySelector('.lm-missing')).toBeNull();
    expect(container.querySelector('[data-lm-inline]')).toBeTruthy();
    expect(errors).not.toHaveBeenCalled();
  });

  it('edit mode: an empty container widget renders exactly one placeholder in its slot element', () => {
    const containers = builtinWidgets.filter((widget) => widget.container).map((widget) => widget.type);
    expect(containers.sort()).toEqual(['card', 'columns', 'container', 'grid', 'modal', 'off-canvas', 'section']);
    const nodes: LoomNode[] = containers.map((type) => ({ id: `c-${type}`, type, props: {}, children: [] }));
    fake = installBridge(makeDocument('p', { root: nodes }));
    const { container } = render(
      <Providers config={makeConfig()}>
        <LoomPage pageKey="p" />
      </Providers>,
    );
    for (const type of containers) {
      const placeholders = container.querySelectorAll(`[data-lm-empty="c-${type}:default"]`);
      expect(placeholders.length, type).toBe(1);
      const slot = placeholders[0]!.parentElement!;
      expect(slot.children.length, `${type}: the placeholder is the slot's only child`).toBe(1);
      expect(container.querySelector(`[data-lm-id="c-${type}"]`)!.contains(slot), type).toBe(true);
    }
  });

  it('edit mode: the children of a container widget are direct children of one element, in order', () => {
    const containers = builtinWidgets.filter((widget) => widget.container).map((widget) => widget.type);
    const nodes: LoomNode[] = containers.map((type) => ({
      id: `c-${type}`,
      type,
      props: {},
      children: [
        { id: `${type}-a`, type: 'spacer', props: {} },
        { id: `${type}-b`, type: 'divider', props: {} },
      ],
    }));
    fake = installBridge(makeDocument('p', { root: nodes }));
    const { container } = render(
      <Providers config={makeConfig()}>
        <LoomPage pageKey="p" />
      </Providers>,
    );
    for (const type of containers) {
      const first = container.querySelector(`[data-lm-id="${type}-a"]`)!;
      const second = container.querySelector(`[data-lm-id="${type}-b"]`)!;
      expect(first, type).toBeTruthy();
      expect(first.parentElement, type).toBe(second.parentElement);
      expect([...first.parentElement!.children], type).toEqual([first, second]);
    }
  });
});

describe('base stylesheet', () => {
  it('has rules for every added widget, all without specificity', () => {
    const css = getBaseCss(makeConfig());
    for (const type of ADDED) expect(css, type).toContain(`.lm-w-${type}`);
    for (const line of css.split('\n')) {
      const rule = line.replace(/^@media[^{]+\{/, '');
      if (!rule || rule.startsWith('@keyframes') || rule.startsWith('@media')) continue;
      expect(rule.startsWith(':where('), line.slice(0, 80)).toBe(true);
    }
    // No selector part sits outside :where() except pseudo-elements and child combinators.
    expect(css).not.toMatch(/\}\s*\.lm-/);
  });

  it('follows the configured prefix and breakpoints', () => {
    const css = getBaseCss(
      defineLoom({
        classPrefix: 'acme',
        breakpoints: [
          { id: 'desktop', label: 'Desktop', previewWidth: 1200 },
          { id: 'small', label: 'Small', maxWidth: 500, previewWidth: 400 },
        ],
      }),
    );
    expect(css).not.toMatch(/\blm-/);
    expect(css).toContain('.acme-w-columns--stack-small');
    expect(css).toContain('@media (max-width:500px)');
    expect(css).toContain('@media (min-width:501px)');
    expect(css).toContain('@keyframes acme-scroll-x');
  });

  it('stops animation and transitions for people who prefer reduced motion', () => {
    const css = getBaseCss(makeConfig());
    const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion:reduce)'));
    for (const part of ['marquee__track', 'logo-strip__track', 'flip-box__inner', 'animated-headline__word', 'modal__panel', 'off-canvas__panel']) {
      expect(reduced, part).toContain(part);
    }
  });
});
