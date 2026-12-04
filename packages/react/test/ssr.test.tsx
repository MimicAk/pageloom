import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { compileDocumentCss } from '@mimicak/pageloom-core';
import { EditablePage, EditableText, Region, LoomPage, getBaseCss } from '../src/index';
import { renderDocument } from '../src/server';
import { Providers, makeConfig, makeDocument, n } from './helpers';

// This file runs in the default node environment: there is no window or document.

const everyWidget = [
  'container', 'grid', 'heading', 'text', 'image', 'button', 'spacer', 'divider', 'video', 'icon', 'icon-box',
  'html', 'tabs', 'accordion', 'gallery', 'carousel', 'testimonial', 'counter', 'progress', 'alert',
  'social-icons', 'form', 'nav-menu',
];

describe('renderDocument', () => {
  it('runs without a browser', () => {
    expect(typeof window).toBe('undefined');
  });

  it('returns the page markup and its CSS separately', () => {
    const config = makeConfig();
    const document = makeDocument('home', {
      root: [
        n(
          'container',
          { tag: 'section' },
          [
            n('heading', { text: 'Server & <em>rendered</em><script>x()</script>', tag: 'h1' }, undefined, { id: 'title' }),
            n('text', { html: '<p>Body</p><script>alert(1)</script>' }, undefined, { id: 'copy' }),
            n('unknown/type', {}, undefined, { id: 'ghost' }),
          ],
          { id: 'hero', style: { base: { paddingTop: 40 } } },
        ),
      ],
    });
    const { html, css } = renderDocument(document, config);

    expect(html.startsWith('<div data-lm-root="home"')).toBe(true);
    expect(html).toContain('<section class="lm-n-hero lm-w-container" data-lm-id="hero"');
    expect(html).toContain('<h1 class="lm-n-title lm-w-heading" data-lm-id="title">Server &amp; <em>rendered</em></h1>');
    expect(html).toContain('<p>Body</p>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<style');
    expect(html).not.toContain('ghost');
    expect(html).not.toContain('data-lm-empty');
    expect(html).not.toContain('data-lm-inline');

    expect(css.startsWith(getBaseCss(config))).toBe(true);
    expect(css).toContain(compileDocumentCss(document, config));
    expect(css).toMatch(/\.lm-n-hero\{[^}]*padding-top:\s*40px/);

    const pageOnly = renderDocument(document, config, { includeBaseCss: false });
    expect(pageOnly.css).toBe(compileDocumentCss(document, config));
  });

  it('renders every built-in widget on the server', () => {
    const document = makeDocument('all', { root: everyWidget.map((type) => n(type, {}, undefined, { id: `w-${type}` })) });
    const { html } = renderDocument(document, makeConfig());
    for (const type of everyWidget) expect(html, type).toContain(`data-lm-id="w-${type}"`);
    // The counter prints its final number for visitors without scripting.
    expect(html).toContain('250+');
  });

  it('honours the class prefix and the raw HTML option', () => {
    const config = makeConfig([], 'acme');
    const document = makeDocument('p', { root: [n('html', { html: '<b onclick="x()">raw</b>' }, undefined, { id: 'h' })] });
    const safe = renderDocument(document, config);
    expect(safe.html).toContain('data-acme-root="p"');
    expect(safe.html).not.toContain('onclick');
    expect(safe.css).not.toMatch(/\biw-/);
    expect(renderDocument(document, config, { allowRawHtml: true }).html).toContain('onclick="x()"');
  });
});

describe('server rendering inside a host app', () => {
  it('LoomPage emits base and page styles next to the markup', () => {
    const config = makeConfig();
    const document = makeDocument('home', { root: [n('heading', { text: 'Hi' }, undefined, { id: 'h', style: { base: { color: 'red' } } })] });
    const html = renderToString(
      <Providers config={config}>
        <LoomPage pageKey="home" document={document} />
      </Providers>,
    );
    expect(html).toContain('<style data-lm-base="">');
    expect(html).toContain('<style data-lm-css="home">');
    expect(html).toContain('.lm-n-h{color:red');
    expect(html).toContain('data-lm-root="home"');
  });

  it('a hand-written page renders with overrides and regions, and without a data source', () => {
    const document = makeDocument('landing', {
      overrides: { title: { props: { text: 'Edited on the server' } } },
      regions: { main: [n('button', { text: 'From builder' }, undefined, { id: 'b' })] },
    });
    const html = renderToString(
      <Providers config={makeConfig()}>
        <EditablePage pageKey="landing" document={document}>
          <EditableText id="title" as="h1">
            Source
          </EditableText>
          <Region id="main" />
        </EditablePage>
      </Providers>,
    );
    expect(html).toMatch(/<h1 (?=[^>]*data-lm-editable="title")(?=[^>]*class="lm-e-title")[^>]*>Edited on the server<\/h1>/);
    expect(html).toContain('data-lm-region="main"');
    expect(html).toContain('From builder');

    // No document and no data source: the source page, nothing else.
    const bare = renderToString(
      <Providers config={makeConfig()} injectBaseCss={false}>
        <LoomPage pageKey="missing" fallback={<p>Not built yet</p>} />
      </Providers>,
    );
    expect(bare).toBe('<p>Not built yet</p>');
  });
});
