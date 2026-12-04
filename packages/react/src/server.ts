// @mimicak/pageloom-react/server: render a document to HTML and CSS without a browser.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compileDocumentCss, type LoomConfig, type LoomDocument } from '@mimicak/pageloom-core';
import { getBaseCss } from './base-css';
import { LoomPage } from './page';
import { LoomProvider, type LoomProviderProps } from './provider';

export interface RenderDocumentOptions extends Pick<LoomProviderProps, 'allowRawHtml'> {
  /** Leave the built-in widgets' stylesheet out of `css` (you ship `getBaseCss(config)` yourself). Default true. */
  includeBaseCss?: boolean;
  /** Extra class on the page wrapper element. */
  className?: string;
}

export interface RenderedDocument {
  /** The page markup: the `data-<prefix>-root` wrapper and everything in it. No `<style>` elements. */
  html: string;
  /** The widgets' base stylesheet followed by the document's compiled CSS. */
  css: string;
}

/**
 * Renders a builder page (`document.root`) to static markup, for SSR, static
 * site generation and tests. Put `css` in a `<style>`
 * (or a file) in the `<head>` and `html` in the body.
 *
 * To hydrate the page afterwards, render `<LoomPage document={...}>` inside
 * your app's own server render instead: the markup of this function carries no
 * hydration markers.
 */
export function renderDocument(
  document: LoomDocument,
  config: LoomConfig,
  options: RenderDocumentOptions = {},
): RenderedDocument {
  const { includeBaseCss = true, allowRawHtml = false, className } = options;
  const html = renderToStaticMarkup(
    createElement(
      LoomProvider,
      { config, allowRawHtml, injectBaseCss: false },
      createElement(LoomPage, { pageKey: document.key, document, injectCss: false, className }),
    ),
  );
  const pageCss = compileDocumentCss(document, config);
  const css = includeBaseCss ? `${getBaseCss(config)}\n${pageCss}` : pageCss;
  return { html, css };
}
