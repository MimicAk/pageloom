// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { insertNode, updateNodeProps, updateOverride } from '@mimicak/pageloom-core';
import {
  Editable,
  EditablePage,
  EditableText,
  Region,
  LoomPage,
  defineWidget,
  useEditing,
  type WidgetProps,
} from '../src/index';
import { Providers, installBridge, makeConfig, makeDocument, n, type FakeBridge } from './helpers';

let fake: FakeBridge | null = null;

beforeEach(() => {
  fake = null;
});
afterEach(() => {
  cleanup();
  fake?.uninstall();
});

describe('edit mode (builder page)', () => {
  it('renders the bridge document, not the one passed in, and follows its changes', () => {
    const live = makeDocument('home', {
      root: [
        n('container', {}, [n('heading', { text: 'Live title' }, undefined, { id: 'title' })], { id: 'box' }),
        n('container', {}, [], { id: 'empty-box' }),
      ],
    });
    fake = installBridge(live);
    const stale = makeDocument('home', { root: [n('heading', { text: 'Published title' })] });

    const { container } = render(
      <Providers config={makeConfig()}>
        <LoomPage pageKey="home" document={stale} />
      </Providers>,
    );
    expect(screen.getByText('Live title')).toBeTruthy();
    expect(screen.queryByText('Published title')).toBeNull();
    expect(fake.canvasReady).toHaveBeenCalledTimes(1);
    expect(fake.canvasReady).toHaveBeenCalledWith({ pageKey: 'home' });

    // Inline marker on the element that shows the text prop.
    const title = container.querySelector('[data-lm-id="title"]')!;
    expect(title.getAttribute('data-lm-inline')).toBe('text');

    // Empty slot: exactly one placeholder child.
    const emptyBox = container.querySelector('[data-lm-id="empty-box"]')!;
    expect(emptyBox.children.length).toBe(1);
    expect(emptyBox.firstElementChild!.getAttribute('data-lm-empty')).toBe('empty-box:default');

    // The editor changes the document: the canvas re-renders, canvasReady is not repeated.
    act(() => fake!.setDocument(updateNodeProps(live, 'title', { text: 'Typed in the editor' })));
    expect(screen.getByText('Typed in the editor')).toBeTruthy();
    expect(container.querySelector('style[data-lm-css="home"]')).toBeTruthy();

    const added = insertNode(live, n('button', { text: 'New button' }, undefined, { id: 'btn' }), {
      parentId: 'empty-box',
      index: 0,
    });
    act(() => fake!.setDocument(added));
    expect(container.querySelector('[data-lm-id="empty-box"] > [data-lm-id="btn"]')).toBeTruthy();
    expect(container.querySelector('[data-lm-empty="empty-box:default"]')).toBeNull();
    expect(fake.canvasReady).toHaveBeenCalledTimes(1);
  });

  it('shows the root placeholder for an empty page', () => {
    fake = installBridge(makeDocument('blank'));
    const { container } = render(
      <Providers config={makeConfig()}>
        <LoomPage pageKey="blank" fallback={<p>Nothing here</p>} />
      </Providers>,
    );
    const root = container.querySelector('[data-lm-root="blank"]')!;
    expect(root.children.length).toBe(1);
    expect(root.firstElementChild!.getAttribute('data-lm-empty')).toBe('root');
  });

  it('shows a visible box for unknown and broken widgets', () => {
    const boom = defineWidget({
      type: 'test/boom',
      title: 'Boom',
      component: ({ props }: WidgetProps<{ ok?: boolean }>) => {
        if (!props.ok) throw new Error('kaput');
        return <p>Recovered</p>;
      },
    });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const live = makeDocument('home', {
      root: [n('gone/widget', {}, undefined, { id: 'ghost' }), n('test/boom', {}, undefined, { id: 'broken' })],
    });
    fake = installBridge(live);
    const { container } = render(
      <Providers config={makeConfig([boom])}>
        <LoomPage pageKey="home" />
      </Providers>,
    );
    const ghost = container.querySelector('[data-lm-id="ghost"]')!;
    expect(ghost.className).toBe('lm-missing');
    expect(ghost.textContent).toContain('gone/widget');
    const broken = container.querySelector('[data-lm-id="broken"]')!;
    expect(broken.className).toBe('lm-error');
    expect(broken.textContent).toContain('kaput');

    // Fixing the node in the editor gives the widget another chance.
    act(() => fake!.setDocument(updateNodeProps(live, 'broken', { ok: true })));
    expect(screen.getByText('Recovered')).toBeTruthy();
    errors.mockRestore();
  });

  it('keeps links and form submits from navigating', () => {
    const onFormSubmit = vi.fn();
    fake = installBridge(
      makeDocument('home', {
        root: [
          n('button', { text: 'Leave', link: { href: 'https://example.com/' } }, undefined, { id: 'link' }),
          n('form', {}, undefined, { id: 'form' }),
        ],
      }),
    );
    const { container } = render(
      <Providers config={makeConfig()} onFormSubmit={onFormSubmit}>
        <a href="/outside-the-page">Host navigation</a>
        <LoomPage pageKey="home" />
      </Providers>,
    );
    const widgetLink = container.querySelector('[data-lm-id="link"]')!;
    expect(fireEvent.click(widgetLink)).toBe(false); // false: default was prevented
    expect(fireEvent.click(screen.getByText('Host navigation'))).toBe(false);
    const form = container.querySelector('[data-lm-id="form"]') as HTMLFormElement;
    expect(fireEvent.submit(form)).toBe(false);
    expect(onFormSubmit).not.toHaveBeenCalled();
  });

  it('is not in edit mode when the bridge is editing another page', () => {
    fake = installBridge(makeDocument('other', { root: [n('heading', { text: 'Other page' })] }));
    const own = makeDocument('home', { root: [n('heading', { text: 'Own page' }, undefined, { id: 'h' })] });
    const { container } = render(
      <Providers config={makeConfig()}>
        <LoomPage pageKey="home" document={own} />
      </Providers>,
    );
    expect(screen.getByText('Own page')).toBeTruthy();
    expect(container.querySelector('[data-lm-inline]')).toBeNull();
    expect(fake.canvasReady).not.toHaveBeenCalled();
  });
});

