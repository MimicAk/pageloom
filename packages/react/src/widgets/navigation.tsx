import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { sanitizeUrl, widgetClass, type LinkValue } from '@mimicak/pageloom-core';
import { defineWidget } from '../bind';
import type { WidgetProps } from '../types';
import { dataAttr, joinClass, linkAttrs, px, toArray, toNumber, toText } from '../util';
import { Icon, useKit } from './kit';
import { JsonLd, clampNumber, prefersReducedMotion, safeId, safeTag, slugify, tagOptions } from './shared';

// --- table of contents -----------------------------------------------------------

export interface TableOfContentsProps {
  title: string;
  titleTag: string;
  /** Highest heading level listed, 1 to 6. */
  minLevel: number;
  /** Lowest heading level listed, 1 to 6. */
  maxLevel: number;
  /** `page`: the builder page the widget is on. `document`: the whole browser page. */
  scope: 'page' | 'document';
  /** A CSS selector that narrows the search, e.g. `main` or `.article`. */
  selector: string;
  marker: 'numbers' | 'bullets' | 'none';
  emptyText: string;
}

export interface TocEntry {
  id: string;
  text: string;
  level: number;
}

/**
 * The headings inside `scope` between two levels, in document order. A heading
 * without an id gets one made from its text (unique in the document), so that
 * it can be linked to. Headings inside `ignore` elements are skipped.
 */
export function collectHeadings(scope: ParentNode, minLevel: number, maxLevel: number, ignore?: string): TocEntry[] {
  const low = clampNumber(Math.round(Math.min(minLevel, maxLevel)), 1, 6);
  const high = clampNumber(Math.round(Math.max(minLevel, maxLevel)), 1, 6);
  const selector = Array.from({ length: high - low + 1 }, (_, index) => `h${low + index}`).join(',');
  const owner = (scope as Node).ownerDocument ?? (scope as Document);
  const entries: TocEntry[] = [];
  for (const heading of scope.querySelectorAll<HTMLElement>(selector)) {
    if (ignore && heading.closest(ignore)) continue;
    const text = (heading.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (!heading.id) {
      const slug = slugify(text) || 'section';
      const base = /^\p{L}/u.test(slug) ? slug : `s-${slug}`;
      let id = base;
      for (let n = 2; owner.getElementById(id); n += 1) id = `${base}-${n}`;
      heading.id = id;
    }
    entries.push({ id: heading.id, text, level: Number(heading.tagName.slice(1)) });
  }
  return entries;
}

function sameEntries(a: TocEntry[], b: TocEntry[]): boolean {
  return a.length === b.length && a.every((entry, index) => {
    const other = b[index];
    return !!other && entry.id === other.id && entry.text === other.text && entry.level === other.level;
  });
}

function TableOfContents({ props, rootProps }: WidgetProps<TableOfContentsProps>) {
  const k = useKit('table-of-contents');
  const uid = useId();
  const root = useRef<HTMLElement | null>(null);
  const [entries, setEntries] = useState<TocEntry[]>([]);
  const minLevel = toNumber(props.minLevel, 2);
  const maxLevel = toNumber(props.maxLevel, 3);
  const scopeKind = props.scope === 'document' ? 'document' : 'page';
  const selector = toText(props.selector).trim();
  const own = `.${widgetClass(k.config, 'table-of-contents')}`;
  const pageAttr = dataAttr(k.config, 'root');

  // The headings are read from the rendered page, so the list is built in the browser.
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let scope: ParentNode = (scopeKind === 'page' ? element.closest(`[${pageAttr}]`) : null) ?? document.body;
    if (selector) {
      try {
        scope = scope.querySelector(selector) ?? document.querySelector(selector) ?? scope;
      } catch {
        // Not a valid selector: keep the wider scope.
      }
    }
    const scan = () => {
      const found = collectHeadings(scope, minLevel, maxLevel, own);
      setEntries((current) => (sameEntries(current, found) ? current : found));
    };
    scan();
    if (typeof MutationObserver === 'undefined') return;
    // Content can arrive later (data loading, editing): look again when the page changes.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new MutationObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(scan, 150);
    });
    observer.observe(scope as Node, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [minLevel, maxLevel, scopeKind, selector, own, pageAttr]);

  const TitleTag = safeTag(props.titleTag, 'h2', ['p', 'div']);
  const top = entries.reduce((least, entry) => Math.min(least, entry.level), 6);
  const List = props.marker === 'numbers' ? 'ol' : 'ul';
  const title = toText(props.title);
  return (
    <nav
      {...rootProps}
      ref={root}
      className={joinClass(rootProps.className, k.mod(props.marker || 'none'))}
      aria-labelledby={title || k.editing ? `${uid}-title` : undefined}
      aria-label={title || k.editing ? undefined : 'Table of contents'}
    >
      {title || k.editing ? (
        <TitleTag id={`${uid}-title`} className={k.el('title')} {...k.inline('title')}>
          {title}
        </TitleTag>
      ) : null}
      {entries.length > 0 ? (
        <List className={k.el('list')}>
          {entries.map((entry) => (
            <li
              key={entry.id}
              className={k.el('item', `level-${entry.level - top + 1}`)}
              style={k.vars({ 'toc-depth': entry.level - top })}
            >
              <a className={k.el('link')} href={`#${encodeURIComponent(entry.id)}`}>
                {entry.text}
              </a>
            </li>
          ))}
        </List>
      ) : k.editing ? (
        <p className={k.el('empty')}>{toText(props.emptyText) || 'Headings on this page will be listed here.'}</p>
      ) : null}
    </nav>
  );
}

