/**
 * Importer for pages built with the PHP builder this project replaces.
 *
 * It reads the stored data format only: a JSON array of elements, each
 * `{ id, elType, widgetType?, settings, elements }`, or an exported template `{ content: [...] }`.
 * Layout elements become `container` widgets with flex styles; the common widgets become the
 * built-in widget types. Nothing from the old builder's markup or class names is emitted.
 */
import { createEmptyDocument, createId } from './document';
import { sanitizeCss } from './css';
import { sanitizeHtml, sanitizeUrl } from './sanitize';
import type { LinkValue, MediaValue, NodeMeta, NodeStyle, StyleDeclarations, LoomDocument, LoomNode } from './types';
import { isRecord } from './utils';

export interface LegacyImportResult {
  document: LoomDocument;
  /** Elements that had no equivalent, with the widget type they came from. */
  warnings: Array<{ elementId?: string; widgetType?: string; message: string }>;
}

type Settings = Record<string, unknown>;
type Target = 'base' | 'hover' | 'tablet' | 'mobile';

/** Setting-name suffixes of the old builder's device variants, and the breakpoint each maps to. */
const DEVICES: Array<[suffix: string, target: Target]> = [
  ['', 'base'],
  ['_tablet', 'tablet'],
  ['_mobile', 'mobile'],
];

const DEFAULT_CONTENT_WIDTH = '1140px';
const DEFAULT_GAP = '20px';

// --- value readers -------------------------------------------------------------

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : typeof value === 'number' ? String(value) : undefined;

const isOn = (value: unknown): boolean => value === true || (typeof value === 'string' && value !== '' && value !== 'no');

const withUnit = (amount: unknown, unit: string): string | undefined => {
  if (amount === '' || amount === null || amount === undefined) return undefined;
  if (unit === 'custom') return String(amount);
  const number = Number(amount);
  if (!Number.isFinite(number)) return undefined;
  return number === 0 ? '0' : `${number}${unit}`;
};

/** `{ unit, size }` (or a bare number) to a CSS length. */
function size(value: unknown): string | undefined {
  if (typeof value === 'number' || typeof value === 'string') return withUnit(value, 'px');
  if (!isRecord(value)) return undefined;
  return withUnit(value.size, typeof value.unit === 'string' && value.unit !== '' ? value.unit : 'px');
}

/** `{ top, right, bottom, left, unit }` to a CSS shorthand. */
function box(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const unit = typeof value.unit === 'string' && value.unit !== '' ? value.unit : 'px';
  const sides = [value.top, value.right, value.bottom, value.left];
  if (sides.every((side) => side === '' || side === null || side === undefined)) return undefined;
  const parts = sides.map((side) => withUnit(side, unit) ?? '0');
  if (parts.every((part) => part === parts[0])) return parts[0];
  if (parts[0] === parts[2] && parts[1] === parts[3]) return `${parts[0]} ${parts[1]}`;
  return parts.join(' ');
}

const keyword = (allowed: readonly string[]) => (value: unknown): string | undefined =>
  typeof value === 'string' && allowed.includes(value) ? value : undefined;

const FLEX_ALIGN: Record<string, string> = {
  start: 'flex-start',
  'flex-start': 'flex-start',
  top: 'flex-start',
  left: 'flex-start',
  center: 'center',
  middle: 'center',
  end: 'flex-end',
  'flex-end': 'flex-end',
  bottom: 'flex-end',
  right: 'flex-end',
  stretch: 'stretch',
  justify: 'stretch',
  baseline: 'baseline',
  'space-between': 'space-between',
  'space-around': 'space-around',
  'space-evenly': 'space-evenly',
};
const flexAlign = (value: unknown): string | undefined => (typeof value === 'string' ? FLEX_ALIGN[value] : undefined);
const textAlign = keyword(['left', 'center', 'right', 'justify', 'start', 'end']);

function link(value: unknown): LinkValue | undefined {
  if (!isRecord(value)) return undefined;
  const href = sanitizeUrl(typeof value.url === 'string' ? value.url : '');
  if (!href) return undefined;
  const out: LinkValue = { href };
  if (isOn(value.is_external)) out.target = '_blank';
  if (isOn(value.nofollow)) out.rel = 'nofollow';
  return out;
}

