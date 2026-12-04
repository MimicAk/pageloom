// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import {
  compileDocumentCss,
  defineLoom,
  instantiateTemplate,
  normalizeControls,
  validateDocument,
  type LoomNode,
  type NodeTemplate,
} from '@mimicak/pageloom-core';
import {
  LoomPage,
  builtinBlockCategories,
  builtinBlocks,
  builtinCategories,
  builtinWidgets,
  resolveIcon,
} from '../src/index';
import { renderDocument } from '../src/server';
import { Providers, makeDocument } from './helpers';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const config = defineLoom({ widgets: builtinWidgets, blocks: builtinBlocks, categories: builtinCategories });

function templates(template: NodeTemplate | NodeTemplate[]): NodeTemplate[] {
  return Array.isArray(template) ? template : [template];
}

function walkTemplate(template: NodeTemplate, visit: (node: NodeTemplate, parent: NodeTemplate | null) => void, parent: NodeTemplate | null = null) {
  visit(template, parent);
  for (const child of template.children ?? []) walkTemplate(child, visit, template);
  for (const list of Object.values(template.slots ?? {})) for (const child of list) walkTemplate(child, visit, template);
}

function walkNodes(node: LoomNode, visit: (node: LoomNode) => void) {
  visit(node);
  for (const child of node.children ?? []) walkNodes(child, visit);
  for (const list of Object.values(node.slots ?? {})) for (const child of list) walkNodes(child, visit);
}