const LEVEL_OPTIONS = [1, 2, 3, 4, 5, 6].map((level) => ({ label: `H${level}`, value: level }));

export const tableOfContents = defineWidget<TableOfContentsProps>({
  type: 'table-of-contents',
  title: 'Table of contents',
  description: 'Links to the headings on the page, kept up to date as the page changes.',
  icon: 'table-of-contents',
  category: 'navigation',
  keywords: ['toc', 'contents', 'index', 'jump links', 'headings', 'outline'],
  component: TableOfContents,
  controls: {
    title: { type: 'text', label: 'Title', inline: true },
    minLevel: { type: 'select', label: 'From heading level', options: LEVEL_OPTIONS },
    maxLevel: { type: 'select', label: 'To heading level', options: LEVEL_OPTIONS },
    marker: {
      type: 'select',
      label: 'List style',
      options: [
        { label: 'Numbers', value: 'numbers' },
        { label: 'Bullets', value: 'bullets' },
        { label: 'None', value: 'none' },
      ],
    },
    scope: {
      type: 'select',
      label: 'Look for headings in',
      options: [
        { label: 'This page\'s builder content', value: 'page' },
        { label: 'The whole page, including the site\'s own layout', value: 'document' },
      ],
    },
    selector: {
      type: 'text',
      label: 'Only inside (CSS selector)',
      placeholder: 'main',
      description: 'Optional. Narrows the search to one part of the page.',
    },
    titleTag: { type: 'select', label: 'Title tag', options: tagOptions(['p', 'div']) },
    emptyText: { type: 'text', label: 'Note shown in the editor while there are no headings' },
  },
  defaultProps: {
    title: 'On this page',
    titleTag: 'h2',
    minLevel: 2,
    maxLevel: 3,
    scope: 'page',
    selector: '',
    marker: 'none',
    emptyText: '',
  },
});

// --- breadcrumbs ---------------------------------------------------------------

export interface BreadcrumbItem {
  label: string;
  link?: LinkValue;
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  separator: 'slash' | 'chevron' | 'dot';
  label: string;
  /** Emit BreadcrumbList structured data for search engines. */
  schema: boolean;
}

/** schema.org BreadcrumbList. Items without a link (usually the current page) carry a name only. */
export function breadcrumbSchema(items: Array<{ label: string; href?: string }>): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.label,
      ...(item.href ? { item: item.href } : {}),
    })),
  };
}

const SEPARATORS: Record<string, string> = { slash: '/', dot: '·' };

