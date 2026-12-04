import type { ElementType } from 'react';
import type { LinkValue, MediaValue } from '@mimicak/pageloom-core';
import { defineWidget } from '../bind';
import type { WidgetProps } from '../types';
import { joinClass, linkAttrs, mediaAlt, mediaUrl, px, toNumber, toText } from '../util';
import { Icon, useKit } from './kit';
import { RATIO_OPTIONS, clampNumber, safeColor, safeLength, safeRatio, safeTag, tagOptions } from './shared';

const BLOCK_TAGS = ['div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav'];
const BLOCK_TAG_OPTIONS = BLOCK_TAGS.map((tag) => ({ label: `<${tag}>`, value: tag }));

function blockTag(tag: unknown, fallback: string): ElementType {
  return (typeof tag === 'string' && BLOCK_TAGS.includes(tag) ? tag : fallback) as ElementType;
}

// --- columns -------------------------------------------------------------------

export interface ColumnsProps {
  /** Width ratio of each column, e.g. `1-1` (two equal) or `2-1` (two thirds, one third). */
  layout: string;
  gap: number;
  align: 'stretch' | 'start' | 'center' | 'end';
  /** Breakpoint id at and below which the columns stack, or `never`. */
  stackOn: string;
  reverseOnStack: boolean;
  tag: string;
}

const COLUMN_LAYOUTS: Array<{ label: string; value: string }> = [
  { label: '2 columns, equal', value: '1-1' },
  { label: '3 columns, equal', value: '1-1-1' },
  { label: '4 columns, equal', value: '1-1-1-1' },
  { label: '5 columns, equal', value: '1-1-1-1-1' },
  { label: '6 columns, equal', value: '1-1-1-1-1-1' },
  { label: '2 columns: 1/3 + 2/3', value: '1-2' },
  { label: '2 columns: 2/3 + 1/3', value: '2-1' },
  { label: '2 columns: 1/4 + 3/4', value: '1-3' },
  { label: '2 columns: 3/4 + 1/4', value: '3-1' },
  { label: '2 columns: 2/5 + 3/5', value: '2-3' },
  { label: '2 columns: 3/5 + 2/5', value: '3-2' },
  { label: '3 columns: wide middle', value: '1-2-1' },
  { label: '3 columns: wide first', value: '2-1-1' },
  { label: '3 columns: wide last', value: '1-1-2' },
  { label: '4 columns: wide first', value: '2-1-1-1' },
];

/** `2-1` -> `minmax(0,2fr) minmax(0,1fr)`. Anything that is not a list of small whole numbers gives two equal columns. */
export function columnTemplate(layout: unknown): string {
  const parts = /^[1-9](-[1-9]){0,11}$/.test(toText(layout)) ? toText(layout).split('-') : ['1', '1'];
  return parts.map((part) => `minmax(0,${part}fr)`).join(' ');
}

const ALIGN: Record<string, string> = { stretch: 'stretch', start: 'start', center: 'center', end: 'end' };

function Columns({ props, rootProps, children }: WidgetProps<ColumnsProps>) {
  const k = useKit('columns');
  const Tag = blockTag(props.tag, 'div');
  const stack = /^[a-z0-9_-]+$/i.test(toText(props.stackOn)) ? props.stackOn : 'never';
  return (
    <Tag
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(`stack-${stack}`, props.reverseOnStack && 'stack-reverse'))}
      style={k.vars({
        'col-tpl': columnTemplate(props.layout),
        'col-gap': px(props.gap, '0px'),
        'col-align': ALIGN[props.align] ?? 'stretch',
      })}
    >
      {children}
    </Tag>
  );
}

const column = (): { type: string; props: Record<string, unknown>; style: { base: Record<string, string> } } => ({
  type: 'container',
  props: { direction: 'column', gap: 16 },
  // The container's own default padding would make the columns narrower than the content around them.
  style: { base: { padding: '0px' } },
});

export const columns = defineWidget<ColumnsProps>({
  type: 'columns',
  title: 'Columns',
  description: 'Side-by-side columns in a width ratio you choose. They stack on small screens.',
  icon: 'columns-2',
  category: 'layout',
  keywords: ['column', 'row', 'split', 'two column', 'three column', 'side by side', 'layout'],
  component: Columns,
  container: true,
  controls: {
    layout: {
      type: 'select',
      label: 'Columns',
      description: 'Add or remove column containers to match. Extra ones wrap onto the next row.',
      options: COLUMN_LAYOUTS,
    },
    gap: { type: 'slider', label: 'Gap', min: 0, max: 120, step: 1, unit: 'px' },
    align: {
      type: 'select',
      label: 'Vertical alignment',
      options: [
        { label: 'Same height', value: 'stretch' },
        { label: 'Top', value: 'start' },
        { label: 'Middle', value: 'center' },
        { label: 'Bottom', value: 'end' },
      ],
    },
    stackOn: {
      type: 'select',
      label: 'Stack into one column',
      description: 'Uses the breakpoint ids of the site configuration.',
      options: [
        { label: 'On mobile', value: 'mobile' },
        { label: 'On tablet and smaller', value: 'tablet' },
        { label: 'Never', value: 'never' },
      ],
    },
    reverseOnStack: { type: 'toggle', label: 'Reverse the order when stacked', when: { field: 'stackOn', neq: 'never' } },
    tag: { type: 'select', label: 'HTML tag', options: BLOCK_TAG_OPTIONS },
  },
  defaultProps: { layout: '1-1', gap: 32, align: 'stretch', stackOn: 'mobile', reverseOnStack: false, tag: 'div' },
  defaultChildren: [column(), column()],
});