describe('edit mode (hand-written page)', () => {
  function Card({ heading }: { heading: string }) {
    const editing = useEditing();
    return <h2 data-editing={String(editing)}>{heading}</h2>;
  }
  const controls = { heading: { type: 'text', label: 'Heading' } } as const;

  it('registers regions and editables, renders placeholders and applies live overrides', () => {
    const live = makeDocument('landing');
    fake = installBridge(live);
    const order: string[] = [];
    fake.canvasReady.mockImplementation(() => order.push(`ready:${fake!.regions.size}:${fake!.editables.size}`));

    const { container, unmount } = render(
      <Providers config={makeConfig()}>
        <EditablePage pageKey="landing">
          <EditableText id="title" as="h1" title="Page title">
            Source title
          </EditableText>
          <Editable id="card" as={Card} title="Card" controls={controls} styleGroups={['spacing']} heading="Source card" />
          <Region id="content" title="Content" allowedChildren={['heading', 'text']} />
        </EditablePage>
      </Providers>,
    );

    // Everything is registered before the editor is told the canvas is ready.
    expect(order).toEqual(['ready:1:2']);
    expect(fake.regions.get('content')).toEqual({ id: 'content', title: 'Content', allowedChildren: ['heading', 'text'] });
    expect(fake.editables.get('card')).toEqual({
      id: 'card',
      title: 'Card',
      controls,
      defaultProps: { heading: 'Source card' },
      styleGroups: ['spacing'],
    });
    const title = fake.editables.get('title')!;
    expect(title.defaultProps).toEqual({ text: 'Source title' });
    expect((title.controls as Record<string, { inline?: boolean }>).text!.inline).toBe(true);

    // Empty region placeholder, inline marker, useEditing().
    const region = container.querySelector('[data-lm-region="content"]')!;
    expect(region.children.length).toBe(1);
    expect(region.firstElementChild!.getAttribute('data-lm-empty')).toBe('region:content');
    expect(container.querySelector('[data-lm-editable="title"]')!.getAttribute('data-lm-inline')).toBe('text');
    expect(screen.getByText('Source card').getAttribute('data-editing')).toBe('true');

    // Live edits from the editor.
    let next = updateOverride(live, 'card', { props: { heading: 'Edited card' } });
    next = insertNode(next, n('heading', { text: 'Dropped in' }, undefined, { id: 'dropped' }), {
      area: { kind: 'region', regionId: 'content' },
      index: 0,
    });
    act(() => fake!.setDocument(next));
    expect(screen.getByText('Edited card')).toBeTruthy();
    expect(region.querySelector('[data-lm-id="dropped"]')!.parentElement).toBe(region);
    expect(container.querySelector('[data-lm-empty]')).toBeNull();

    unmount();
    expect(fake.regions.size).toBe(0);
    expect(fake.editables.size).toBe(0);
  });
});