function media(value: unknown): MediaValue | undefined {
  if (!isRecord(value)) return undefined;
  const url = sanitizeUrl(typeof value.url === 'string' ? value.url : '', { allowDataImages: true });
  if (!url) return undefined;
  const out: MediaValue = { url };
  if (typeof value.alt === 'string' && value.alt !== '') out.alt = value.alt;
  if (typeof value.id === 'number' || (typeof value.id === 'string' && value.id !== '')) out.id = String(value.id);
  return out;
}

/** Icon-font names of the old builder's default icon library to the lucide names the built-ins use. */
const ICON_NAMES: Record<string, string> = {
  'angle-down': 'chevron-down', 'angle-left': 'chevron-left', 'angle-right': 'chevron-right', 'angle-up': 'chevron-up',
  bars: 'menu', bolt: 'zap', building: 'building-2', 'calendar-alt': 'calendar', 'check-circle': 'circle-check',
  cog: 'settings', comment: 'message-circle', comments: 'messages-square', desktop: 'monitor', edit: 'pencil',
  envelope: 'mail', 'exclamation-triangle': 'triangle-alert', 'external-link-alt': 'external-link',
  'file-alt': 'file-text', fire: 'flame', heartbeat: 'heart-pulse', home: 'house', 'info-circle': 'info',
  magic: 'wand-sparkles', 'map-marker': 'map-pin', 'map-marker-alt': 'map-pin', microphone: 'mic',
  'mobile-alt': 'smartphone', 'paint-brush': 'paintbrush', 'paper-plane': 'send', 'phone-alt': 'phone',
  'play-circle': 'circle-play', 'plus-circle': 'circle-plus', print: 'printer', 'question-circle': 'circle-help',
  'quote-left': 'quote', 'quote-right': 'quote', redo: 'rotate-cw', 'share-alt': 'share-2', 'shield-alt': 'shield',
  'shopping-bag': 'shopping-bag', 'sign-in-alt': 'log-in', 'sign-out-alt': 'log-out', sync: 'refresh-cw',
  th: 'grid-3x3', 'th-large': 'layout-grid', thumbtack: 'pin', times: 'x', 'times-circle': 'circle-x',
  tools: 'wrench', trash: 'trash-2', 'trash-alt': 'trash-2', undo: 'rotate-ccw', university: 'landmark',
  'user-circle': 'circle-user', utensils: 'utensils',
};

function iconName(value: unknown): string | undefined {
  const raw = isRecord(value) ? value.value : value;
  if (typeof raw !== 'string') return undefined;
  const token = raw.trim().split(/\s+/).pop() ?? '';
  const name = token.replace(/^(fa[a-z]?|eicon|icon)-/, '').toLowerCase();
  if (!/^[a-z0-9-]+$/.test(name)) return undefined;
  return ICON_NAMES[name] ?? name;
}

// --- style builder -------------------------------------------------------------

class StyleBuilder {
  private readonly groups: Record<Target, StyleDeclarations> = { base: {}, hover: {}, tablet: {}, mobile: {} };

  set(property: string, value: string | number | undefined, target: Target = 'base'): this {
    if (value !== undefined && value !== '') this.groups[target][property] = value;
    return this;
  }

  /** Reads `key`, `key_tablet` and `key_mobile` and writes each to its breakpoint. */
  each(settings: Settings, key: string, property: string, convert: (value: unknown) => string | number | undefined): this {
    for (const [suffix, target] of DEVICES) this.set(property, convert(settings[key + suffix]), target);
    return this;
  }

  has(property: string): boolean {
    return property in this.groups.base;
  }

  build(): NodeStyle | undefined {
    const style: NodeStyle = {};
    if (Object.keys(this.groups.base).length > 0) style.base = this.groups.base;
    if (Object.keys(this.groups.hover).length > 0) style.hover = this.groups.hover;
    const responsive: Record<string, StyleDeclarations> = {};
    if (Object.keys(this.groups.tablet).length > 0) responsive.tablet = this.groups.tablet;
    if (Object.keys(this.groups.mobile).length > 0) responsive.mobile = this.groups.mobile;
    if (Object.keys(responsive).length > 0) style.responsive = responsive;
    return Object.keys(style).length > 0 ? style : undefined;
  }
}