function Breadcrumbs({ props, rootProps }: WidgetProps<BreadcrumbsProps>) {
  const k = useKit('breadcrumbs');
  const items = toArray<BreadcrumbItem>(props.items)
    .map((item) => ({ label: toText(item.label), link: linkAttrs(item.link) }))
    .filter((item) => item.label);
  const last = items.length - 1;
  return (
    <nav {...rootProps} aria-label={toText(props.label) || 'Breadcrumb'}>
      <ol className={k.el('list')}>
        {items.map((item, index) => (
          <li key={index} className={k.el('item')}>
            {index > 0 ? (
              <span className={k.el('separator')} aria-hidden="true">
                {props.separator === 'chevron' ? <Icon name="chevron-right" /> : (SEPARATORS[props.separator] ?? '/')}
              </span>
            ) : null}
            {item.link && index !== last ? (
              <a {...item.link} className={k.el('link')}>
                {item.label}
              </a>
            ) : (
              <span className={k.el('current')} aria-current={index === last ? 'page' : undefined}>
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
      {props.schema !== false && !k.editing && items.length > 0 ? (
        <JsonLd data={breadcrumbSchema(items.map((item) => ({ label: item.label, href: item.link?.href })))} />
      ) : null}
    </nav>
  );
}

export const breadcrumbs = defineWidget<BreadcrumbsProps>({
  type: 'breadcrumbs',
  title: 'Breadcrumbs',
  description: 'The path from the home page to this page, described to search engines as a breadcrumb trail.',
  icon: 'ellipsis',
  category: 'navigation',
  keywords: ['breadcrumb', 'path', 'trail', 'hierarchy', 'schema', 'structured data'],
  component: Breadcrumbs,
  controls: {
    items: {
      type: 'repeater',
      label: 'Steps',
      itemLabel: 'label',
      fields: {
        label: { type: 'text', label: 'Label' },
        link: { type: 'link', label: 'Link', description: 'The last step is the current page and is not linked.' },
      },
    },
    separator: {
      type: 'select',
      label: 'Separator',
      options: [
        { label: 'Slash', value: 'slash' },
        { label: 'Arrow', value: 'chevron' },
        { label: 'Dot', value: 'dot' },
      ],
    },
    label: { type: 'text', label: 'Accessible name' },
    schema: {
      type: 'toggle',
      label: 'Structured data for search engines',
      description: 'Search engines expect full addresses (https://...) in the links.',
    },
  },
  defaultProps: {
    items: [
      { label: 'Home', link: { href: '/' } },
      { label: 'Section', link: { href: '#' } },
      { label: 'This page' },
    ],
    separator: 'slash',
    label: 'Breadcrumb',
    schema: true,
  },
});

// --- search form ---------------------------------------------------------------

export interface SearchFormProps {
  /** Address of the site's search results page. The form sends a GET request to it. */
  action: string;
  /** Name of the query-string parameter that carries the search words. */
  param: string;
  placeholder: string;
  label: string;
  buttonLabel: string;
  showButtonText: boolean;
}

function SearchForm({ props, rootProps }: WidgetProps<SearchFormProps>) {
  const k = useKit('search-form');
  const id = useId();
  const action = sanitizeUrl(toText(props.action).trim());
  const param = /^[A-Za-z_][\w.-]*$/.test(toText(props.param)) ? props.param : 'q';
  const label = toText(props.label) || 'Search';
  const buttonLabel = toText(props.buttonLabel) || 'Search';
  const onSubmit = (event: FormEvent) => {
    // Nothing navigates inside the editor, and a form without a results page has nowhere to go.
    if (k.editing || !action) event.preventDefault();
  };
  return (
    <form {...rootProps} role="search" method="get" action={action || undefined} onSubmit={onSubmit}>
      <label className={k.sr} htmlFor={`${id}-q`}>
        {label}
      </label>
      <input
        id={`${id}-q`}
        className={k.el('input')}
        type="search"
        name={param}
        required
        placeholder={toText(props.placeholder) || undefined}
        autoComplete="off"
      />
      <button type="submit" className={k.el('submit')} aria-label={props.showButtonText ? undefined : buttonLabel}>
        <Icon name="search" />
        {props.showButtonText ? <span {...k.inline('buttonLabel')}>{buttonLabel}</span> : null}
      </button>
    </form>
  );
}

export const searchForm = defineWidget<SearchFormProps>({
  type: 'search-form',
  title: 'Search form',
  description: 'A search field that sends people to your site\'s results page.',
  icon: 'search',
  category: 'navigation',
  keywords: ['search', 'find', 'query', 'lookup'],
  component: SearchForm,
  controls: {
    action: {
      type: 'text',
      label: 'Results page (URL)',
      placeholder: '/search',
      description: 'The search words are added to this address, e.g. /search?q=shoes.',
    },
    param: { type: 'text', label: 'Parameter name', placeholder: 'q' },
    placeholder: { type: 'text', label: 'Placeholder' },
    showButtonText: { type: 'toggle', label: 'Show the button label' },
    buttonLabel: { type: 'text', label: 'Button label', inline: true },
    label: { type: 'text', label: 'Field name', description: 'Read by screen readers.' },
  },
  defaultProps: {
    action: '/search',
    param: 'q',
    placeholder: 'Search…',
    label: 'Search this site',
    buttonLabel: 'Search',
    showButtonText: false,
  },
});

// --- back to top ---------------------------------------------------------------

export interface BackToTopProps {
  label: string;
  icon: string;
  showLabel: boolean;
  side: 'start' | 'end';
  /** Pixels scrolled before the button appears. */
  showAfter: number;
  offset: number;
}

function BackToTop({ props, rootProps }: WidgetProps<BackToTopProps>) {
  const k = useKit('back-to-top');
  const showAfter = Math.max(0, toNumber(props.showAfter, 400));
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (k.editing) return;
    const update = () => setVisible(window.scrollY > showAfter);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [k.editing, showAfter]);

  const onClick = () => {
    if (k.editing) return;
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    // Keyboard and screen-reader users continue from the top of the page too.
    const start = document.querySelector<HTMLElement>('main, [role="main"]') ?? document.body;
    if (!start.hasAttribute('tabindex')) start.setAttribute('tabindex', '-1');
    start.focus({ preventScroll: true });
  };

  const label = toText(props.label) || 'Back to top';
  return (
    <button
      {...rootProps}
      type="button"
      className={joinClass(
        rootProps.className,
        k.mod(props.side === 'start' ? 'start' : 'end', (visible || k.editing) && 'visible', k.editing && 'static'),
      )}
      style={k.vars({ 'btt-offset': px(props.offset, '24px') })}
      aria-label={props.showLabel ? undefined : label}
      onClick={onClick}
    >
      <Icon name={props.icon} fallback="arrow-up" />
      {props.showLabel ? <span {...k.inline('label')}>{label}</span> : null}
    </button>
  );
}

export const backToTop = defineWidget<BackToTopProps>({
  type: 'back-to-top',
  title: 'Back to top',
  description: 'A button in the corner of the screen that appears after scrolling and returns to the top.',
  icon: 'arrow-up-to-line',
  category: 'navigation',
  keywords: ['scroll', 'top', 'up', 'jump'],
  component: BackToTop,
  controls: {
    icon: { type: 'icon', label: 'Icon' },
    label: { type: 'text', label: 'Label', inline: true, description: 'Read by screen readers when not shown.' },
    showLabel: { type: 'toggle', label: 'Show the label' },
    side: {
      type: 'select',
      label: 'Corner',
      options: [
        { label: 'Bottom end (right in left-to-right languages)', value: 'end' },
        { label: 'Bottom start', value: 'start' },
      ],
    },
    showAfter: { type: 'number', label: 'Appears after scrolling', min: 0, step: 50, unit: 'px' },
    offset: { type: 'slider', label: 'Distance from the edges', min: 0, max: 80, step: 1, unit: 'px' },
  },
  defaultProps: { label: 'Back to top', icon: 'arrow-up', showLabel: false, side: 'end', showAfter: 400, offset: 24 },
  styleGroups: ['typography', 'background', 'border', 'shadow', 'effects'],
});

// --- anchor --------------------------------------------------------------------

export interface AnchorProps {
  /** The name links point to: `pricing` is reached with `#pricing`. */
  name: string;
  /** Space kept above the anchor when it is jumped to, for sites with a fixed header. */
  offset: number;
}

function Anchor({ props, rootProps }: WidgetProps<AnchorProps>) {
  const k = useKit('anchor');
  const name = safeId(props.name);
  return (
    <div
      {...rootProps}
      id={name || rootProps.id}
      className={joinClass(rootProps.className, k.mod(k.editing && 'editing'))}
      style={k.vars({ 'an-offset': px(props.offset, '0px') })}
    >
      {k.editing ? (
        <span className={k.el('label')}>
          <Icon name="anchor" />
          {name ? `#${name}` : 'Anchor: give it a name'}
        </span>
      ) : null}
    </div>
  );
}

export const anchor = defineWidget<AnchorProps>({
  type: 'anchor',
  title: 'Anchor',
  description: 'An invisible mark that menu links can jump to: name it "pricing" and link to #pricing.',
  icon: 'anchor',
  category: 'navigation',
  keywords: ['anchor', 'jump', 'target', 'id', 'hash', 'menu anchor', 'scroll to'],
  component: Anchor,
  controls: {
    name: {
      type: 'text',
      label: 'Name',
      placeholder: 'pricing',
      description: 'Letters, digits and hyphens. Each name may be used once per page.',
    },
    offset: {
      type: 'slider',
      label: 'Space above when jumped to',
      min: 0,
      max: 240,
      step: 1,
      unit: 'px',
      description: 'Set it to the height of a header that stays at the top of the screen.',
    },
  },
  defaultProps: { name: '', offset: 0 },
  styleGroups: false,
});