// --- section -------------------------------------------------------------------

export interface SectionProps {
  tag: string;
  /** Limit the content to `maxWidth` and centre it. */
  boxed: boolean;
  maxWidth: number;
  gap: number;
  /** A length such as `480px` or `70vh`. Empty: as tall as the content. */
  minHeight: string;
  verticalAlign: 'start' | 'center' | 'end';
  backgroundColor?: string;
  backgroundImage?: MediaValue;
  backgroundPosition: string;
  overlayColor?: string;
  /** 0 to 100. */
  overlayOpacity: number;
  tone: 'inherit' | 'light' | 'dark';
}

const POSITIONS = ['center', 'top', 'bottom', 'left', 'right'];
const VALIGN: Record<string, string> = { start: 'flex-start', center: 'center', end: 'flex-end' };

function Section({ props, rootProps, children }: WidgetProps<SectionProps>) {
  const k = useKit('section');
  const Tag = blockTag(props.tag, 'section');
  const image = mediaUrl(props.backgroundImage);
  const overlay = safeColor(props.overlayColor);
  const opacity = clampNumber(toNumber(props.overlayOpacity, 50), 0, 100) / 100;
  const tone = props.tone === 'light' || props.tone === 'dark' ? props.tone : null;
  // Every variable is always set: custom properties inherit, and sections can nest.
  const style = k.vars({
    'sec-bg': safeColor(props.backgroundColor) ?? 'transparent',
    'sec-max': props.boxed === false ? 'none' : px(props.maxWidth, '1140px'),
    'sec-gap': px(props.gap, '0px'),
    'sec-min': safeLength(props.minHeight) ?? '0px',
    'sec-valign': VALIGN[props.verticalAlign] ?? 'flex-start',
    'sec-pos': POSITIONS.includes(props.backgroundPosition) ? props.backgroundPosition : 'center',
    'sec-ov': overlay ?? 'transparent',
    'sec-ov-o': String(opacity),
  });
  return (
    <Tag {...rootProps} className={joinClass(rootProps.className, k.mod(tone, image && 'has-image'))} style={style}>
      {image ? (
        <img className={k.el('bg')} src={image} alt="" aria-hidden="true" loading="lazy" decoding="async" />
      ) : null}
      {overlay && opacity > 0 ? <div className={k.el('overlay')} aria-hidden="true" /> : null}
      <div className={k.el('inner')}>{children}</div>
    </Tag>
  );
}

export const section = defineWidget<SectionProps>({
  type: 'section',
  title: 'Section',
  description: 'A full-width band with a centred content area and an optional background image and overlay.',
  icon: 'panels-top-left',
  category: 'layout',
  keywords: ['band', 'row', 'full width', 'background', 'hero', 'stripe', 'wrapper'],
  component: Section,
  container: true,
  controls: [
    {
      id: 'content',
      title: 'Content',
      fields: {
        boxed: { type: 'toggle', label: 'Limit the content width' },
        maxWidth: {
          type: 'number',
          label: 'Content width',
          min: 200,
          max: 2400,
          step: 10,
          unit: 'px',
          when: { field: 'boxed', truthy: true },
        },
        gap: { type: 'slider', label: 'Gap between elements', min: 0, max: 120, step: 1, unit: 'px' },
        minHeight: {
          type: 'text',
          label: 'Minimum height',
          placeholder: '480px or 70vh',
          description: 'Leave empty to follow the content.',
        },
        verticalAlign: {
          type: 'select',
          label: 'Vertical alignment',
          options: [
            { label: 'Top', value: 'start' },
            { label: 'Middle', value: 'center' },
            { label: 'Bottom', value: 'end' },
          ],
          when: { field: 'minHeight', truthy: true },
        },
        tag: { type: 'select', label: 'HTML tag', options: BLOCK_TAG_OPTIONS },
      },
    },
    {
      id: 'background',
      title: 'Background',
      fields: {
        backgroundColor: { type: 'color', label: 'Colour' },
        backgroundImage: { type: 'media', label: 'Image' },
        backgroundPosition: {
          type: 'select',
          label: 'Image position',
          options: POSITIONS.map((value) => ({ label: value.charAt(0).toUpperCase() + value.slice(1), value })),
          when: { field: 'backgroundImage', truthy: true },
        },
        overlayColor: { type: 'color', label: 'Overlay colour', description: 'Laid over the image so text stays readable.' },
        overlayOpacity: {
          type: 'slider',
          label: 'Overlay strength',
          min: 0,
          max: 100,
          step: 1,
          unit: '%',
          when: { field: 'overlayColor', truthy: true },
        },
        tone: {
          type: 'select',
          label: 'Text colour',
          options: [
            { label: 'As on the rest of the page', value: 'inherit' },
            { label: 'Light (for dark backgrounds)', value: 'light' },
            { label: 'Dark (for light backgrounds)', value: 'dark' },
          ],
        },
      },
    },
  ],
  defaultProps: {
    tag: 'section',
    boxed: true,
    maxWidth: 1140,
    gap: 24,
    minHeight: '',
    verticalAlign: 'center',
    backgroundPosition: 'center',
    overlayOpacity: 50,
    tone: 'inherit',
  },
  defaultStyle: {
    base: { paddingTop: '72px', paddingBottom: '72px', paddingLeft: '24px', paddingRight: '24px' },
    responsive: { mobile: { paddingTop: '48px', paddingBottom: '48px', paddingLeft: '16px', paddingRight: '16px' } },
  },
});

