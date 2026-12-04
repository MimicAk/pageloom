import {
  collectDefaults,
  normalizeControls,
  type ControlField,
  type ControlSection,
  type EditableOverride,
  type EditableRegistration,
  type NodeMeta,
  type NodeStyle,
  type Selection,
  type StyleGroupId,
  type LoomConfig,
  type LoomNode,
  type WidgetDefinition,
} from '@mimicak/pageloom-core';
import { locate, type EditorState } from './store';

export const ALL_STYLE_GROUPS: StyleGroupId[] = [
  'layout',
  'size',
  'spacing',
  'typography',
  'background',
  'border',
  'shadow',
  'effects',
  'position',
];

/** What the right panel needs to know about the selected node or editable. */
export interface TargetInfo {
  selection: NonNullable<Selection>;
  kind: 'node' | 'editable';
  id: string;
  /** Name shown to the user: the custom label, else the widget or editable title. */
  title: string;
  typeTitle: string;
  icon?: string;
  /** `false` when the widget type is not registered in this config. */
  known: boolean;
  sections: ControlSection[];
  /** Stored values merged over the defaults: what the controls show. */
  values: Record<string, unknown>;
  /** Only what is stored (node props, or the override's props). */
  stored: Record<string, unknown>;
  style: NodeStyle | undefined;
  meta: NodeMeta | undefined;
  styleGroups: StyleGroupId[];
  locked: boolean;
}

export function nodeTitle(config: LoomConfig, node: LoomNode): string {
  return node.meta?.label || config.registry.get(node.type)?.title || node.type;
}

function groups(value: StyleGroupId[] | false | undefined): StyleGroupId[] {
  if (value === false) return [];
  return value ?? ALL_STYLE_GROUPS;
}

export function nodeInfo(config: LoomConfig, node: LoomNode): TargetInfo {
  const definition: WidgetDefinition<any, any> | undefined = config.registry.get(node.type);
  return {
    selection: { kind: 'node', id: node.id },
    kind: 'node',
    id: node.id,
    title: nodeTitle(config, node),
    typeTitle: definition?.title ?? node.type,
    icon: definition?.icon,
    known: !!definition,
    sections: normalizeControls(definition?.controls),
    values: { ...collectDefaults(definition?.controls), ...definition?.defaultProps, ...node.props },
    stored: node.props,
    style: node.style,
    meta: node.meta,
    styleGroups: definition ? groups(definition.styleGroups) : ALL_STYLE_GROUPS,
    locked: !!node.meta?.locked,
  };
}

export function editableInfo(
  id: string,
  registration: EditableRegistration | undefined,
  override: EditableOverride | undefined,
): TargetInfo {
  return {
    selection: { kind: 'editable', id },
    kind: 'editable',
    id,
    title: override?.meta?.label || registration?.title || id,
    typeTitle: registration?.title ?? 'Editable',
    known: !!registration,
    sections: normalizeControls(registration?.controls),
    values: {
      ...collectDefaults(registration?.controls),
      ...registration?.defaultProps,
      ...override?.props,
    },
    stored: override?.props ?? {},
    style: override?.style,
    meta: override?.meta,
    styleGroups: registration ? groups(registration.styleGroups) : ALL_STYLE_GROUPS,
    locked: false,
  };
}

/** Short label for overlays and menus, without building the full info. */
export function selectionLabel(state: EditorState, config: LoomConfig, selection: Selection): string {
  if (!selection) return '';
  if (selection.kind === 'node') {
    const node = locate(state.document, selection.id)?.node;
    return node ? nodeTitle(config, node) : '';
  }
  return (
    state.document.overrides[selection.id]?.meta?.label || state.editables[selection.id]?.title || selection.id
  );
}

/** Finds the control field that edits `prop`, at the top level of the sections. */
export function findField(sections: ControlSection[], prop: string): ControlField | undefined {
  for (const section of sections) {
    const field = section.fields[prop];
    if (field) return field;
  }
  return undefined;
}

/** `arrow-right` -> `ArrowRight`, the key in lucide's icon map. */
export function iconKey(name: string): string {
  return name
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

/** `ArrowRight` -> `arrow-right`, the value an `icon` control stores. */
export function iconName(key: string): string {
  // A hyphen before every capital but the first: `AArrowDown` -> `a-arrow-down`, `Grid2x2` -> `grid2x2`.
  // `iconKey` (and the page runtime's lookup) turn both spellings of a name back into the same key.
  return key.replace(/(?!^)([A-Z])/g, '-$1').toLowerCase();
}

/** What kind of thing a selection is, for colouring its outline: a built-in widget, a bound host component or an editable. */
export type TargetKind = 'widget' | 'component' | 'editable';

export function selectionKind(state: EditorState, config: LoomConfig, selection: Selection): TargetKind | '' {
  if (!selection) return '';
  if (selection.kind === 'editable') return 'editable';
  const node = locate(state.document, selection.id)?.node;
  if (!node) return '';
  return config.registry.get(node.type)?.propsMode === 'spread' ? 'component' : 'widget';
}
