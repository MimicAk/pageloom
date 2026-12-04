// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { createMemoryDataSource } from '@mimicak/pageloom-core';
import { LoomPage, defineWidget, getBaseCss, useLoomDocument, type WidgetProps } from '../src/index';
import { Providers, makeConfig, makeDocument, n } from './helpers';

afterEach(cleanup);

function nestedDocument() {
  return makeDocument('home', {
    root: [
      n(
        'container',
        { direction: 'row', gap: 24 },
        [
          n('heading', { text: 'Hello Loom', tag: 'h1' }, undefined, { id: 'title' }),
          n(
            'container',
            {},
            [n('text', { html: '<p>Nested <strong>text</strong></p>' }, undefined, { id: 'copy' })],
            { id: 'inner' },
          ),
        ],
        {
          id: 'outer',
          style: { base: { backgroundColor: 'rgb(1, 2, 3)' }, responsive: { mobile: { padding: 4 } } },
          meta: { className: 'hero', htmlId: 'top', attributes: { 'data-track': 'hero', onclick: 'alert(1)', href: 'javascript:alert(1)' } },
        },
      ),
      n('button', { text: 'Go', link: { href: 'javascript:alert(1)' } }, undefined, { id: 'bad-link' }),
      n('button', { text: 'Docs', link: { href: 'https://example.com/docs', target: '_blank' } }, undefined, { id: 'good-link' }),
    ],
  });
}

