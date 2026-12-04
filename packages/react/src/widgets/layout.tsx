import type { ElementType } from 'react';
import type { LinkValue } from '@mimicak/pageloom-core';
import { defineWidget } from '../bind';
import type { WidgetProps } from '../types';
import { joinClass, linkAttrs, px, toNumber } from '../util';
import { useKit } from './kit';

const TAG_OPTIONS = ['div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav'].map((tag) => ({
  label: `<${tag}>`,
  value: tag,
}));
const TAGS = new Set(TAG_OPTIONS.map((option) => option.value));

function safeTag(tag: unknown): string {
  return typeof tag === 'string' && TAGS.has(tag) ? tag : 'div';
}

// --- container ---------------------------------------------------------------

export interface ContainerProps {
  tag: string;
  direction: 'row' | 'column' | 'row-reverse' | 'column-reverse';
  wrap: boolean;
  justify: string;
  align: string;
  gap: number;
  contentWidth: 'full' | 'boxed';
  maxWidth: number;
  link?: LinkValue;
}

function Container({ props, rootProps, children }: WidgetProps<ContainerProps>) {
  const k = useKit('container');
  const link = linkAttrs(props.link);
  const Tag = (link ? 'a' : safeTag(props.tag)) as ElementType;
  const boxed = props.contentWidth === 'boxed';
  // Every variable is always set: custom properties inherit, and containers nest.
  const style = k.vars({
    'c-dir': props.direction || 'column',
    'c-wrap': props.wrap ? 'wrap' : 'nowrap',
    'c-justify': props.justify || 'flex-start',
    'c-align': props.align || 'stretch',
    'c-gap': px(props.gap, '0px'),
    'c-max': px(props.maxWidth, '1140px'),
  });
  return (
    <Tag {...rootProps} {...link} className={joinClass(rootProps.className, k.mod(boxed && 'boxed'))} style={style}>
      {boxed ? <div className={k.el('inner')}>{children}</div> : children}
    </Tag>
  );
}

export const container = defineWidget<ContainerProps>({
  type: 'container',
  title: 'Container',
  description: 'A flexible box that lays out the elements inside it.',
  icon: 'square-dashed',
  category: 'layout',
  keywords: ['section', 'row', 'column', 'flex', 'box', 'wrapper'],
  component: Container,
  container: true,
  controls: [
    {
      id: 'layout',
      title: 'Layout',
      fields: {
        direction: {
          type: 'select',
          label: 'Direction',
          options: [
            { label: 'Column (top to bottom)', value: 'column' },
            { label: 'Row (side by side)', value: 'row' },
            { label: 'Column, reversed', value: 'column-reverse' },
            { label: 'Row, reversed', value: 'row-reverse' },
          ],
        },
        justify: {
          type: 'select',
          label: 'Justify (main axis)',
          options: [
            { label: 'Start', value: 'flex-start' },
            { label: 'Center', value: 'center' },
            { label: 'End', value: 'flex-end' },
            { label: 'Space between', value: 'space-between' },
            { label: 'Space around', value: 'space-around' },
            { label: 'Space evenly', value: 'space-evenly' },
          ],
        },
        align: {
          type: 'select',
          label: 'Align (cross axis)',
          options: [
            { label: 'Stretch', value: 'stretch' },
            { label: 'Start', value: 'flex-start' },
            { label: 'Center', value: 'center' },
            { label: 'End', value: 'flex-end' },
            { label: 'Baseline', value: 'baseline' },
          ],
        },
        wrap: { type: 'toggle', label: 'Wrap onto several lines' },
        gap: { type: 'slider', label: 'Gap', min: 0, max: 120, step: 1, unit: 'px' },
      },
    },
    {
      id: 'container',
      title: 'Container',
      fields: {
        contentWidth: {
          type: 'select',
          label: 'Content width',
          options: [
            { label: 'Full width', value: 'full' },
            { label: 'Boxed', value: 'boxed' },
          ],
        },
        maxWidth: {
          type: 'number',
          label: 'Boxed width',
          min: 200,
          max: 2400,
          step: 10,
          unit: 'px',
          when: { field: 'contentWidth', eq: 'boxed' },
        },
        tag: { type: 'select', label: 'HTML tag', options: TAG_OPTIONS },
        link: { type: 'link', label: 'Link', description: 'Makes the whole container a link.' },
      },
    },
  ],
  defaultProps: {
    tag: 'div',
    direction: 'column',
    wrap: false,
    justify: 'flex-start',
    align: 'stretch',
    gap: 20,
    contentWidth: 'full',
    maxWidth: 1140,
  },
  defaultStyle: { base: { padding: '10px' } },
});

