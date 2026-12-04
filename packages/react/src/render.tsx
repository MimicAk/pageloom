import { Component, createElement, memo, useEffect, useRef, type ComponentType, type ReactNode } from 'react';
import {
  collectDefaults,
  nodeClass,
  widgetClass,
  type LoomConfig,
  type LoomNode,
  type WidgetDefinition,
} from '@mimicak/pageloom-core';
import { useEditing, useLoom, usePage } from './context';
import { devWarn, isDev } from './env';
import { useRegistryVersion } from './registry';
import { dataAttr, joinClass, metaAttributes } from './util';
import type { BoundWidget, MapPropsContext, WidgetProps, WidgetRootProps } from './types';

type AnyDefinition = WidgetDefinition<any, any>;

const defaultsCache = new WeakMap<AnyDefinition, Record<string, unknown>>();

function widgetDefaults(definition: AnyDefinition): Record<string, unknown> {
  let defaults = defaultsCache.get(definition);
  if (!defaults) {
    defaults = { ...collectDefaults(definition.controls), ...(definition.defaultProps ?? {}) };
    defaultsCache.set(definition, defaults);
  }
  return defaults;
}

/** The attributes every node's root element carries. */
export function buildRootProps(config: LoomConfig, node: LoomNode): WidgetRootProps {
  const meta = node.meta;
  const rootProps: Record<string, unknown> = {
    ...metaAttributes(config, meta),
    className: joinClass(nodeClass(config, node.id), widgetClass(config, node.type), meta?.className),
    [dataAttr(config, 'id')]: node.id,
  };
  if (meta?.htmlId) rootProps.id = meta.htmlId;
  return rootProps as unknown as WidgetRootProps;
}

/** Edit mode only: the single placeholder child of an empty slot or area. */
export function EmptyPlaceholder({ target }: { target: string }) {
  const { config } = useLoom();
  return <div {...{ [dataAttr(config, 'empty')]: target }} />;
}

/**
 * Renders a list of nodes as siblings (no wrapper element). In edit mode an
 * empty list renders the placeholder identified by `emptyTarget`.
 */
export function NodeList({ nodes, emptyTarget }: { nodes: LoomNode[] | undefined; emptyTarget?: string }) {
  const editing = useEditing();
  if (nodes && nodes.length > 0) {
    return (
      <>
        {nodes.map((node) => (
          <NodeRenderer key={node.id} node={node} />
        ))}
      </>
    );
  }
  return editing && emptyTarget ? <EmptyPlaceholder target={emptyTarget} /> : null;
}

interface BoundaryProps {
  node: LoomNode;
  editing: boolean;
  config: LoomConfig;
  children: ReactNode;
}

interface BoundaryState {
  error: Error | null;
  node: LoomNode;
}

/** One broken widget must not take the page down: in view mode it disappears, in edit mode it shows why. */
class WidgetBoundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { error: null, node: props.node };
  }

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(props: BoundaryProps, state: BoundaryState): Partial<BoundaryState> | null {
    // The node was edited: give the widget another chance.
    return props.node !== state.node ? { error: null, node: props.node } : null;
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const { node, editing, config } = this.props;
    if (!editing) return null;
    return (
      <div {...{ [dataAttr(config, 'id')]: node.id }} className={`${config.classPrefix}-error`} role="note">
        <strong>{node.type}</strong>: this widget failed to render. {error.message}
      </div>
    );
  }
}