/** A typography group: `<prefix>_typography: 'custom'` switches on `<prefix>_font_size` and friends. */
function typography(style: StyleBuilder, settings: Settings, prefix: string): void {
  if (settings[`${prefix}_typography`] !== 'custom') return;
  const key = (name: string) => `${prefix}_${name}`;
  style.set('fontFamily', text(settings[key('font_family')]));
  style.set('fontWeight', text(settings[key('font_weight')]));
  style.set('fontStyle', text(settings[key('font_style')]));
  style.set('textTransform', text(settings[key('text_transform')]));
  style.set('textDecoration', text(settings[key('text_decoration')]));
  style.each(settings, key('font_size'), 'fontSize', size);
  style.each(settings, key('letter_spacing'), 'letterSpacing', size);
  style.each(settings, key('word_spacing'), 'wordSpacing', size);
  style.each(settings, key('line_height'), 'lineHeight', (value) => {
    // A line height in `em` is a plain multiplier.
    if (isRecord(value) && value.unit === 'em') return withUnit(value.size, '');
    return size(value);
  });
}

function shadow(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const lengths = [value.horizontal, value.vertical, value.blur, value.spread].map((part) => withUnit(part ?? 0, 'px') ?? '0');
  const inset = value.position === 'inset' ? 'inset ' : '';
  return `${inset}${lengths.join(' ')} ${text(value.color) ?? 'rgba(0,0,0,0.5)'}`;
}

function background(style: StyleBuilder, settings: Settings, prefix: string): void {
  const key = (name: string) => `${prefix}background_${name}`;
  const kind = settings[key('background')];
  if (kind === 'classic') {
    style.set('backgroundColor', text(settings[key('color')]));
    for (const [suffix, target] of DEVICES) {
      const image = media(settings[key('image') + suffix]);
      if (image) style.set('backgroundImage', `url("${image.url.replace(/["\\\n]/g, encodeURIComponent)}")`, target);
      style.set('backgroundPosition', text(settings[key('position') + suffix]), target);
      style.set('backgroundSize', text(settings[key('size') + suffix]), target);
      style.set('backgroundRepeat', text(settings[key('repeat') + suffix]), target);
    }
    if (settings[key('attachment')] === 'fixed') style.set('backgroundAttachment', 'fixed');
  } else if (kind === 'gradient') {
    const from = text(settings[key('color')]) ?? 'transparent';
    const to = text(settings[key('color_b')]) ?? 'transparent';
    const fromStop = size(settings[key('color_stop')])?.replace(/px$/, '%') ?? '0%';
    const toStop = size(settings[key('color_b_stop')])?.replace(/px$/, '%') ?? '100%';
    const stops = `${from} ${fromStop === '0' ? '0%' : fromStop}, ${to} ${toStop}`;
    if (settings[key('gradient_type')] === 'radial') {
      style.set('backgroundImage', `radial-gradient(at ${text(settings[key('gradient_position')]) ?? 'center center'}, ${stops})`);
    } else {
      const angle = isRecord(settings[key('gradient_angle')]) ? Number((settings[key('gradient_angle')] as Settings).size) : 180;
      style.set('backgroundImage', `linear-gradient(${Number.isFinite(angle) ? angle : 180}deg, ${stops})`);
    }
  }
  if (settings[key('hover_background')] === 'classic') {
    style.set('backgroundColor', text(settings[key('hover_color')]), 'hover');
  }
}

function border(style: StyleBuilder, settings: Settings, prefix: string): void {
  const kind = text(settings[`${prefix}border_border`]);
  if (kind && kind !== 'none') {
    style.set('borderStyle', kind);
    style.each(settings, `${prefix}border_width`, 'borderWidth', box);
    style.set('borderColor', text(settings[`${prefix}border_color`]));
  }
  style.each(settings, `${prefix}border_radius`, 'borderRadius', box);
  if (settings[`${prefix}box_shadow_box_shadow_type`] === 'yes') {
    style.set('boxShadow', shadow(settings[`${prefix}box_shadow_box_shadow`]));
  }
}