// --- grid ----------------------------------------------------------------------

export interface GridProps {
  tag: string;
  columns: number;
  gap: number;
}

function Grid({ props, rootProps, children }: WidgetProps<GridProps>) {
  const k = useKit('grid');
  const Tag = safeTag(props.tag) as ElementType;
  const columns = Math.min(12, Math.max(1, Math.round(toNumber(props.columns, 3))));
  return (
    <Tag {...rootProps} style={k.vars({ 'g-cols': columns, 'g-gap': px(props.gap, '0px') })}>
      {children}
    </Tag>
  );
}

export const grid = defineWidget<GridProps>({
  type: 'grid',
  title: 'Grid',
  description: 'Equal columns. Set the columns per breakpoint with "grid-template-columns" in the Style tab.',
  icon: 'layout-grid',
  category: 'layout',
  keywords: ['columns', 'layout', 'cells'],
  component: Grid,
  container: true,
  controls: {
    columns: { type: 'slider', label: 'Columns', min: 1, max: 12, step: 1 },
    gap: { type: 'slider', label: 'Gap', min: 0, max: 120, step: 1, unit: 'px' },
    tag: { type: 'select', label: 'HTML tag', options: TAG_OPTIONS },
  },
  defaultProps: { tag: 'div', columns: 3, gap: 20 },
  // Columns per breakpoint live in the style, where the editor's breakpoint switcher edits them.
  defaultStyle: {
    responsive: {
      tablet: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
      mobile: { gridTemplateColumns: 'minmax(0, 1fr)' },
    },
  },
});

// --- spacer --------------------------------------------------------------------

export interface SpacerProps {
  height: number;
}

function Spacer({ props, rootProps }: WidgetProps<SpacerProps>) {
  const k = useKit('spacer');
  return <div {...rootProps} aria-hidden="true" style={k.vars({ 's-height': px(props.height, '40px') })} />;
}

export const spacer = defineWidget<SpacerProps>({
  type: 'spacer',
  title: 'Spacer',
  description: 'Empty vertical space.',
  icon: 'move-vertical',
  category: 'layout',
  keywords: ['space', 'gap', 'blank'],
  component: Spacer,
  controls: { height: { type: 'slider', label: 'Height', min: 0, max: 400, step: 1, unit: 'px' } },
  defaultProps: { height: 40 },
  styleGroups: ['size', 'background'],
});

// --- divider -------------------------------------------------------------------

export interface DividerProps {
  line: 'solid' | 'dashed' | 'dotted' | 'double';
  thickness: number;
  width: number;
  color?: string;
  align: 'start' | 'center' | 'end';
}

function Divider({ props, rootProps }: WidgetProps<DividerProps>) {
  const k = useKit('divider');
  const align = props.align === 'start' || props.align === 'end' ? props.align : 'center';
  return (
    <hr
      {...rootProps}
      className={joinClass(rootProps.className, k.mod(align))}
      style={k.vars({
        'd-line': props.line || 'solid',
        'd-thickness': px(props.thickness, '1px'),
        'd-width': `${Math.min(100, Math.max(1, toNumber(props.width, 100)))}%`,
        'd-color': props.color || undefined,
      })}
    />
  );
}

export const divider = defineWidget<DividerProps>({
  type: 'divider',
  title: 'Divider',
  description: 'A horizontal line between sections.',
  icon: 'minus',
  category: 'basic',
  keywords: ['line', 'separator', 'rule', 'hr'],
  component: Divider,
  controls: {
    line: {
      type: 'select',
      label: 'Line',
      options: [
        { label: 'Solid', value: 'solid' },
        { label: 'Dashed', value: 'dashed' },
        { label: 'Dotted', value: 'dotted' },
        { label: 'Double', value: 'double' },
      ],
    },
    thickness: { type: 'slider', label: 'Thickness', min: 1, max: 20, step: 1, unit: 'px' },
    width: { type: 'slider', label: 'Width', min: 1, max: 100, step: 1, unit: '%' },
    align: {
      type: 'select',
      label: 'Alignment',
      options: [
        { label: 'Start', value: 'start' },
        { label: 'Center', value: 'center' },
        { label: 'End', value: 'end' },
      ],
    },
    color: { type: 'color', label: 'Colour' },
  },
  defaultProps: { line: 'solid', thickness: 1, width: 100, align: 'center' },
  styleGroups: ['spacing', 'effects'],
});
