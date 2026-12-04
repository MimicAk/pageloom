import type { NodeStyle, StyleDeclarations, StyleGroupId, LoomConfig } from '@mimicak/pageloom-core';

type Option = [value: string, label: string];
type Get = (property: string) => string | number | undefined;

interface Base {
  label: string;
  /** Show the row only when this holds; `get` returns the effective value (this target, else inherited). */
  when?(get: Get): boolean;
}

export type StyleField =
  | (Base & { kind: 'length' | 'text' | 'color' | 'font' | 'image'; property: string; placeholder?: string })
  | (Base & { kind: 'select'; property: string; options: Option[] })
  | (Base & { kind: 'slider'; property: string; min: number; max: number; step: number })
  | (Base & { kind: 'sides'; properties: [string, string, string, string] });

export interface StyleGroup {
  id: StyleGroupId;
  title: string;
  fields: StyleField[];
}

const isFlex: Base['when'] = (get) => String(get('display') ?? '').includes('flex');
const isGrid: Base['when'] = (get) => String(get('display') ?? '').includes('grid');
const isFlexOrGrid: Base['when'] = (get) => /flex|grid/.test(String(get('display') ?? ''));
const isPositioned: Base['when'] = (get) => {
  const position = String(get('position') ?? '');
  return position !== '' && position !== 'static';
};
const hasBorder: Base['when'] = (get) => {
  const style = String(get('borderStyle') ?? '');
  return style !== '' && style !== 'none';
};
const hasBackgroundImage: Base['when'] = (get) => !!get('backgroundImage');

