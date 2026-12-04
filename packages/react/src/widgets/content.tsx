import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { sanitizeHtml, type LinkValue, type MediaValue } from '@mimicak/pageloom-core';
import { defineWidget } from '../bind';
import type { WidgetProps } from '../types';
import { joinClass, linkAttrs, mediaAlt, mediaUrl, px, toArray, toNumber, toText } from '../util';
import { Icon, useIsoLayoutEffect, useKit } from './kit';
import { RATIO_OPTIONS, clampNumber, copyText, safeColor, safeRatio, safeTag, tagOptions } from './shared';

// --- icon list -----------------------------------------------------------------

export interface IconListItem {
  text: string;
  icon?: string;
  link?: LinkValue;
}

export interface IconListProps {
  items: IconListItem[];
  /** Used by items that have no icon of their own. */
  icon: string;
  layout: 'vertical' | 'inline';
  iconColor?: string;
  iconSize: number;
  gap: number;
  divider: boolean;
}

function IconList({ props, rootProps }: WidgetProps<IconListProps>) {
  const k = useKit('icon-list');
  const items = toArray<IconListItem>(props.items);
  return (
    <ul
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.layout === 'inline' ? 'inline' : 'vertical', props.divider && 'divided'))}
      style={k.vars({
        'il-color': safeColor(props.iconColor) ?? 'currentColor',
        'il-size': px(props.iconSize, '1.1em'),
        'il-gap': px(props.gap, '10px'),
      })}
    >
      {items.map((item, index) => {
        const link = linkAttrs(item.link);
        const content = (
          <>
            <span className={k.el('icon')}>
              <Icon name={item.icon || props.icon} fallback="check" />
            </span>
            <span className={k.el('text')}>{toText(item.text)}</span>
          </>
        );
        return (
          <li key={index} className={k.el('item')}>
            {link ? (
              <a {...link} className={k.el('row', 'link')}>
                {content}
              </a>
            ) : (
              <span className={k.el('row')}>{content}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export const iconList = defineWidget<IconListProps>({
  type: 'icon-list',
  title: 'Icon list',
  description: 'A list where every line starts with an icon.',
  icon: 'list-checks',
  category: 'content',
  keywords: ['list', 'bullets', 'checklist', 'features', 'check'],
  component: IconList,
  controls: {
    items: {
      type: 'repeater',
      label: 'Items',
      itemLabel: 'text',
      fields: {
        text: { type: 'text', label: 'Text' },
        icon: { type: 'icon', label: 'Icon', description: 'Leave empty to use the list icon.' },
        link: { type: 'link', label: 'Link' },
      },
    },
    icon: { type: 'icon', label: 'List icon' },
    layout: {
      type: 'select',
      label: 'Layout',
      options: [
        { label: 'One per line', value: 'vertical' },
        { label: 'In a row', value: 'inline' },
      ],
    },
    iconColor: { type: 'color', label: 'Icon colour' },
    iconSize: { type: 'slider', label: 'Icon size', min: 10, max: 48, step: 1, unit: 'px' },
    gap: { type: 'slider', label: 'Space between items', min: 0, max: 48, step: 1, unit: 'px' },
    divider: { type: 'toggle', label: 'Lines between items', when: { field: 'layout', eq: 'vertical' } },
  },
  defaultProps: {
    items: [{ text: 'First point' }, { text: 'Second point' }, { text: 'Third point' }],
    icon: 'check',
    layout: 'vertical',
    iconSize: 18,
    gap: 10,
    divider: false,
  },
});

// --- image box -----------------------------------------------------------------

export interface ImageBoxProps {
  image?: MediaValue;
  title: string;
  text: string;
  titleTag: string;
  link?: LinkValue;
  imagePosition: 'top' | 'start' | 'end';
  ratio: string;
  align: 'start' | 'center';
}

function ImageBox({ props, rootProps }: WidgetProps<ImageBoxProps>) {
  const k = useKit('image-box');
  const TitleTag = safeTag(props.titleTag, 'h3', ['p', 'div']);
  const src = mediaUrl(props.image);
  const link = linkAttrs(props.link);
  const img = src ? (
    <img className={k.el('img')} src={src} alt={mediaAlt(props.image)} loading="lazy" decoding="async" />
  ) : k.editing ? (
    <span className={k.el('placeholder')}>
      <Icon name="image" />
    </span>
  ) : null;
  const title = <span {...k.inline('title')}>{toText(props.title)}</span>;
  return (
    <div
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.imagePosition || 'top', props.align === 'center' && 'center'))}
      style={k.vars({ 'imb-ratio': safeRatio(props.ratio) })}
    >
      {img ? (
        <div className={k.el('media')}>
          {link ? (
            <a {...link} className={k.el('media-link')} tabIndex={-1} aria-hidden="true">
              {img}
            </a>
          ) : (
            img
          )}
        </div>
      ) : null}
      <div className={k.el('body')}>
        <TitleTag className={k.el('title')}>
          {link ? (
            <a {...link} className={k.el('link')}>
              {title}
            </a>
          ) : (
            title
          )}
        </TitleTag>
        {props.text || k.editing ? (
          <p className={k.el('text')} {...k.inline('text')}>
            {toText(props.text)}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export const imageBox = defineWidget<ImageBoxProps>({
  type: 'image-box',
  title: 'Image box',
  description: 'An image with a title and a short text.',
  icon: 'image-plus',
  category: 'content',
  keywords: ['feature', 'teaser', 'photo', 'service'],
  component: ImageBox,
  controls: {
    image: { type: 'media', label: 'Image' },
    title: { type: 'text', label: 'Title', inline: true },
    text: { type: 'textarea', label: 'Text', inline: true },
    link: { type: 'link', label: 'Link' },
    imagePosition: {
      type: 'select',
      label: 'Image position',
      options: [
        { label: 'Above', value: 'top' },
        { label: 'Before', value: 'start' },
        { label: 'After', value: 'end' },
      ],
    },
    ratio: { type: 'select', label: 'Image shape', options: RATIO_OPTIONS },
    align: {
      type: 'select',
      label: 'Alignment',
      options: [
        { label: 'Start', value: 'start' },
        { label: 'Centre', value: 'center' },
      ],
    },
    titleTag: { type: 'select', label: 'Title tag', options: tagOptions(['p', 'div']) },
  },
  defaultProps: {
    title: 'Image box title',
    text: 'A sentence or two that goes with the image.',
    titleTag: 'h3',
    imagePosition: 'top',
    ratio: '4 / 3',
    align: 'start',
  },
});

// --- star rating ---------------------------------------------------------------

export interface StarRatingProps {
  rating: number;
  max: number;
  size: number;
  color?: string;
  showValue: boolean;
  label: string;
}

function StarRating({ props, rootProps }: WidgetProps<StarRatingProps>) {
  const k = useKit('star-rating');
  const max = clampNumber(Math.round(toNumber(props.max, 5)), 1, 10);
  const rating = clampNumber(toNumber(props.rating, 0), 0, max);
  const shown = Number.isInteger(rating) ? String(rating) : rating.toFixed(1);
  return (
    <div
      {...rootProps}
      style={k.vars({ 'sr-size': px(props.size, '20px'), 'sr-color': safeColor(props.color) ?? '#f59e0b' })}
    >
      <span className={k.el('stars')} role="img" aria-label={`${shown} out of ${max} stars`}>
        {Array.from({ length: max }, (_, index) => {
          const fill = clampNumber(rating - index, 0, 1);
          return (
            <span key={index} className={k.el('star')}>
              <Icon name="star" className={k.el('empty')} />
              {fill > 0 ? (
                <span className={k.el('fill')} style={{ width: `${Math.round(fill * 100)}%` }}>
                  <Icon name="star" className={k.el('full')} />
                </span>
              ) : null}
            </span>
          );
        })}
      </span>
      {props.showValue ? (
        <span className={k.el('value')} aria-hidden="true">
          {shown}
        </span>
      ) : null}
      {props.label || k.editing ? (
        <span className={k.el('label')} {...k.inline('label')}>
          {toText(props.label)}
        </span>
      ) : null}
    </div>
  );
}

export const starRating = defineWidget<StarRatingProps>({
  type: 'star-rating',
  title: 'Star rating',
  description: 'A score shown as stars, with half stars.',
  icon: 'star-half',
  category: 'content',
  keywords: ['stars', 'review', 'score', 'rating'],
  component: StarRating,
  controls: {
    rating: { type: 'slider', label: 'Rating', min: 0, max: 10, step: 0.1 },
    max: { type: 'slider', label: 'Number of stars', min: 1, max: 10, step: 1 },
    showValue: { type: 'toggle', label: 'Show the number' },
    label: { type: 'text', label: 'Label', inline: true, placeholder: 'from 1,200 reviews' },
    size: { type: 'slider', label: 'Star size', min: 10, max: 64, step: 1, unit: 'px' },
    color: { type: 'color', label: 'Star colour' },
  },
  defaultProps: { rating: 4.5, max: 5, size: 20, showValue: true, label: '' },
});

// --- blockquote ----------------------------------------------------------------

export interface BlockquoteProps {
  quote: string;
  author: string;
  source: string;
  sourceLink?: LinkValue;
  variant: 'bar' | 'mark' | 'plain';
  align: 'start' | 'center';
}

function Blockquote({ props, rootProps }: WidgetProps<BlockquoteProps>) {
  const k = useKit('blockquote');
  const link = linkAttrs(props.sourceLink);
  const source = <cite {...k.inline('source')}>{toText(props.source)}</cite>;
  const hasAuthor = !!props.author || k.editing;
  const hasSource = !!props.source || k.editing;
  return (
    <figure
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.variant || 'bar', props.align === 'center' && 'center'))}
    >
      {props.variant === 'mark' ? (
        <span className={k.el('mark')} aria-hidden="true">
          <Icon name="quote" />
        </span>
      ) : null}
      <blockquote className={k.el('quote')} cite={link?.href}>
        <p className={k.el('text')} {...k.inline('quote')}>
          {toText(props.quote)}
        </p>
      </blockquote>
      {hasAuthor || hasSource ? (
        <figcaption className={k.el('caption')}>
          {hasAuthor ? (
            <span className={k.el('author')} {...k.inline('author')}>
              {toText(props.author)}
            </span>
          ) : null}
          {hasSource ? (
            <span className={k.el('source')}>
              {link ? (
                <a {...link} className={k.el('link')}>
                  {source}
                </a>
              ) : (
                source
              )}
            </span>
          ) : null}
        </figcaption>
      ) : null}
    </figure>
  );
}

export const blockquote = defineWidget<BlockquoteProps>({
  type: 'blockquote',
  title: 'Blockquote',
  description: 'A quotation with its author and source.',
  icon: 'text-quote',
  category: 'content',
  keywords: ['quote', 'citation', 'pull quote'],
  component: Blockquote,
  controls: {
    quote: { type: 'textarea', label: 'Quote', inline: true },
    author: { type: 'text', label: 'Author', inline: true },
    source: { type: 'text', label: 'Source', inline: true, placeholder: 'Book, article or company' },
    sourceLink: { type: 'link', label: 'Link to the source' },
    variant: {
      type: 'select',
      label: 'Look',
      options: [
        { label: 'Line at the side', value: 'bar' },
        { label: 'Quotation mark', value: 'mark' },
        { label: 'Plain', value: 'plain' },
      ],
    },
    align: {
      type: 'select',
      label: 'Alignment',
      options: [
        { label: 'Start', value: 'start' },
        { label: 'Centre', value: 'center' },
      ],
    },
  },
  defaultProps: {
    quote: 'Simple things should be simple, complex things should be possible.',
    author: 'Alan Kay',
    source: '',
    variant: 'bar',
    align: 'start',
  },
});

// --- table ---------------------------------------------------------------------

export interface TableRow {
  /** The cells of the row, separated by `|`. */
  cells: string;
}

export interface TableProps {
  caption: string;
  rows: TableRow[];
  headerRow: boolean;
  headerColumn: boolean;
  striped: boolean;
  bordered: boolean;
  compact: boolean;
}

/** `a | b \| c | d` -> `['a', 'b | c', 'd']`. */
export function splitCells(row: unknown): string[] {
  return toText(row)
    .split(/(?<!\\)\|/)
    .map((cell) => cell.replace(/\\\|/g, '|').trim());
}

function Table({ props, rootProps }: WidgetProps<TableProps>) {
  const k = useKit('table');
  const rows = toArray<TableRow>(props.rows).map((row) => splitCells(row.cells));
  const width = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const padded = rows.map((row) => [...row, ...Array.from({ length: width - row.length }, () => '')]);
  const head = props.headerRow ? padded[0] : undefined;
  const body = props.headerRow ? padded.slice(1) : padded;
  const caption = toText(props.caption);
  return (
    // The scrolling box is focusable so that keyboard users can scroll a wide table.
    <div
      {...rootProps}
      className={joinClass(
        rootProps.className,
        k.mod(props.striped && 'striped', props.bordered && 'bordered', props.compact && 'compact'),
      )}
      role="region"
      aria-label={caption || 'Table'}
      tabIndex={0}
    >
      <table className={k.el('table')}>
        {caption || k.editing ? (
          <caption className={k.el('caption')} {...k.inline('caption')}>
            {caption}
          </caption>
        ) : null}
        {head ? (
          <thead>
            <tr>
              {head.map((cell, index) => (
                <th key={index} scope="col" className={k.el('cell', 'head')}>
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={rowIndex} className={k.el('row')}>
              {row.map((cell, index) =>
                props.headerColumn && index === 0 ? (
                  <th key={index} scope="row" className={k.el('cell', 'head')}>
                    {cell}
                  </th>
                ) : (
                  <td key={index} className={k.el('cell')}>
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const table = defineWidget<TableProps>({
  type: 'table',
  title: 'Table',
  description: 'Rows and columns of text. Wide tables scroll sideways on small screens.',
  icon: 'table',
  category: 'content',
  keywords: ['data', 'grid', 'rows', 'columns', 'comparison', 'spreadsheet'],
  component: Table,
  controls: {
    rows: {
      type: 'repeater',
      label: 'Rows',
      itemLabel: 'cells',
      fields: {
        cells: {
          type: 'text',
          label: 'Cells',
          description: 'Separate the cells with a vertical bar: Name | Price | Stock',
        },
      },
    },
    headerRow: { type: 'toggle', label: 'First row is a header' },
    headerColumn: { type: 'toggle', label: 'First column is a header' },
    striped: { type: 'toggle', label: 'Striped rows' },
    bordered: { type: 'toggle', label: 'Lines between columns' },
    compact: { type: 'toggle', label: 'Compact spacing' },
    caption: { type: 'text', label: 'Caption', inline: true, description: 'Names the table for screen readers.' },
  },
  defaultProps: {
    caption: '',
    rows: [
      { cells: 'Plan | Projects | Support' },
      { cells: 'Starter | 3 | Email' },
      { cells: 'Team | 20 | Email and chat' },
      { cells: 'Business | Unlimited | Dedicated contact' },
    ],
    headerRow: true,
    headerColumn: false,
    striped: true,
    bordered: false,
    compact: false,
  },
});

// --- timeline ------------------------------------------------------------------

export interface TimelineItem {
  date: string;
  title: string;
  text: string;
}

export interface TimelineProps {
  items: TimelineItem[];
  layout: 'start' | 'alternate';
  titleTag: string;
  color?: string;
}

function Timeline({ props, rootProps }: WidgetProps<TimelineProps>) {
  const k = useKit('timeline');
  const items = toArray<TimelineItem>(props.items);
  const TitleTag = safeTag(props.titleTag, 'h3', ['p', 'div']);
  return (
    <ol
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.layout === 'alternate' ? 'alternate' : 'start'))}
      style={k.vars({ 'tl-color': safeColor(props.color) ?? 'currentColor' })}
    >
      {items.map((item, index) => (
        <li key={index} className={k.el('item')}>
          <span className={k.el('marker')} aria-hidden="true" />
          <div className={k.el('body')}>
            {item.date ? <span className={k.el('date')}>{toText(item.date)}</span> : null}
            <TitleTag className={k.el('title')}>{toText(item.title)}</TitleTag>
            {item.text ? <p className={k.el('text')}>{toText(item.text)}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export const timeline = defineWidget<TimelineProps>({
  type: 'timeline',
  title: 'Timeline',
  description: 'Events in order along a line.',
  icon: 'milestone',
  category: 'content',
  keywords: ['history', 'roadmap', 'events', 'chronology', 'milestones'],
  component: Timeline,
  controls: {
    items: {
      type: 'repeater',
      label: 'Events',
      itemLabel: 'title',
      fields: {
        date: { type: 'text', label: 'Date or label' },
        title: { type: 'text', label: 'Title' },
        text: { type: 'textarea', label: 'Text' },
      },
    },
    layout: {
      type: 'select',
      label: 'Layout',
      options: [
        { label: 'Line at the side', value: 'start' },
        { label: 'Line in the middle (wide screens)', value: 'alternate' },
      ],
    },
    titleTag: { type: 'select', label: 'Title tag', options: tagOptions(['p', 'div']) },
    color: { type: 'color', label: 'Line colour' },
  },
  defaultProps: {
    items: [
      { date: '2021', title: 'The idea', text: 'Where it all started.' },
      { date: '2023', title: 'First release', text: 'The first customers came on board.' },
      { date: 'Today', title: 'Growing', text: 'A team and a product people rely on.' },
    ],
    layout: 'start',
    titleTag: 'h3',
  },
});

// --- team member ---------------------------------------------------------------

export interface TeamLink {
  label: string;
  icon: string;
  link?: LinkValue;
}

export interface TeamMemberProps {
  photo?: MediaValue;
  name: string;
  role: string;
  bio: string;
  links: TeamLink[];
  layout: 'vertical' | 'horizontal';
  align: 'start' | 'center';
  photoShape: 'circle' | 'rounded' | 'square';
  nameTag: string;
}

function TeamMember({ props, rootProps }: WidgetProps<TeamMemberProps>) {
  const k = useKit('team-member');
  const NameTag = safeTag(props.nameTag, 'h3', ['p', 'div']);
  const src = mediaUrl(props.photo);
  const links = toArray<TeamLink>(props.links);
  return (
    <article
      {...rootProps}
      className={joinClass(
        rootProps.className,
        k.mod(
          props.layout === 'horizontal' ? 'horizontal' : 'vertical',
          props.align === 'start' ? 'start' : 'center',
          `photo-${props.photoShape || 'circle'}`,
        ),
      )}
    >
      {src ? (
        <img className={k.el('photo')} src={src} alt={mediaAlt(props.photo, toText(props.name))} loading="lazy" decoding="async" />
      ) : (
        <span className={k.el('photo', 'empty')} aria-hidden="true">
          <Icon name="user-round" />
        </span>
      )}
      <div className={k.el('body')}>
        <NameTag className={k.el('name')} {...k.inline('name')}>
          {toText(props.name)}
        </NameTag>
        {props.role || k.editing ? (
          <p className={k.el('role')} {...k.inline('role')}>
            {toText(props.role)}
          </p>
        ) : null}
        {props.bio || k.editing ? (
          <p className={k.el('bio')} {...k.inline('bio')}>
            {toText(props.bio)}
          </p>
        ) : null}
        {links.length > 0 ? (
          <ul className={k.el('links')}>
            {links.map((item, index) => {
              const link = linkAttrs(item.link);
              if (!link) return null;
              const label = `${toText(item.label) || 'Link'}: ${toText(props.name)}`;
              return (
                <li key={index}>
                  <a {...link} className={k.el('link')} aria-label={label} title={toText(item.label) || undefined}>
                    <Icon name={item.icon} fallback="link" />
                  </a>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </article>
  );
}

export const teamMember = defineWidget<TeamMemberProps>({
  type: 'team-member',
  title: 'Team member',
  description: 'A photo, a name, a role and links for one person.',
  icon: 'user-round',
  category: 'content',
  keywords: ['person', 'staff', 'profile', 'author', 'people', 'bio'],
  component: TeamMember,
  controls: {
    photo: { type: 'media', label: 'Photo' },
    name: { type: 'text', label: 'Name', inline: true },
    role: { type: 'text', label: 'Role', inline: true },
    bio: { type: 'textarea', label: 'About', inline: true },
    links: {
      type: 'repeater',
      label: 'Links',
      itemLabel: 'label',
      fields: {
        label: { type: 'text', label: 'Name', description: 'Read by screen readers, e.g. "Email".' },
        icon: { type: 'icon', label: 'Icon' },
        link: { type: 'link', label: 'Link' },
      },
    },
    layout: {
      type: 'select',
      label: 'Layout',
      options: [
        { label: 'Photo above', value: 'vertical' },
        { label: 'Photo at the side', value: 'horizontal' },
      ],
    },
    align: {
      type: 'select',
      label: 'Alignment',
      options: [
        { label: 'Centre', value: 'center' },
        { label: 'Start', value: 'start' },
      ],
      when: { field: 'layout', eq: 'vertical' },
    },
    photoShape: {
      type: 'select',
      label: 'Photo shape',
      options: [
        { label: 'Circle', value: 'circle' },
        { label: 'Rounded', value: 'rounded' },
        { label: 'Square', value: 'square' },
      ],
    },
    nameTag: { type: 'select', label: 'Name tag', options: tagOptions(['p', 'div']) },
  },
  defaultProps: {
    name: 'Sam Rivera',
    role: 'Product designer',
    bio: '',
    links: [{ label: 'Email', icon: 'mail', link: { href: '#' } }],
    layout: 'vertical',
    align: 'center',
    photoShape: 'circle',
    nameTag: 'h3',
  },
});

// --- steps ---------------------------------------------------------------------

export interface StepItem {
  title: string;
  text: string;
  icon?: string;
}

export interface StepsProps {
  items: StepItem[];
  layout: 'vertical' | 'horizontal';
  marker: 'number' | 'icon';
  titleTag: string;
  color?: string;
}

function Steps({ props, rootProps }: WidgetProps<StepsProps>) {
  const k = useKit('steps');
  const items = toArray<StepItem>(props.items);
  const TitleTag = safeTag(props.titleTag, 'h3', ['p', 'div']);
  return (
    <ol
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.layout === 'horizontal' ? 'horizontal' : 'vertical'))}
      style={k.vars({ 'st-color': safeColor(props.color), 'st-count': Math.max(1, items.length) })}
    >
      {items.map((item, index) => (
        <li key={index} className={k.el('item')}>
          <span className={k.el('marker')} aria-hidden="true">
            {props.marker === 'icon' && item.icon ? <Icon name={item.icon} fallback="circle" /> : index + 1}
          </span>
          <div className={k.el('body')}>
            <TitleTag className={k.el('title')}>{toText(item.title)}</TitleTag>
            {item.text ? <p className={k.el('text')}>{toText(item.text)}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export const steps = defineWidget<StepsProps>({
  type: 'steps',
  title: 'Steps',
  description: 'A numbered process: first this, then that.',
  icon: 'list-ordered',
  category: 'content',
  keywords: ['process', 'how it works', 'numbered', 'stages', 'workflow'],
  component: Steps,
  controls: {
    items: {
      type: 'repeater',
      label: 'Steps',
      itemLabel: 'title',
      fields: {
        title: { type: 'text', label: 'Title' },
        text: { type: 'textarea', label: 'Text' },
        icon: { type: 'icon', label: 'Icon', description: 'Shown when the marker is set to icons.' },
      },
    },
    layout: {
      type: 'select',
      label: 'Layout',
      options: [
        { label: 'Stacked', value: 'vertical' },
        { label: 'Side by side', value: 'horizontal' },
      ],
    },
    marker: {
      type: 'select',
      label: 'Marker',
      options: [
        { label: 'Numbers', value: 'number' },
        { label: 'Icons', value: 'icon' },
      ],
    },
    titleTag: { type: 'select', label: 'Title tag', options: tagOptions(['p', 'div']) },
    color: { type: 'color', label: 'Marker colour' },
  },
  defaultProps: {
    items: [
      { title: 'Tell us what you need', text: 'A short call or a message is enough to start.' },
      { title: 'We make a plan', text: 'You get a clear proposal with a timeline.' },
      { title: 'You see results', text: 'We deliver, measure and improve.' },
    ],
    layout: 'horizontal',
    marker: 'number',
    titleTag: 'h3',
  },
});

// --- stats ---------------------------------------------------------------------

export interface StatItem {
  value: string;
  label: string;
  description?: string;
}

export interface StatsProps {
  items: StatItem[];
  /** The most columns shown; fewer when the space is narrow. */
  columns: number;
  align: 'start' | 'center';
  dividers: boolean;
  valueColor?: string;
}

function Stats({ props, rootProps }: WidgetProps<StatsProps>) {
  const k = useKit('stats');
  const items = toArray<StatItem>(props.items);
  const columns = clampNumber(Math.round(toNumber(props.columns, 4)), 1, 6);
  return (
    <dl
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.align === 'start' ? 'start' : 'center', props.dividers && 'divided'))}
      style={k.vars({ 'sts-cols': columns, 'sts-color': safeColor(props.valueColor) })}
    >
      {items.map((item, index) => (
        <div key={index} className={k.el('item')}>
          <dt className={k.el('label')}>{toText(item.label)}</dt>
          <dd className={k.el('value')}>{toText(item.value)}</dd>
          {item.description ? <dd className={k.el('description')}>{toText(item.description)}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

export const stats = defineWidget<StatsProps>({
  type: 'stats',
  title: 'Stats',
  description: 'A row of key figures, each with a label.',
  icon: 'chart-no-axes-column',
  category: 'content',
  keywords: ['numbers', 'metrics', 'figures', 'kpi', 'facts'],
  component: Stats,
  controls: {
    items: {
      type: 'repeater',
      label: 'Figures',
      itemLabel: 'label',
      fields: {
        value: { type: 'text', label: 'Figure', placeholder: '98%' },
        label: { type: 'text', label: 'Label' },
        description: { type: 'text', label: 'Note' },
      },
    },
    columns: { type: 'slider', label: 'Columns (at most)', min: 1, max: 6, step: 1 },
    align: {
      type: 'select',
      label: 'Alignment',
      options: [
        { label: 'Centre', value: 'center' },
        { label: 'Start', value: 'start' },
      ],
    },
    dividers: { type: 'toggle', label: 'Lines between figures' },
    valueColor: { type: 'color', label: 'Figure colour' },
  },
  defaultProps: {
    items: [
      { value: '12k+', label: 'Customers' },
      { value: '98%', label: 'Would recommend us' },
      { value: '24h', label: 'Average reply time' },
      { value: '40', label: 'Countries' },
    ],
    columns: 4,
    align: 'center',
    dividers: false,
  },
});

// --- badge ---------------------------------------------------------------------

export interface BadgeProps {
  text: string;
  variant: 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger';
  look: 'soft' | 'solid' | 'outline';
  shape: 'pill' | 'rounded';
  size: 'sm' | 'md' | 'lg';
  icon?: string;
  link?: LinkValue;
}

function Badge({ props, rootProps }: WidgetProps<BadgeProps>) {
  const k = useKit('badge');
  const link = linkAttrs(props.link);
  const className = joinClass(
    rootProps.className,
    k.mod(props.variant || 'neutral', props.look || 'soft', props.shape || 'pill', props.size || 'md'),
  );
  const content = (
    <>
      {props.icon ? <Icon name={props.icon} className={k.el('icon')} /> : null}
      <span {...k.inline('text')}>{toText(props.text)}</span>
    </>
  );
  return link ? (
    <a {...rootProps} {...link} className={className}>
      {content}
    </a>
  ) : (
    <span {...rootProps} className={className}>
      {content}
    </span>
  );
}

export const badge = defineWidget<BadgeProps>({
  type: 'badge',
  title: 'Badge',
  description: 'A small label: "New", "Beta", "On sale".',
  icon: 'badge',
  category: 'content',
  keywords: ['label', 'tag', 'pill', 'chip', 'status', 'eyebrow'],
  component: Badge,
  controls: {
    text: { type: 'text', label: 'Text', inline: true },
    variant: {
      type: 'select',
      label: 'Colour',
      options: [
        { label: 'Neutral', value: 'neutral' },
        { label: 'Accent', value: 'accent' },
        { label: 'Info', value: 'info' },
        { label: 'Success', value: 'success' },
        { label: 'Warning', value: 'warning' },
        { label: 'Danger', value: 'danger' },
      ],
    },
    look: {
      type: 'select',
      label: 'Look',
      options: [
        { label: 'Soft', value: 'soft' },
        { label: 'Solid', value: 'solid' },
        { label: 'Outline', value: 'outline' },
      ],
    },
    shape: {
      type: 'select',
      label: 'Shape',
      options: [
        { label: 'Pill', value: 'pill' },
        { label: 'Rounded', value: 'rounded' },
      ],
    },
    size: {
      type: 'select',
      label: 'Size',
      options: [
        { label: 'Small', value: 'sm' },
        { label: 'Medium', value: 'md' },
        { label: 'Large', value: 'lg' },
      ],
    },
    icon: { type: 'icon', label: 'Icon' },
    link: { type: 'link', label: 'Link' },
  },
  defaultProps: { text: 'New', variant: 'neutral', look: 'soft', shape: 'pill', size: 'md' },
});

// --- price list ----------------------------------------------------------------

export interface PriceListItem {
  title: string;
  description?: string;
  price: string;
  image?: MediaValue;
  link?: LinkValue;
}

export interface PriceListProps {
  items: PriceListItem[];
  leader: boolean;
  dividers: boolean;
  titleTag: string;
}

function PriceList({ props, rootProps }: WidgetProps<PriceListProps>) {
  const k = useKit('price-list');
  const items = toArray<PriceListItem>(props.items);
  const TitleTag = safeTag(props.titleTag, 'h3', ['p', 'div', 'span']);
  return (
    <ul {...rootProps} className={joinClass(rootProps.className, k.mod(props.dividers && 'divided'))}>
      {items.map((item, index) => {
        const src = mediaUrl(item.image);
        const link = linkAttrs(item.link);
        return (
          <li key={index} className={k.el('item')}>
            {src ? <img className={k.el('img')} src={src} alt={mediaAlt(item.image)} loading="lazy" decoding="async" /> : null}
            <div className={k.el('body')}>
              <div className={k.el('head')}>
                <TitleTag className={k.el('title')}>
                  {link ? (
                    <a {...link} className={k.el('link')}>
                      {toText(item.title)}
                    </a>
                  ) : (
                    toText(item.title)
                  )}
                </TitleTag>
                {props.leader !== false ? <span className={k.el('leader')} aria-hidden="true" /> : null}
                <span className={k.el('price')}>{toText(item.price)}</span>
              </div>
              {item.description ? <p className={k.el('description')}>{toText(item.description)}</p> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export const priceList = defineWidget<PriceListProps>({
  type: 'price-list',
  title: 'Price list',
  description: 'Items with a price each: a menu, a list of services.',
  icon: 'receipt-text',
  category: 'marketing',
  keywords: ['menu', 'prices', 'services', 'rates', 'restaurant'],
  component: PriceList,
  controls: {
    items: {
      type: 'repeater',
      label: 'Items',
      itemLabel: 'title',
      fields: {
        title: { type: 'text', label: 'Name' },
        price: { type: 'text', label: 'Price' },
        description: { type: 'textarea', label: 'Description' },
        image: { type: 'media', label: 'Image' },
        link: { type: 'link', label: 'Link' },
      },
    },
    leader: { type: 'toggle', label: 'Dotted line to the price' },
    dividers: { type: 'toggle', label: 'Lines between items' },
    titleTag: { type: 'select', label: 'Name tag', options: tagOptions(['p', 'div', 'span']) },
  },
  defaultProps: {
    items: [
      { title: 'Consultation', description: 'One hour, in person or by video.', price: '$80' },
      { title: 'Half-day workshop', description: 'For teams of up to eight people.', price: '$450' },
      { title: 'Monthly support', description: 'Priority help whenever you need it.', price: '$200' },
    ],
    leader: true,
    dividers: false,
    titleTag: 'h3',
  },
});

// --- code block ----------------------------------------------------------------

export interface CodeBlockProps {
  code: string;
  /** Shown as a label only; the code is not highlighted. */
  language: string;
  title: string;
  showCopy: boolean;
  lineNumbers: boolean;
  wrap: boolean;
  maxHeight: number;
  copyLabel: string;
  copiedLabel: string;
}

function CodeBlock({ props, rootProps }: WidgetProps<CodeBlockProps>) {
  const k = useKit('code-block');
  const code = toText(props.code).replace(/\r\n?/g, '\n');
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    if (k.editing) return;
    const done = await copyText(code);
    if (!done) return;
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  const language = toText(props.language).trim();
  const title = toText(props.title);
  const maxHeight = toNumber(props.maxHeight, 0);
  const lines = code.split('\n');
  const copyLabel = toText(props.copyLabel) || 'Copy';
  return (
    <figure
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(props.wrap && 'wrap', props.lineNumbers && 'numbered'))}
      style={k.vars({ 'cb-max': maxHeight > 0 ? `${maxHeight}px` : 'none' })}
    >
      {title || language || props.showCopy !== false ? (
        <figcaption className={k.el('bar')}>
          <span className={k.el('title')} {...k.inline('title')}>
            {title}
          </span>
          {language ? <span className={k.el('language')}>{language}</span> : null}
          {props.showCopy !== false ? (
            <button type="button" className={k.el('copy')} onClick={copy}>
              <Icon name={copied ? 'check' : 'copy'} />
              <span>{copied ? toText(props.copiedLabel) || 'Copied' : copyLabel}</span>
            </button>
          ) : null}
        </figcaption>
      ) : null}
      {/* The scrolling box is focusable so that keyboard users can scroll long lines. */}
      <pre className={k.el('pre')} tabIndex={0} aria-label={title || (language ? `${language} code` : 'Code')}>
        <code className={k.el('code')} data-language={language || undefined}>
          {props.lineNumbers
            ? lines.map((line, index) => (
                <span key={index} className={k.el('line')}>
                  {line}
                  {index < lines.length - 1 ? '\n' : ''}
                </span>
              ))
            : code}
        </code>
      </pre>
      <span className={k.sr} role="status" aria-live="polite">
        {copied ? toText(props.copiedLabel) || 'Copied' : ''}
      </span>
    </figure>
  );
}

export const codeBlock = defineWidget<CodeBlockProps>({
  type: 'code-block',
  title: 'Code block',
  description: 'Source code shown as written, with a copy button. Nothing in it is run.',
  icon: 'code-xml',
  category: 'content',
  keywords: ['code', 'snippet', 'pre', 'source', 'terminal', 'copy'],
  component: CodeBlock,
  controls: {
    code: { type: 'code', label: 'Code' },
    title: { type: 'text', label: 'Title or file name', inline: true },
    language: { type: 'text', label: 'Language label', placeholder: 'TypeScript' },
    showCopy: { type: 'toggle', label: 'Copy button' },
    lineNumbers: { type: 'toggle', label: 'Line numbers' },
    wrap: { type: 'toggle', label: 'Wrap long lines' },
    maxHeight: { type: 'number', label: 'Maximum height', min: 0, step: 10, unit: 'px', description: '0: as tall as the code.' },
    copyLabel: { type: 'text', label: 'Copy button label' },
    copiedLabel: { type: 'text', label: 'Label after copying' },
  },
  defaultProps: {
    code: 'npm install @mimicak/pageloom-react',
    language: '',
    title: '',
    showCopy: true,
    lineNumbers: false,
    wrap: false,
    maxHeight: 0,
    copyLabel: 'Copy',
    copiedLabel: 'Copied',
  },
});

// --- tooltip text --------------------------------------------------------------

export interface TooltipTextProps {
  text: string;
  tooltip: string;
  position: 'top' | 'bottom';
  underline: 'dotted' | 'none';
}

function TooltipText({ props, rootProps }: WidgetProps<TooltipTextProps>) {
  const k = useKit('tooltip-text');
  const id = useId();
  // WCAG 1.4.13: the tooltip can be dismissed with Escape without moving the pointer or focus.
  const [dismissed, setDismissed] = useState(false);
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'Escape') setDismissed(true);
  };
  const restore = () => setDismissed(false);
  return (
    <span
      {...rootProps}
      className={joinClass(
        rootProps.className,
        k.mod(props.position === 'bottom' ? 'bottom' : 'top', props.underline !== 'none' && 'underlined', dismissed && 'dismissed'),
      )}
      onKeyDown={onKeyDown}
      onMouseLeave={restore}
      onBlur={restore}
    >
      <span className={k.el('trigger')} tabIndex={0} aria-describedby={`${id}-tip`} {...k.inline('text')}>
        {toText(props.text)}
      </span>
      <span className={k.el('tip')} role="tooltip" id={`${id}-tip`}>
        {toText(props.tooltip)}
      </span>
    </span>
  );
}

export const tooltipText = defineWidget<TooltipTextProps>({
  type: 'tooltip-text',
  title: 'Tooltip text',
  description: 'A word or phrase that explains itself when pointed at or focused.',
  icon: 'message-square-text',
  category: 'content',
  keywords: ['tooltip', 'hint', 'help', 'definition', 'glossary', 'abbreviation'],
  component: TooltipText,
  controls: {
    text: { type: 'text', label: 'Text', inline: true },
    tooltip: { type: 'textarea', label: 'Explanation' },
    position: {
      type: 'select',
      label: 'Show the explanation',
      options: [
        { label: 'Above', value: 'top' },
        { label: 'Below', value: 'bottom' },
      ],
    },
    underline: {
      type: 'select',
      label: 'Underline',
      options: [
        { label: 'Dotted', value: 'dotted' },
        { label: 'None', value: 'none' },
      ],
    },
  },
  defaultProps: {
    text: 'Hover or focus me',
    tooltip: 'A short explanation that appears next to the text.',
    position: 'top',
    underline: 'dotted',
  },
  styleGroups: ['typography', 'spacing', 'effects'],
});

// --- read more -----------------------------------------------------------------

export interface ReadMoreProps {
  /** Rich text as HTML; sanitised when rendered. */
  html: string;
  collapsedHeight: number;
  moreLabel: string;
  lessLabel: string;
  fade: boolean;
}

function ReadMore({ props, rootProps }: WidgetProps<ReadMoreProps>) {
  const k = useKit('read-more');
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  // Until measured, the text is assumed to be longer than the collapsed height.
  const [fits, setFits] = useState(false);
  const content = useRef<HTMLDivElement | null>(null);
  const height = Math.max(20, toNumber(props.collapsedHeight, 120));
  const html = sanitizeHtml(toText(props.html));

  useIsoLayoutEffect(() => {
    const element = content.current;
    if (!element) return;
    const measure = () => {
      const full = element.scrollHeight;
      // 0 means "not laid out" (hidden, or no layout engine): keep the button.
      setFits(full > 0 && full <= height + 8);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [height, html]);

  // While editing, the whole text is visible so that it can be edited in place.
  const open = expanded || k.editing || fits;
  return (
    <div
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(open ? 'open' : 'closed', props.fade !== false && 'fade'))}
      style={k.vars({ 'rm-height': `${height}px` })}
    >
      <div
        ref={content}
        id={`${id}-content`}
        className={k.el('content')}
        {...k.inline('html')}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {fits && !k.editing ? null : (
        <button
          type="button"
          className={k.el('toggle')}
          aria-expanded={open}
          aria-controls={`${id}-content`}
          onClick={() => setExpanded((value) => !value)}
        >
          <span>{expanded ? toText(props.lessLabel) || 'Read less' : toText(props.moreLabel) || 'Read more'}</span>
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} />
        </button>
      )}
    </div>
  );
}

export const readMore = defineWidget<ReadMoreProps>({
  type: 'read-more',
  title: 'Read more',
  description: 'Long text that shows its first lines and unfolds on request.',
  icon: 'chevrons-up-down',
  category: 'content',
  keywords: ['expand', 'collapse', 'show more', 'truncate', 'excerpt'],
  component: ReadMore,
  controls: {
    html: { type: 'richtext', label: 'Content', inline: true },
    collapsedHeight: { type: 'slider', label: 'Height when folded', min: 40, max: 600, step: 10, unit: 'px' },
    fade: { type: 'toggle', label: 'Fade out the last line' },
    moreLabel: { type: 'text', label: 'Label to unfold' },
    lessLabel: { type: 'text', label: 'Label to fold' },
  },
  defaultProps: {
    html: '<p>Write a longer text here. Only the first lines are shown until the visitor asks for the rest, which keeps the page short and easy to scan.</p><p>The second paragraph and everything after it stay folded away until then.</p>',
    collapsedHeight: 120,
    moreLabel: 'Read more',
    lessLabel: 'Read less',
    fade: true,
  },
});