const warnedSlots = new Set<string>();
const quoted = (value: string) => value.replace(/["\\]/g, '\\$&');

interface SpreadViewProps {
  node: LoomNode;
  definition: AnyDefinition;
  props: Record<string, unknown>;
  rootProps: WidgetRootProps;
  slots: Record<string, ReactNode>;
  editing: boolean;
  children: ReactNode;
}

/**
 * A bound host component (`bindComponent`): the renderer supplies the root
 * element, the component gets its own props, the dropped widgets as `children`
 * and every named slot as a prop.
 */
function SpreadView({ node, definition, props, rootProps, slots, editing, children }: SpreadViewProps) {
  const { config } = useLoom();
  const pageKey = usePage()?.pageKey ?? null;
  const wrapperRef = useRef<HTMLElement | null>(null);
  const isContainer = !!definition.container;
  const slotNames = definition.slots ?? [];

  // In the editor (development builds only): tell the developer when the
  // component does not render a drop area, because the editor cannot offer it then.
  useEffect(() => {
    if (!editing || !isDev()) return;
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const idAttr = dataAttr(config, 'id');
    const emptyAttr = dataAttr(config, 'empty');
    const areas: Array<{ slot: string; nodes: LoomNode[] | undefined }> = [];
    if (isContainer) areas.push({ slot: 'default', nodes: node.children });
    for (const slot of slotNames) areas.push({ slot, nodes: node.slots?.[slot] });
    for (const area of areas) {
      const first = area.nodes?.[0];
      const selector = first
        ? `[${idAttr}="${quoted(first.id)}"]`
        : `[${emptyAttr}="${quoted(`${node.id}:${area.slot}`)}"]`;
      const key = `${node.type}:${area.slot}`;
      if (wrapper.querySelector(selector) || warnedSlots.has(key)) continue;
      warnedSlots.add(key);
      devWarn(
        `the component bound as "${node.type}" does not render ${
          area.slot === 'default' ? 'its "children"' : `its "${area.slot}" prop`
        }, so the editor cannot show that drop area. Render it as the direct content of one element.`,
      );
    }
  });

  const mapProps = (definition as BoundWidget<any, any>).mapProps;
  let componentProps: Record<string, unknown> = props;
  if (typeof mapProps === 'function') {
    const context: MapPropsContext = { node, editing, config, pageKey };
    componentProps = (mapProps(props, context) ?? {}) as Record<string, unknown>;
  }
  const Bound = definition.component as ComponentType<any>;
  const inner = isContainer
    ? createElement(Bound, { ...componentProps, ...slots }, children)
    : createElement(Bound, { ...componentProps, ...slots });
  return createElement(definition.wrapper || 'div', { ...rootProps, ref: wrapperRef }, inner);
}

function WidgetView({ node, definition }: { node: LoomNode; definition: AnyDefinition }) {
  const { config } = useLoom();
  const editing = useEditing();
  const props = { ...widgetDefaults(definition), ...node.props };
  const rootProps = buildRootProps(config, node);

  const children = definition.container ? (
    <NodeList nodes={node.children} emptyTarget={`${node.id}:default`} />
  ) : null;
  const slots: Record<string, ReactNode> = {};
  for (const slot of definition.slots ?? []) {
    slots[slot] = <NodeList nodes={node.slots?.[slot]} emptyTarget={`${node.id}:${slot}`} />;
  }

  if (definition.propsMode === 'spread') {
    return (
      <SpreadView
        node={node}
        definition={definition}
        props={props}
        rootProps={rootProps}
        slots={slots}
        editing={editing}
      >
        {children}
      </SpreadView>
    );
  }

  const widgetProps: WidgetProps<any> = { node, props, children, slots, rootProps, editing };
  return createElement(definition.component as ComponentType<WidgetProps<any>>, widgetProps);
}

/** Renders one node (and, through its widget, its subtree). */
export const NodeRenderer = memo(function NodeRenderer({ node }: { node: LoomNode }) {
  const { config } = useLoom();
  const editing = useEditing();
  // Widgets can be registered after the first render (lazy modules, plugins).
  useRegistryVersion(config.registry);
  const definition = config.registry.get(node.type);
  if (!definition || !definition.component) {
    if (!editing) return null;
    return (
      <div {...{ [dataAttr(config, 'id')]: node.id }} className={`${config.classPrefix}-missing`} role="note">
        Missing widget: <code>{node.type}</code>
      </div>
    );
  }
  return (
    <WidgetBoundary node={node} editing={editing} config={config}>
      <WidgetView node={node} definition={definition} />
    </WidgetBoundary>
  );
});