const LEGACY_CLASS = /^(elementor|inqb|e-con)/i;

/** Spacing, background, border, classes, id, visibility and custom CSS shared by every element. */
function common(style: StyleBuilder, settings: Settings, widget: boolean): NodeMeta | undefined {
  const prefix = widget ? '_' : '';
  style.each(settings, `${prefix}margin`, 'margin', box);
  style.each(settings, `${prefix}padding`, 'padding', box);
  background(style, settings, prefix);
  border(style, settings, prefix);
  const zIndex = Number(settings[`${prefix}z_index`]);
  if (settings[`${prefix}z_index`] !== '' && settings[`${prefix}z_index`] !== undefined && Number.isFinite(zIndex)) {
    style.set('zIndex', zIndex);
  }

  const meta: NodeMeta = {};
  const classes = (text(settings._css_classes) ?? text(settings.css_classes) ?? '')
    .split(/\s+/)
    .filter((name) => name !== '' && !LEGACY_CLASS.test(name));
  if (classes.length > 0) meta.className = classes.join(' ');
  const htmlId = text(settings._element_id);
  if (htmlId && /^[A-Za-z][\w-]*$/.test(htmlId) && !LEGACY_CLASS.test(htmlId)) meta.htmlId = htmlId;
  const hiddenOn = (['desktop', 'tablet', 'mobile'] as const).filter((device) => isOn(settings[`hide_${device}`]));
  if (hiddenOn.length > 0) meta.hiddenOn = hiddenOn;
  const customCss = sanitizeCss(settings.custom_css);
  if (customCss) meta.customCss = customCss;
  return Object.keys(meta).length > 0 ? meta : undefined;
}

const LEGACY_SELECTOR = /[.#](elementor|inqb|e-con)/i;

// --- conversion ----------------------------------------------------------------

interface Context {
  warnings: LegacyImportResult['warnings'];
  ids: Set<string>;
  notedGlobals: boolean;
  notedDynamic: boolean;
  notedCss: boolean;
}

function noteLegacyCss(context: Context, css: string | undefined): void {
  if (context.notedCss || !css || !LEGACY_SELECTOR.test(css)) return;
  context.notedCss = true;
  context.warnings.push({
    message: 'Some custom CSS was carried over as written and targets class names of the old builder, which no longer exist; update its selectors.',
  });
}

function nextId(context: Context, wanted: unknown, suffix = ''): string {
  let id = typeof wanted === 'string' ? wanted.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  if (id !== '' && !/^[a-z]/.test(id)) id = `n${id}`;
  id = id === '' ? createId() : id + suffix;
  while (context.ids.has(id)) id = createId();
  context.ids.add(id);
  return id;
}

function makeNode(
  context: Context,
  element: Settings,
  type: string,
  props: Record<string, unknown>,
  style: StyleBuilder,
  meta: NodeMeta | undefined,
  children?: () => LoomNode[],
  idSuffix = '',
): LoomNode {
  const cleanProps: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) if (value !== undefined) cleanProps[name] = value;
  // The id is taken before the children are converted, so a parent keeps its own id when a
  // descendant carries the same one.
  const node: LoomNode = { id: nextId(context, element.id, idSuffix), type, props: cleanProps };
  const built = style.build();
  if (built) node.style = built;
  if (meta) node.meta = meta;
  if (children) node.children = children();
  return node;
}

const CONTAINER_TAGS = ['section', 'header', 'footer', 'main', 'article', 'aside', 'nav'];

function convertChildren(context: Context, element: Settings): LoomNode[] {
  const list = Array.isArray(element.elements) ? element.elements : [];
  return list.flatMap((child) => convertElement(context, child, false));
}