export const STYLE_GROUPS: StyleGroup[] = [
  {
    id: 'layout',
    title: 'Layout',
    fields: [
      {
        kind: 'select',
        property: 'display',
        label: 'Display',
        options: [
          ['block', 'Block'],
          ['flex', 'Flex'],
          ['grid', 'Grid'],
          ['inline-block', 'Inline block'],
          ['inline-flex', 'Inline flex'],
          ['none', 'Hidden'],
        ],
      },
      {
        kind: 'select',
        property: 'flexDirection',
        label: 'Direction',
        when: isFlex,
        options: [
          ['row', 'Row'],
          ['column', 'Column'],
          ['row-reverse', 'Row, reversed'],
          ['column-reverse', 'Column, reversed'],
        ],
      },
      {
        kind: 'select',
        property: 'flexWrap',
        label: 'Wrap',
        when: isFlex,
        options: [
          ['nowrap', 'No wrap'],
          ['wrap', 'Wrap'],
        ],
      },
      { kind: 'text', property: 'gridTemplateColumns', label: 'Columns', placeholder: 'repeat(3, 1fr)', when: isGrid },
      {
        kind: 'select',
        property: 'justifyContent',
        label: 'Justify',
        when: isFlexOrGrid,
        options: [
          ['flex-start', 'Start'],
          ['center', 'Center'],
          ['flex-end', 'End'],
          ['space-between', 'Space between'],
          ['space-around', 'Space around'],
          ['space-evenly', 'Space evenly'],
        ],
      },
      {
        kind: 'select',
        property: 'alignItems',
        label: 'Align',
        when: isFlexOrGrid,
        options: [
          ['stretch', 'Stretch'],
          ['flex-start', 'Start'],
          ['center', 'Center'],
          ['flex-end', 'End'],
          ['baseline', 'Baseline'],
        ],
      },
      { kind: 'length', property: 'gap', label: 'Gap', when: isFlexOrGrid },
      {
        kind: 'select',
        property: 'alignSelf',
        label: 'Align self',
        options: [
          ['auto', 'Auto'],
          ['stretch', 'Stretch'],
          ['flex-start', 'Start'],
          ['center', 'Center'],
          ['flex-end', 'End'],
        ],
      },
      { kind: 'text', property: 'flex', label: 'Flex', placeholder: '1 1 0' },
    ],
  },
  {
    id: 'size',
    title: 'Size',
    fields: [
      { kind: 'length', property: 'width', label: 'Width' },
      { kind: 'length', property: 'maxWidth', label: 'Max width' },
      { kind: 'length', property: 'minWidth', label: 'Min width' },
      { kind: 'length', property: 'height', label: 'Height' },
      { kind: 'length', property: 'minHeight', label: 'Min height' },
      { kind: 'text', property: 'aspectRatio', label: 'Aspect ratio', placeholder: '16 / 9' },
      {
        kind: 'select',
        property: 'overflow',
        label: 'Overflow',
        options: [
          ['visible', 'Visible'],
          ['hidden', 'Hidden'],
          ['auto', 'Scroll when needed'],
        ],
      },
    ],
  },
  {
    id: 'spacing',
    title: 'Spacing',
    fields: [
      { kind: 'sides', label: 'Padding', properties: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] },
      { kind: 'sides', label: 'Margin', properties: ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'] },
    ],
  },
  {
    id: 'typography',
    title: 'Typography',
    fields: [
      { kind: 'font', property: 'fontFamily', label: 'Font' },
      { kind: 'length', property: 'fontSize', label: 'Size' },
      {
        kind: 'select',
        property: 'fontWeight',
        label: 'Weight',
        options: [
          ['300', 'Light'],
          ['400', 'Regular'],
          ['500', 'Medium'],
          ['600', 'Semibold'],
          ['700', 'Bold'],
          ['800', 'Extra bold'],
        ],
      },
      { kind: 'text', property: 'lineHeight', label: 'Line height', placeholder: '1.5' },
      { kind: 'length', property: 'letterSpacing', label: 'Letter spacing' },
      {
        kind: 'select',
        property: 'textAlign',
        label: 'Align',
        options: [
          ['left', 'Left'],
          ['center', 'Center'],
          ['right', 'Right'],
          ['justify', 'Justify'],
        ],
      },
      {
        kind: 'select',
        property: 'textTransform',
        label: 'Case',
        options: [
          ['none', 'As typed'],
          ['uppercase', 'Uppercase'],
          ['lowercase', 'Lowercase'],
          ['capitalize', 'Capitalize'],
        ],
      },
      {
        kind: 'select',
        property: 'fontStyle',
        label: 'Style',
        options: [
          ['normal', 'Normal'],
          ['italic', 'Italic'],
        ],
      },
      {
        kind: 'select',
        property: 'textDecoration',
        label: 'Decoration',
        options: [
          ['none', 'None'],
          ['underline', 'Underline'],
          ['line-through', 'Strikethrough'],
        ],
      },
      { kind: 'color', property: 'color', label: 'Text colour' },
    ],
  },
  {
    id: 'background',
    title: 'Background',
    fields: [
      { kind: 'color', property: 'backgroundColor', label: 'Colour' },
      { kind: 'image', property: 'backgroundImage', label: 'Image or gradient', placeholder: 'url(…) or linear-gradient(…)' },
      {
        kind: 'select',
        property: 'backgroundSize',
        label: 'Size',
        when: hasBackgroundImage,
        options: [
          ['cover', 'Cover'],
          ['contain', 'Contain'],
          ['auto', 'Original'],
        ],
      },
      { kind: 'text', property: 'backgroundPosition', label: 'Position', placeholder: 'center', when: hasBackgroundImage },
      {
        kind: 'select',
        property: 'backgroundRepeat',
        label: 'Repeat',
        when: hasBackgroundImage,
        options: [
          ['no-repeat', 'No repeat'],
          ['repeat', 'Repeat'],
          ['repeat-x', 'Repeat across'],
          ['repeat-y', 'Repeat down'],
        ],
      },
    ],
  },
  {
    id: 'border',
    title: 'Border',
    fields: [
      {
        kind: 'select',
        property: 'borderStyle',
        label: 'Style',
        options: [
          ['none', 'None'],
          ['solid', 'Solid'],
          ['dashed', 'Dashed'],
          ['dotted', 'Dotted'],
          ['double', 'Double'],
        ],
      },
      { kind: 'length', property: 'borderWidth', label: 'Width', when: hasBorder },
      { kind: 'color', property: 'borderColor', label: 'Colour', when: hasBorder },
      { kind: 'length', property: 'borderRadius', label: 'Corner radius' },
    ],
  },
  {
    id: 'shadow',
    title: 'Shadow',
    fields: [
      {
        kind: 'select',
        property: 'boxShadow',
        label: 'Preset',
        options: [
          ['none', 'None'],
          ['0 1px 2px rgba(0,0,0,0.08)', 'Subtle'],
          ['0 4px 12px rgba(0,0,0,0.12)', 'Medium'],
          ['0 12px 32px rgba(0,0,0,0.18)', 'Large'],
        ],
      },
      { kind: 'text', property: 'boxShadow', label: 'Custom shadow', placeholder: '0 4px 12px rgba(0,0,0,0.12)' },
    ],
  },
  {
    id: 'effects',
    title: 'Effects',
    fields: [
      { kind: 'slider', property: 'opacity', label: 'Opacity', min: 0, max: 1, step: 0.05 },
      { kind: 'text', property: 'transform', label: 'Transform', placeholder: 'translateY(-4px) scale(1.02)' },
      { kind: 'text', property: 'transition', label: 'Transition', placeholder: 'all 0.2s ease' },
      { kind: 'text', property: 'filter', label: 'Filter', placeholder: 'blur(2px)' },
      {
        kind: 'select',
        property: 'cursor',
        label: 'Cursor',
        options: [
          ['auto', 'Auto'],
          ['pointer', 'Pointer'],
          ['default', 'Arrow'],
        ],
      },
    ],
  },
  {
    id: 'position',
    title: 'Position',
    fields: [
      {
        kind: 'select',
        property: 'position',
        label: 'Position',
        options: [
          ['static', 'Normal'],
          ['relative', 'Relative'],
          ['absolute', 'Absolute'],
          ['fixed', 'Fixed'],
          ['sticky', 'Sticky'],
        ],
      },
      { kind: 'sides', label: 'Offsets', properties: ['top', 'right', 'bottom', 'left'], when: isPositioned },
      { kind: 'text', property: 'zIndex', label: 'Stack order (z-index)', placeholder: 'auto' },
    ],
  },
];