// --- card ----------------------------------------------------------------------

export interface CardProps {
  image?: MediaValue;
  imageRatio: string;
  imagePosition: 'top' | 'start';
  title: string;
  titleTag: string;
  text: string;
  link?: LinkValue;
  linkLabel: string;
  variant: 'outline' | 'elevated' | 'plain';
}

function Card({ props, rootProps, children }: WidgetProps<CardProps>) {
  const k = useKit('card');
  const TitleTag = safeTag(props.titleTag, 'h3', ['p', 'div']);
  const src = mediaUrl(props.image);
  const link = linkAttrs(props.link);
  const ratio = safeRatio(props.imageRatio, '16 / 9');
  const title = <span {...k.inline('title')}>{toText(props.title)}</span>;
  return (
    <article
      {...rootProps}
      className={joinClass(
        rootProps.className,
        k.mod(props.variant || 'outline', props.imagePosition === 'start' && 'side'),
      )}
      style={k.vars({ 'card-ratio': ratio })}
    >
      {src ? (
        <div className={k.el('media')}>
          <img className={k.el('img')} src={src} alt={mediaAlt(props.image)} loading="lazy" decoding="async" />
        </div>
      ) : null}
      <div className={k.el('body')}>
        {props.title || k.editing ? (
          <TitleTag className={k.el('title')}>
            {link ? (
              <a {...link} className={k.el('title-link')}>
                {title}
              </a>
            ) : (
              title
            )}
          </TitleTag>
        ) : null}
        {props.text || k.editing ? (
          <p className={k.el('text')} {...k.inline('text')}>
            {toText(props.text)}
          </p>
        ) : null}
        <div className={k.el('content')}>{children}</div>
        {link && props.linkLabel ? (
          <a {...link} className={k.el('more')} aria-label={`${toText(props.linkLabel)}: ${toText(props.title)}`}>
            <span {...k.inline('linkLabel')}>{toText(props.linkLabel)}</span>
            <Icon name="arrow-right" />
          </a>
        ) : null}
      </div>
    </article>
  );
}

export const card = defineWidget<CardProps>({
  type: 'card',
  title: 'Card',
  description: 'An image, a title and a text in a box. Other elements can be dropped inside it.',
  icon: 'id-card',
  category: 'content',
  keywords: ['box', 'tile', 'post', 'teaser', 'panel'],
  component: Card,
  container: true,
  controls: [
    {
      id: 'content',
      title: 'Content',
      fields: {
        image: { type: 'media', label: 'Image' },
        title: { type: 'text', label: 'Title', inline: true },
        text: { type: 'textarea', label: 'Text', inline: true },
        link: { type: 'link', label: 'Link' },
        linkLabel: { type: 'text', label: 'Link label', inline: true, when: { field: 'link', truthy: true } },
      },
    },
    {
      id: 'look',
      title: 'Look',
      fields: {
        variant: {
          type: 'select',
          label: 'Frame',
          options: [
            { label: 'Outline', value: 'outline' },
            { label: 'Shadow', value: 'elevated' },
            { label: 'None', value: 'plain' },
          ],
        },
        imagePosition: {
          type: 'select',
          label: 'Image position',
          options: [
            { label: 'Above the text', value: 'top' },
            { label: 'Beside the text', value: 'start' },
          ],
        },
        imageRatio: { type: 'select', label: 'Image shape', options: RATIO_OPTIONS },
        titleTag: { type: 'select', label: 'Title tag', options: tagOptions(['p', 'div']) },
      },
    },
  ],
  defaultProps: {
    imageRatio: '16 / 9',
    imagePosition: 'top',
    title: 'Card title',
    titleTag: 'h3',
    text: 'A short description that tells people what this card is about.',
    linkLabel: 'Read more',
    variant: 'outline',
  },
});