/** A boxed layout keeps its background full width and holds the content in a centred inner container. */
function boxed(context: Context, element: Settings, outer: StyleBuilder, inner: StyleBuilder, meta: NodeMeta | undefined, props: Record<string, unknown>, maxWidth: string): LoomNode {
  inner.set('width', '100%').set('maxWidth', maxWidth).set('marginLeft', 'auto').set('marginRight', 'auto');
  outer.set('display', 'flex').set('flexDirection', 'column');
  if (outer.has('minHeight')) inner.set('flexGrow', 1);
  return makeNode(context, element, 'container', props, outer, meta, () => [
    makeNode(context, element, 'container', {}, inner, undefined, () => convertChildren(context, element), 'i'),
  ]);
}

const SECTION_GAPS: Record<string, string> = { no: '0', narrow: '10px', extended: '30px', wide: '40px', wider: '60px' };

function convertSection(context: Context, element: Settings, settings: Settings, topLevel: boolean): LoomNode {
  const outer = new StyleBuilder();
  const meta = common(outer, settings, false);
  const tag = keyword(CONTAINER_TAGS)(settings.html_tag);
  if (settings.height === 'full') outer.set('minHeight', '100vh');
  else if (settings.height === 'min-height') outer.each(settings, 'custom_height', 'minHeight', size);

  const row = new StyleBuilder().set('display', 'flex').set('flexDirection', 'row');
  row.set('gap', settings.gap === 'custom' ? size(settings.gap_columns_custom) : (SECTION_GAPS[String(settings.gap)] ?? DEFAULT_GAP));
  row.set('alignItems', flexAlign(settings.column_position ?? settings.content_position));
  row.set('flexDirection', 'column', 'mobile');

  if (topLevel && settings.layout !== 'full_width') {
    return boxed(context, element, outer, row, meta, { tag }, size(settings.content_width) ?? DEFAULT_CONTENT_WIDTH);
  }
  // One container carries both the box styles and the row layout.
  copyStyle(outer, row.build());
  outer.set('width', '100%');
  return makeNode(context, element, 'container', { tag }, outer, meta, () => convertChildren(context, element));
}

function copyStyle(into: StyleBuilder, style: NodeStyle | undefined): void {
  if (!style) return;
  for (const [property, value] of Object.entries(style.base ?? {})) into.set(property, value);
  for (const [property, value] of Object.entries(style.hover ?? {})) into.set(property, value, 'hover');
  for (const target of ['tablet', 'mobile'] as const) {
    for (const [property, value] of Object.entries(style.responsive?.[target] ?? {})) into.set(property, value, target);
  }
}

function convertColumn(context: Context, element: Settings, settings: Settings): LoomNode {
  const style = new StyleBuilder().set('display', 'flex').set('flexDirection', 'column').set('minWidth', 0);
  const percent = (value: unknown) => (value === '' || value === undefined || value === null ? undefined : withUnit(value, '%'));
  style.set('width', percent(settings._inline_size) ?? percent(settings._column_size) ?? '100%');
  style.set('width', percent(settings._inline_size_tablet), 'tablet');
  style.set('width', percent(settings._inline_size_mobile) ?? '100%', 'mobile');
  style.set('gap', size(settings.space_between_widgets) ?? DEFAULT_GAP);
  style.each(settings, 'content_position', 'justifyContent', flexAlign);
  style.each(settings, 'align', 'alignItems', flexAlign);
  const meta = common(style, settings, false);
  return makeNode(context, element, 'container', { tag: keyword(CONTAINER_TAGS)(settings.html_tag) }, style, meta, () => convertChildren(context, element));
}

function gap(value: unknown): string | undefined {
  if (!isRecord(value)) return size(value);
  const unit = typeof value.unit === 'string' && value.unit !== '' ? value.unit : 'px';
  const row = withUnit(value.row, unit);
  const column = withUnit(value.column, unit);
  if (row !== undefined && column !== undefined) return row === column ? row : `${row} ${column}`;
  return size(value);
}

function gridTracks(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  if (value.unit === 'custom') return text(value.size);
  const count = Number(value.size);
  return Number.isInteger(count) && count > 0 ? `repeat(${count}, 1fr)` : undefined;
}