export function fieldProperties(field: StyleField): string[] {
  return field.kind === 'sides' ? field.properties : [field.property];
}

/** The key `setStyleValue` takes for the active breakpoint and state. */
export function styleTargetFor(config: LoomConfig, breakpoint: string, state: 'normal' | 'hover'): string {
  if (state === 'hover') return 'hover';
  return breakpoint === config.breakpoints[0]?.id ? 'base' : breakpoint;
}

export function declarationsFor(style: NodeStyle | undefined, target: string): StyleDeclarations {
  if (target === 'base') return style?.base ?? {};
  if (target === 'hover') return style?.hover ?? {};
  return style?.responsive?.[target] ?? {};
}

/**
 * The declarations a target falls back to: for hover the base ones, for a
 * breakpoint the base ones overlaid by every wider breakpoint before it.
 */
export function inheritedDeclarations(config: LoomConfig, style: NodeStyle | undefined, target: string): StyleDeclarations {
  if (target === 'base') return {};
  let result: StyleDeclarations = { ...style?.base };
  if (target === 'hover') return result;
  for (const breakpoint of config.breakpoints.slice(1)) {
    if (breakpoint.id === target) break;
    result = { ...result, ...style?.responsive?.[breakpoint.id] };
  }
  return result;
}

/** Text typed into a style field to the stored value: plain numbers become numbers (px, or unitless). */
export function parseStyleInput(text: string): string | number | undefined {
  const value = text.trim();
  if (value === '') return undefined;
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(value)) return Number(value);
  return value;
}
