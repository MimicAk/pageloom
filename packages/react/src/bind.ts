import type { ComponentType } from 'react';
import type { ControlSchema, WidgetDefinition } from '@pageloom/core';
import type { ControlsFor, LoomWidget } from './types';

/** A widget definition for a host component: `controls` and `defaultProps` are checked against its props. */
export type BoundDefinition<P> = Omit<
  WidgetDefinition<P, ComponentType<P>>,
  'component' | 'propsMode' | 'controls' | 'defaultProps'
> & {
  /** The props that can be edited, keyed by prop name. */
  controls?: ControlsFor<P>;
  defaultProps?: Partial<P>;
};

/**
 * Makes any React component of the host app available in the editor. The
 * stored props are passed as the component's own props; the renderer wraps it
 * in an element (`wrapper`, default `div`) that carries the node's id, classes
 * and styles. With `container: true` the dropped children arrive as `children`,
 * and each name in `slots` arrives as a prop of that name.
 *
 * ```tsx
 * const productCard = bindComponent(ProductCard, {
 *   type: 'app/product-card',
 *   title: 'Product card',
 *   controls: { title: { type: 'text', label: 'Title' }, image: { type: 'media' } },
 *   defaultProps: { title: 'Product' },
 * });
 * ```
 */
export function bindComponent<P extends object>(
  Component: ComponentType<P>,
  definition: BoundDefinition<P>,
): WidgetDefinition<P, ComponentType<P>> {
  if (!definition.type) throw new Error('bindComponent: the definition needs a "type", e.g. "app/product-card".');
  return {
    category: 'custom',
    ...definition,
    controls: definition.controls as ControlSchema | undefined,
    component: Component,
    propsMode: 'spread',
  };
}

/**
 * Defines a widget in `node` mode (how the built-in widgets are written): the
 * component receives `{ node, props, children, slots, rootProps, editing }` and
 * renders its own root element with `rootProps` spread on it.
 */
export function defineWidget<P = Record<string, unknown>>(definition: LoomWidget<P>): LoomWidget<P> {
  return { propsMode: 'node', ...definition };
}
