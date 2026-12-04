import type { NodeStyle, NodeTemplate, StyleDeclarations } from '@mimicak/pageloom-core';

type Props = Record<string, unknown>;
type Extra = Omit<NodeTemplate, 'type' | 'props'>;

/** A template node. */
export function el(type: string, props: Props = {}, extra: Extra = {}): NodeTemplate {
  return { type, props, ...extra };
}

/**
 * A one-pixel, translucent grey image. Blocks use it where a picture belongs,
 * so that they keep their shape on any background until a real image is chosen.
 */
export const PLACEHOLDER_IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOor6/XAwAEqgGshRryiQAAAABJRU5ErkJggg==';

/** A tint that reads as "slightly different from the page" on light and on dark backgrounds. */
export const TINT = 'rgba(127, 127, 127, 0.1)';
export const HAIRLINE = '1px solid rgba(127, 127, 127, 0.28)';

const BAND_STYLE: NodeStyle = {
  base: { paddingTop: '88px', paddingBottom: '88px', paddingLeft: '24px', paddingRight: '24px' },
  responsive: {
    tablet: { paddingTop: '64px', paddingBottom: '64px' },
    mobile: { paddingTop: '48px', paddingBottom: '48px', paddingLeft: '16px', paddingRight: '16px' },
  },
};

function mergeStyle(first: NodeStyle, second: NodeStyle | undefined): NodeStyle {
  if (!second) return first;
  const responsive: Record<string, StyleDeclarations> = { ...first.responsive };
  for (const [id, declarations] of Object.entries(second.responsive ?? {})) {
    responsive[id] = { ...responsive[id], ...declarations };
  }
  return {
    base: { ...first.base, ...second.base },
    ...(first.hover || second.hover ? { hover: { ...first.hover, ...second.hover } } : {}),
    responsive,
  };
}

/** A full-width `section` with the blocks' shared vertical rhythm. */
export function band(label: string, children: NodeTemplate[], props: Props = {}, style?: NodeStyle): NodeTemplate {
  return el('section', { gap: 48, ...props }, { children, style: mergeStyle(BAND_STYLE, style), meta: { label } });
}

/** A flex container without the widget's default padding. */
export function box(children: NodeTemplate[], props: Props = {}, style: NodeStyle = {}, label?: string): NodeTemplate {
  return el(
    'container',
    { direction: 'column', gap: 16, ...props },
    {
      children,
      style: { ...style, base: { padding: '0px', ...style.base } },
      ...(label ? { meta: { label } } : {}),
    },
  );
}

const TITLE_SIZES: Record<string, NodeStyle> = {
  h1: {
    base: { fontSize: '3.25rem', lineHeight: 1.08, letterSpacing: '-0.02em' },
    responsive: { tablet: { fontSize: '2.625rem' }, mobile: { fontSize: '2.125rem' } },
  },
  h2: {
    base: { fontSize: '2.25rem', lineHeight: 1.15, letterSpacing: '-0.015em' },
    responsive: { tablet: { fontSize: '2rem' }, mobile: { fontSize: '1.75rem' } },
  },
  h3: { base: { fontSize: '1.25rem', lineHeight: 1.3 } },
};

export function title(text: string, tag: 'h1' | 'h2' | 'h3' = 'h2', style: StyleDeclarations = {}): NodeTemplate {
  const size = TITLE_SIZES[tag] ?? {};
  return el('heading', { text, tag }, { style: { ...size, base: { ...size.base, ...style } } });
}

/** A paragraph in the larger, quieter "lead" style. */
export function lead(text: string, style: StyleDeclarations = {}): NodeTemplate {
  return el(
    'text',
    { html: `<p>${text}</p>` },
    { style: { base: { fontSize: '1.125rem', lineHeight: 1.6, opacity: 0.8, maxWidth: '640px', ...style } } },
  );
}

export function eyebrow(text: string): NodeTemplate {
  return el('badge', { text, variant: 'neutral', look: 'soft', shape: 'pill', size: 'md' });
}

/** Eyebrow, title and lead, centred: the opening of most blocks. */
export function intro(heading: string, text?: string, badge?: string, tag: 'h1' | 'h2' = 'h2'): NodeTemplate {
  const children: NodeTemplate[] = [];
  // The badge aligns itself to the start by default; centre it with the rest of the intro.
  if (badge) children.push({ ...eyebrow(badge), style: { base: { alignSelf: 'center' } } });
  children.push(title(heading, tag, { textAlign: 'center' }));
  if (text) children.push(lead(text, { textAlign: 'center' }));
  return box(children, { align: 'center', gap: 16 }, { base: { textAlign: 'center' } }, 'Intro');
}

export function button(text: string, variant: 'solid' | 'outline' | 'ghost' = 'solid', props: Props = {}, style?: NodeStyle): NodeTemplate {
  return el('button', { text, variant, size: 'lg', link: { href: '#' }, ...props }, style ? { style } : {});
}

/** One or two buttons in a row that wraps. */
export function actions(children: NodeTemplate[], justify: 'flex-start' | 'center' = 'flex-start'): NodeTemplate {
  return box(children, { direction: 'row', wrap: true, gap: 12, justify, align: 'center' }, {}, 'Buttons');
}

/** A picture placeholder with a fixed shape. */
export function picture(alt: string, ratio = '4 / 3'): NodeTemplate {
  return el(
    'image',
    { image: { url: PLACEHOLDER_IMAGE, alt }, alt, fit: 'cover', lazy: true },
    { style: { base: { aspectRatio: ratio, width: '100%', borderRadius: '16px', overflow: 'hidden' } } },
  );
}

/** A `grid` that goes from `columns` to two to one column as the screen narrows. */
export function tiles(columns: number, children: NodeTemplate[], gap = 32, tabletColumns = 2): NodeTemplate {
  return el(
    'grid',
    { columns, gap },
    {
      children,
      style: {
        responsive: {
          tablet: { gridTemplateColumns: `repeat(${tabletColumns}, minmax(0, 1fr))` },
          mobile: { gridTemplateColumns: 'minmax(0, 1fr)' },
        },
      },
    },
  );
}

/** A bordered box, for content that should read as one unit. */
export function panel(children: NodeTemplate[], props: Props = {}, style: StyleDeclarations = {}): NodeTemplate {
  return box(children, { gap: 16, ...props }, { base: { padding: '28px', border: HAIRLINE, borderRadius: '16px', ...style } });
}