function convertContainer(context: Context, element: Settings, settings: Settings, topLevel: boolean): LoomNode {
  const layout = new StyleBuilder();
  if (settings.container_type === 'grid') {
    layout.set('display', 'grid');
    layout.each(settings, 'grid_columns_grid', 'gridTemplateColumns', gridTracks);
    layout.each(settings, 'grid_rows_grid', 'gridTemplateRows', gridTracks);
    layout.each(settings, 'grid_gaps', 'gap', gap);
    if (!layout.has('gap')) layout.set('gap', DEFAULT_GAP);
  } else {
    layout.set('display', 'flex').set('flexDirection', 'column').set('gap', DEFAULT_GAP);
    layout.each(settings, 'flex_direction', 'flexDirection', keyword(['row', 'column', 'row-reverse', 'column-reverse']));
    layout.each(settings, 'flex_justify_content', 'justifyContent', flexAlign);
    layout.each(settings, 'flex_align_items', 'alignItems', flexAlign);
    layout.each(settings, 'flex_wrap', 'flexWrap', keyword(['wrap', 'nowrap', 'wrap-reverse']));
    layout.each(settings, 'flex_gap', 'gap', gap);
  }

  const outer = new StyleBuilder();
  const meta = common(outer, settings, false);
  outer.each(settings, 'min_height', 'minHeight', size);
  outer.each(settings, 'width', 'width', size);
  if (!outer.has('width')) outer.set('width', '100%');
  const props = { tag: keyword(CONTAINER_TAGS)(settings.html_tag) };

  const isBoxed = settings.content_width === 'boxed' || (settings.content_width === undefined && topLevel);
  if (isBoxed) return boxed(context, element, outer, layout, meta, props, size(settings.boxed_width) ?? DEFAULT_CONTENT_WIDTH);
  copyStyle(outer, layout.build());
  return makeNode(context, element, 'container', props, outer, meta, () => convertChildren(context, element));
}

/** Sanitised HTML without the old builder's own class names (they style nothing here). */
function richText(value: unknown): string {
  return sanitizeHtml(text(value) ?? '').replace(/ class="([^"]*)"/g, (_, names: string) => {
    const kept = names.split(/\s+/).filter((name) => name !== '' && !LEGACY_CLASS.test(name));
    return kept.length > 0 ? ` class="${kept.join(' ')}"` : '';
  });
}

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Text that may hold inline markup: sanitised when it does, left alone when it is plain. */
const inlineText = (value: unknown): string | undefined => {
  const raw = text(value);
  return raw !== undefined && raw.includes('<') ? richText(raw) : raw;
};

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div', 'span', 'p'];

function tabItems(value: unknown): Array<{ title: string; content: string }> {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((item) => ({
    title: text(item.tab_title) ?? '',
    content: richText(item.tab_content),
  }));
}