describe('LoomPage', () => {
  it('renders a nested document with the DOM contract attributes', () => {
    const config = makeConfig();
    const { container } = render(
      <Providers config={config}>
        <LoomPage pageKey="home" document={nestedDocument()} />
      </Providers>,
    );

    const root = container.querySelector('[data-lm-root="home"]')!;
    expect(root).toBeTruthy();

    const outer = root.querySelector('[data-lm-id="outer"]')!;
    expect(outer.parentElement).toBe(root);
    expect(outer.className).toContain('lm-n-outer');
    expect(outer.className).toContain('lm-w-container');
    expect(outer.className).toContain('hero');
    expect(outer.id).toBe('top');
    expect(outer.getAttribute('data-track')).toBe('hero');
    expect(outer.hasAttribute('onclick')).toBe(false);
    expect(outer.hasAttribute('href')).toBe(false);

    // Sibling node roots are direct children of the same slot container, in document order.
    const title = root.querySelector('[data-lm-id="title"]')!;
    const inner = root.querySelector('[data-lm-id="inner"]')!;
    expect(title.parentElement).toBe(outer);
    expect(inner.parentElement).toBe(outer);
    expect([...outer.children].map((el) => el.getAttribute('data-lm-id'))).toEqual(['title', 'inner']);
    expect(title.tagName).toBe('H1');
    expect(title.textContent).toBe('Hello Loom');
    expect(root.querySelector('[data-lm-id="copy"]')!.parentElement).toBe(inner);
    expect(root.querySelector('[data-lm-id="copy"] strong')!.textContent).toBe('text');

    // No edit-mode markers on a normal page.
    expect(container.querySelector('[data-lm-empty]')).toBeNull();
    expect(container.querySelector('[data-lm-inline]')).toBeNull();
  });

  it('injects the base CSS and the compiled page CSS', () => {
    const config = makeConfig();
    const { container } = render(
      <Providers config={config}>
        <LoomPage pageKey="home" document={nestedDocument()} />
      </Providers>,
    );
    const base = container.querySelector('style[data-lm-base]')!;
    expect(base.textContent).toBe(getBaseCss(config));
    const page = container.querySelector('style[data-lm-css="home"]')!;
    expect(page.textContent).toContain('.lm-n-outer');
    expect(page.textContent).toMatch(/background-color:\s*rgb\(1, 2, 3\)/);
    expect(page.textContent).toContain('@media');
  });

  it('never lets page CSS close its style element', () => {
    const config = makeConfig();
    const document = makeDocument('css', {
      root: [n('spacer')],
      settings: { customCss: 'body{color:red}</style><script>window.hacked=1</script>' },
    });
    const { container } = render(
      <Providers config={config}>
        <LoomPage pageKey="css" document={document} />
      </Providers>,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.innerHTML).not.toMatch(/<\/style><script/i);
  });

  it('drops unsafe URLs and adds rel to new-tab links', () => {
    const { container } = render(
      <Providers config={makeConfig()}>
        <LoomPage pageKey="home" document={nestedDocument()} />
      </Providers>,
    );
    const bad = container.querySelector('[data-lm-id="bad-link"]')!;
    expect(bad.tagName).toBe('BUTTON');
    expect(bad.hasAttribute('href')).toBe(false);
    const good = container.querySelector('[data-lm-id="good-link"]')!;
    expect(good.tagName).toBe('A');
    expect(good.getAttribute('href')).toBe('https://example.com/docs');
    expect(good.getAttribute('target')).toBe('_blank');
    expect(good.getAttribute('rel')).toContain('noopener');
  });

  it('follows the configured class prefix everywhere', () => {
    const config = makeConfig([], 'acme');
    const { container } = render(
      <Providers config={config}>
        <LoomPage pageKey="home" document={nestedDocument()} />
      </Providers>,
    );
    expect(container.querySelector('[data-acme-root="home"]')).toBeTruthy();
    expect(container.querySelector('[data-acme-id="outer"]')!.className).toContain('acme-w-container');
    expect(container.querySelector('style[data-acme-base]')!.textContent).toContain('.acme-w-tabs__tab');
    expect(container.innerHTML).not.toMatch(/\biw-/);
    expect(getBaseCss(config)).not.toMatch(/\biw-/);
  });

  it('renders unknown widget types as nothing', () => {
    const document = makeDocument('home', {
      root: [n('does/not-exist', {}, undefined, { id: 'ghost' }), n('heading', { text: 'Still here' })],
    });
    const { container } = render(
      <Providers config={makeConfig()}>
        <LoomPage pageKey="home" document={document} />
      </Providers>,
    );
    expect(container.querySelector('[data-lm-id="ghost"]')).toBeNull();
    expect(screen.getByText('Still here')).toBeTruthy();
  });

  it('keeps the page alive when one widget throws', () => {
    const boom = defineWidget({
      type: 'test/boom',
      title: 'Boom',
      component: (_props: WidgetProps) => {
        throw new Error('kaput');
      },
    });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const document = makeDocument('home', {
      root: [n('test/boom', {}, undefined, { id: 'broken' }), n('heading', { text: 'Survivor' })],
    });
    const { container } = render(
      <Providers config={makeConfig([boom])}>
        <LoomPage pageKey="home" document={document} />
      </Providers>,
    );
    errors.mockRestore();
    expect(container.querySelector('[data-lm-id="broken"]')).toBeNull();
    expect(screen.getByText('Survivor')).toBeTruthy();
  });

  it('loads the document from the data source and shows the fallback meanwhile', async () => {
    const dataSource = createMemoryDataSource();
    await dataSource.saveDraft('about', makeDocument('about', { root: [n('heading', { text: 'About us' })] }));
    await dataSource.publish('about');
    render(
      <Providers config={makeConfig()} dataSource={dataSource}>
        <LoomPage pageKey="about" fallback={<p>Loading…</p>} />
      </Providers>,
    );
    expect(screen.getByText('Loading…')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('About us')).toBeTruthy());
    expect(screen.queryByText('Loading…')).toBeNull();
  });

  it('useLoomDocument reports loading, then the document', async () => {
    const dataSource = createMemoryDataSource();
    await dataSource.saveDraft('team', makeDocument('team', { title: 'Team' }));
    await dataSource.publish('team');
    function Probe() {
      const { document, loading, editing } = useLoomDocument('team');
      return <output>{loading ? 'loading' : `${document?.key}:${editing}`}</output>;
    }
    render(
      <Providers config={makeConfig()} dataSource={dataSource}>
        <Probe />
      </Providers>,
    );
    expect(screen.getByText('loading')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('team:false')).toBeTruthy());
  });
});