describe('builtinBlocks', () => {
  it('is a library of about twenty blocks with unique ids, in the documented categories', () => {
    expect(builtinBlocks.length).toBeGreaterThanOrEqual(20);
    expect(new Set(builtinBlocks.map((block) => block.id)).size).toBe(builtinBlocks.length);
    const used = new Set<string>();
    for (const block of builtinBlocks) {
      expect(block.title, block.id).toBeTruthy();
      expect(block.description, block.id).toBeTruthy();
      expect(resolveIcon(block.icon), `${block.id} icon "${block.icon}"`).toBeTruthy();
      expect(block.keywords?.length, block.id).toBeGreaterThan(0);
      expect(builtinBlockCategories as readonly string[], block.id).toContain(block.category);
      used.add(block.category!);
    }
    expect([...used].sort()).toEqual([...builtinBlockCategories].sort());
  });

  it('is accepted by defineLoom', () => {
    expect(config.blocks).toHaveLength(builtinBlocks.length);
  });

  it('uses only registered widget types, valid props and allowed nesting', () => {
    for (const block of builtinBlocks) {
      for (const template of templates(block.template)) {
        walkTemplate(template, (node, parent) => {
          const widget = config.registry.get(node.type);
          expect(widget, `${block.id}: widget "${node.type}"`).toBeTruthy();
          if (!widget) return;
          const fields = new Map(
            normalizeControls(widget.controls).flatMap((section) => Object.entries(section.fields)),
          );
          for (const [prop, value] of Object.entries(node.props ?? {})) {
            const field = fields.get(prop);
            expect(field, `${block.id}: ${node.type} has no prop "${prop}"`).toBeTruthy();
            if (!field) continue;
            if (field.type === 'select') {
              const options = (field.options ?? []).map((option) => option.value);
              expect(options, `${block.id}: ${node.type}.${prop} = ${String(value)}`).toContain(value);
            }
            if (field.type === 'toggle') expect(typeof value, `${block.id}: ${node.type}.${prop}`).toBe('boolean');
            if (field.type === 'number' || field.type === 'slider') {
              expect(typeof value, `${block.id}: ${node.type}.${prop}`).toBe('number');
              if (typeof field.min === 'number') expect(value as number).toBeGreaterThanOrEqual(field.min);
              if (typeof field.max === 'number') expect(value as number).toBeLessThanOrEqual(field.max);
            }
            if (field.type === 'repeater') {
              expect(Array.isArray(value), `${block.id}: ${node.type}.${prop}`).toBe(true);
              for (const item of value as Array<Record<string, unknown>>) {
                for (const key of Object.keys(item)) {
                  expect(field.fields?.[key], `${block.id}: ${node.type}.${prop}[].${key}`).toBeTruthy();
                }
              }
            }
          }
          if (node.children) expect(widget.container, `${block.id}: ${node.type} takes no children`).toBe(true);
          if (parent) {
            const allowed = config.registry.get(parent.type)?.allowedChildren;
            if (allowed) expect(allowed, `${block.id}: ${node.type} inside ${parent.type}`).toContain(node.type);
          }
          // Only breakpoints of the default configuration are styled.
          for (const id of Object.keys(node.style?.responsive ?? {})) {
            expect(['tablet', 'mobile'], `${block.id}: ${node.type} breakpoint "${id}"`).toContain(id);
          }
        });
      }
    }
  });

  it('adapts every block to tablet or mobile through responsive styles or self-adjusting widgets', () => {
    for (const block of builtinBlocks) {
      let responsive = 0;
      for (const template of templates(block.template)) {
        walkTemplate(template, (node) => {
          if (Object.keys(node.style?.responsive ?? {}).length > 0) responsive += 1;
        });
      }
      expect(responsive, block.id).toBeGreaterThan(0);
    }
  });

  it('instantiates into valid nodes with fresh ids', () => {
    for (const block of builtinBlocks) {
      const first = templates(block.template).map((template) => instantiateTemplate(config, template));
      const second = templates(block.template).map((template) => instantiateTemplate(config, template));
      const ids = new Set<string>();
      for (const root of [...first, ...second]) walkNodes(root, (node) => ids.add(node.id));
      let count = 0;
      for (const root of [...first, ...second]) walkNodes(root, () => (count += 1));
      expect(ids.size, block.id).toBe(count);
      const document = makeDocument(block.id, { root: first });
      const problems = validateDocument(document, config).filter((issue) => issue.level === 'error');
      expect(problems, block.id).toEqual([]);
    }
  });

  it('renders every block in the browser without errors, every node with its data-lm-id', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const block of builtinBlocks) {
      const root = templates(block.template).map((template) => instantiateTemplate(config, template));
      const { container, unmount } = render(
        <Providers config={config}>
          <LoomPage pageKey={block.id} document={makeDocument(block.id, { root })} />
        </Providers>,
      );
      for (const top of root) {
        walkNodes(top, (node) => {
          const element = container.querySelector(`[data-lm-id="${node.id}"]`);
          expect(element, `${block.id}: ${node.type}`).toBeTruthy();
          expect(element!.className, `${block.id}: ${node.type}`).toContain(`lm-w-${node.type}`);
        });
      }
      expect(container.querySelector('.lm-error, .lm-missing'), block.id).toBeNull();
      unmount();
    }
    expect(errors).not.toHaveBeenCalled();
  });

  it('renders every block on the server and compiles its responsive CSS', () => {
    for (const block of builtinBlocks) {
      const root = templates(block.template).map((template) => instantiateTemplate(config, template));
      const document = makeDocument(block.id, { root });
      const { html, css } = renderDocument(document, config);
      expect(html, block.id).toContain(`data-lm-id="${root[0]!.id}"`);
      expect(css, block.id).toContain('@media (max-width:');
      expect(compileDocumentCss(document, config), block.id).toMatch(/@media \(max-width:(1024|640)px\)/);
    }
  });

  it('keeps colours neutral: no block hard-codes a font family', () => {
    for (const block of builtinBlocks) {
      for (const template of templates(block.template)) {
        walkTemplate(template, (node) => {
          const declarations = { ...node.style?.base, ...node.style?.hover };
          expect(Object.keys(declarations), `${block.id}: ${node.type}`).not.toContain('fontFamily');
        });
      }
    }
  });
});