function convertWidget(context: Context, element: Settings, settings: Settings): LoomNode {
  const widgetType = typeof element.widgetType === 'string' ? element.widgetType : '';
  const style = new StyleBuilder();
  const meta = common(style, settings, true);
  const node = (type: string, props: Record<string, unknown>) => makeNode(context, element, type, props, style, meta);

  switch (widgetType) {
    case 'heading': {
      style.each(settings, 'align', 'textAlign', textAlign).set('color', text(settings.title_color));
      typography(style, settings, 'typography');
      return node('heading', {
        text: inlineText(settings.title) ?? '',
        tag: keyword(HEADING_TAGS)(settings.header_size) ?? 'h2',
        link: link(settings.link),
      });
    }
    case 'text-editor': {
      style.each(settings, 'align', 'textAlign', textAlign).set('color', text(settings.text_color));
      typography(style, settings, 'typography');
      return node('text', { html: richText(settings.editor) });
    }
    case 'image': {
      style.each(settings, 'align', 'alignSelf', flexAlign);
      style.each(settings, 'width', 'width', size).each(settings, 'space', 'maxWidth', size);
      style.each(settings, 'image_border_radius', 'borderRadius', box);
      if (style.has('borderRadius')) style.set('overflow', 'hidden');
      const image = media(settings.image);
      const target = settings.link_to === 'custom' ? link(settings.link) : settings.link_to === 'file' && image ? { href: image.url } : undefined;
      return node('image', {
        image: image ?? { url: '' },
        caption: settings.caption_source === 'custom' ? text(settings.caption) : undefined,
        link: target,
      });
    }
    case 'button': {
      style.each(settings, 'align', 'alignSelf', flexAlign);
      style.set('color', text(settings.button_text_color)).set('backgroundColor', text(settings.background_color));
      style.set('color', text(settings.hover_color), 'hover');
      style.set('backgroundColor', text(settings.button_background_hover_color), 'hover');
      typography(style, settings, 'typography');
      style.each(settings, 'border_radius', 'borderRadius', box).each(settings, 'text_padding', 'padding', box);
      border(style, settings, '');
      const icon = iconName(settings.selected_icon);
      return node('button', {
        text: text(settings.text) ?? '',
        link: link(settings.link),
        icon,
        iconPosition: icon ? (settings.icon_align === 'right' || settings.icon_align === 'row-reverse' ? 'end' : 'start') : undefined,
      });
    }
    case 'spacer': {
      style.each(settings, 'space', 'height', size);
      if (!style.has('height')) style.set('height', '50px');
      return node('spacer', {});
    }
    case 'divider': {
      style.set('borderTopStyle', text(settings.style) ?? 'solid');
      style.set('borderTopWidth', size(settings.weight) ?? '1px');
      style.set('borderTopColor', text(settings.color));
      style.each(settings, 'width', 'width', size);
      if (!style.has('width')) style.set('width', '100%');
      const space = size(settings.gap) ?? '15px';
      style.set('marginTop', space).set('marginBottom', space);
      style.each(settings, 'align', 'alignSelf', flexAlign);
      return node('divider', {});
    }
    case 'video': {
      const kind = text(settings.video_type) ?? 'youtube';
      const source = kind === 'hosted' ? 'file' : kind;
      const hosted = isOn(settings.insert_url) ? settings.external_url : settings.hosted_url;
      const url = sanitizeUrl(source === 'file' ? (isRecord(hosted) ? String(hosted.url ?? '') : '') : (text(settings[`${kind}_url`]) ?? ''));
      const ratio = text(settings.aspect_ratio);
      if (ratio && /^\d{2,3}$/.test(ratio)) {
        const split = ratio.length === 3 ? 2 : 1;
        style.set('aspectRatio', `${ratio.slice(0, split)} / ${ratio.slice(split)}`);
      }
      if (source !== 'youtube' && source !== 'vimeo' && source !== 'file') break;
      return node('video', {
        source,
        url,
        autoplay: isOn(settings.autoplay),
        muted: isOn(settings.mute),
        loop: isOn(settings.loop),
        controls: settings.controls === undefined ? true : isOn(settings.controls),
      });
    }
    case 'icon': {
      style.set('color', text(settings.primary_color)).set('color', text(settings.hover_primary_color), 'hover');
      style.each(settings, 'size', 'fontSize', size).each(settings, 'align', 'alignSelf', flexAlign);
      return node('icon', { icon: iconName(settings.selected_icon) ?? 'star', link: link(settings.link) });
    }
    case 'icon-box': {
      style.each(settings, 'text_align', 'textAlign', textAlign);
      const position = text(settings.position);
      return node('icon-box', {
        icon: iconName(settings.selected_icon) ?? 'star',
        title: inlineText(settings.title_text) ?? '',
        text: richText(settings.description_text),
        titleTag: keyword(HEADING_TAGS)(settings.title_size) ?? 'h3',
        link: link(settings.link),
        iconPosition: position === 'left' ? 'start' : position === 'right' ? 'end' : 'top',
      });
    }
    case 'html':
      return node('html', { html: typeof settings.html === 'string' ? settings.html : '' });
    case 'tabs':
      return node('tabs', { items: tabItems(settings.tabs) });
    case 'accordion':
    case 'toggle':
      return node('accordion', { items: tabItems(settings.tabs) });
    case 'image-gallery':
    case 'gallery': {
      const source = Array.isArray(settings.wp_gallery) ? settings.wp_gallery : Array.isArray(settings.gallery) ? settings.gallery : [];
      const columns = Number(settings.gallery_columns ?? settings.columns);
      return node('gallery', {
        images: source.map(media).filter((image): image is MediaValue => image !== undefined),
        columns: Number.isInteger(columns) && columns > 0 ? columns : 4,
        link: settings.gallery_link === 'none' ? 'none' : 'file',
      });
    }
    default:
      break;
  }

  const label = widgetType || 'unknown';
  context.warnings.push({
    elementId: text(element.id),
    widgetType: label,
    message: `The widget "${label}" has no equivalent and was replaced with a placeholder.`,
  });
  const placeholder = node('html', { html: `<p><em>Unsupported widget: ${escapeHtml(label)}</em></p>` });
  placeholder.meta = { ...placeholder.meta, label: `Unsupported: ${label}` };
  return placeholder;
}

function convertElement(context: Context, input: unknown, topLevel: boolean): LoomNode[] {
  if (!isRecord(input)) return [];
  const settings: Settings = isRecord(input.settings) ? input.settings : {};
  if (isRecord(settings.__globals__) && Object.values(settings.__globals__).some(Boolean) && !context.notedGlobals) {
    context.notedGlobals = true;
    context.warnings.push({ message: 'Global colours and fonts are referenced by some elements and were not carried over; set them again or map them to design tokens.' });
  }
  if (isRecord(settings.__dynamic__) && Object.keys(settings.__dynamic__).length > 0 && !context.notedDynamic) {
    context.notedDynamic = true;
    context.warnings.push({ message: 'Dynamic values are used by some elements and were not carried over.' });
  }
  noteLegacyCss(context, text(settings.custom_css));
  switch (input.elType) {
    case 'section':
      return [convertSection(context, input, settings, topLevel)];
    case 'column':
      return [convertColumn(context, input, settings)];
    case 'container':
      return [convertContainer(context, input, settings, topLevel)];
    case 'widget':
      return [convertWidget(context, input, settings)];
    default: {
      // An element kind this importer does not know: keep whatever it contains.
      const children = convertChildren(context, input);
      context.warnings.push({
        elementId: text(input.id),
        message: `An element of the unknown kind "${String(input.elType)}" was ${children.length > 0 ? 'replaced by its content' : 'skipped'}.`,
      });
      return children;
    }
  }
}

/**
 * Converts page data exported from the existing InQ Builder (its stored JSON
 * element tree, or an exported template file) into a document. Layout elements
 * and the common widgets are mapped; anything unknown becomes an `html` widget
 * placeholder and a warning. Accepts the data as a parsed value or as a JSON string. Never throws.
 */
export function importLegacyBuilderData(data: unknown, key: string): LegacyImportResult {
  const context: Context = { warnings: [], ids: new Set(), notedGlobals: false, notedDynamic: false, notedCss: false };
  const document = createEmptyDocument(key);

  let source: unknown = data;
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source);
    } catch {
      context.warnings.push({ message: 'The data is not valid JSON.' });
      return { document, warnings: context.warnings };
    }
  }

  let elements: unknown[] | null = null;
  if (Array.isArray(source)) {
    elements = source;
  } else if (isRecord(source)) {
    if (Array.isArray(source.content)) elements = source.content;
    else if (typeof source.elType === 'string') elements = [source];
    else if (Array.isArray(source.elements)) elements = source.elements;
    const title = text(source.title);
    if (title) document.title = title;
    if (isRecord(source.page_settings)) {
      const pageTitle = text(source.page_settings.post_title);
      if (pageTitle && !document.title) document.title = pageTitle;
      const customCss = sanitizeCss(source.page_settings.custom_css);
      if (customCss) document.settings.customCss = customCss;
      noteLegacyCss(context, customCss);
    }
  }
  if (elements === null) {
    context.warnings.push({ message: 'No element list was found in the data.' });
    return { document, warnings: context.warnings };
  }

  document.root = elements.flatMap((element) => convertElement(context, element, true));
  for (const warning of context.warnings) {
    if (warning.elementId === undefined) delete warning.elementId;
  }
  return { document, warnings: context.warnings };
}
