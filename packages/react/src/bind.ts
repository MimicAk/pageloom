import { createElement, lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import type { ControlSchema, WidgetDefinition } from '@mimicak/pageloom-core';
import type { BoundWidget, ControlsFor, LoomWidget, MapPropsContext } from './types';

/** What `mapProps` returns: the component's props, without the ones the renderer supplies. */
export type MappedProps<C> = Omit<C, 'children'>;

/**
 * A widget definition for a host component. `P` is the shape of the stored
 * props (what the controls edit), `C` the component's own props. Without
 * `mapProps` they are the same type.
 */
export type BoundDefinition<P, C = P> = Omit<
  WidgetDefinition<P, ComponentType<C>>,
  'component' | 'propsMode' | 'controls' | 'defaultProps' | 'slots'
> & {
  /** The props that can be edited, keyed by prop name. Checked against `P`. */
  controls?: ControlsFor<P>;
  defaultProps?: Partial<P>;
  /** Named drop areas. Each one arrives as a prop of that name (a `ReactNode`), so it must be a prop of the component. */
  slots?: Array<keyof C & string>;
};

/**
 * `mapProps` turns the stored props into the component's props. It is optional
 * while the stored props already fit the component, and required once they differ.
 */
export type MapPropsOption<P, C> = [P] extends [MappedProps<C>]
  ? { mapProps?: (props: P, context: MapPropsContext) => MappedProps<C> }
  : { mapProps: (props: P, context: MapPropsContext) => MappedProps<C> };

/**
 * Makes any React component of the host app available in the editor.
 *
 * The stored props are passed as the component's own props; the renderer wraps
 * the component in an element (`wrapper`, default `div`) that carries the
 * node's id, classes and styles.
 *
 * - `container: true`: the widgets dropped into it arrive as `children`.
 * - `slots: ['header', 'footer']`: each named drop area arrives as a prop of
 *   that name (a `ReactNode`).
 * - `mapProps(props, context)`: converts stored values into the props the
 *   component expects (a `MediaValue` into `src` / `alt`, a `LinkValue` into
 *   `href`). Annotate its `props` parameter: that type is what `controls` and
 *   `defaultProps` are checked against.
 *
 * The component must render `children` (and every slot prop) as the direct
 * content of one element, and must not wrap the individual children: the
 * editor finds drop areas by looking at the parent element of the child nodes.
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
export function bindComponent<C extends object, P extends object = C>(
  Component: ComponentType<C>,
  definition: BoundDefinition<NoInfer<P>, C> & MapPropsOption<P, C>,
): BoundWidget<C, P> {
  if (!definition || !definition.type) {
    throw new Error('bindComponent: the definition needs a "type", e.g. "app/product-card".');
  }
  return {
    category: 'custom',
    ...definition,
    controls: definition.controls as ControlSchema | undefined,
    component: Component,
    propsMode: 'spread',
  } as BoundWidget<C, P>;
}

/** A module with the component as its default export, or the component itself. */
export type LazyComponentLoader<C> = () => Promise<{ default: ComponentType<C> } | ComponentType<C>>;

export interface LazyOptions<C> {
  /**
   * Shown while the component's code loads, and in server-rendered markup.
   * Give it the size of the real component to avoid layout shift.
   */
  fallback?: ReactNode | ((props: C) => ReactNode);
}

/** A lazily bound widget: `preload()` starts loading the component's code ahead of its first render. */
export type LazyBoundWidget<C, P = C> = BoundWidget<C, P> & { preload: () => Promise<void> };

function resolveComponent<C>(loaded: unknown, type: string): ComponentType<C> {
  if (typeof loaded === 'function') return loaded as ComponentType<C>;
  if (loaded && typeof loaded === 'object') {
    // memo() and forwardRef() components are objects.
    if ('$$typeof' in loaded) return loaded as ComponentType<C>;
    if ('default' in loaded) return resolveComponent<C>((loaded as { default: unknown }).default, type);
  }
  throw new Error(
    `bindLazyComponent("${type}"): the loader must resolve to a component or to a module with a default export. ` +
      'For a named export use () => import("./File").then((m) => m.Name).',
  );
}

/**
 * `bindComponent` for a component that is loaded on demand, so its code is
 * split from the main bundle and fetched the first time a page shows it.
 *
 * ```tsx
 * const chart = bindLazyComponent(() => import('./Chart'), {
 *   type: 'app/chart',
 *   title: 'Chart',
 *   fallback: <div style={{ height: 320 }} />,
 *   controls: { title: { type: 'text' } },
 * });
 * ```
 *
 * Server rendering: `renderToString` / `renderDocument` output the `fallback`
 * and the browser loads the component afterwards; streaming renderers
 * (`renderToPipeableStream`, `renderToReadableStream`, `prerender`) wait for it.
 */
export function bindLazyComponent<C extends object, P extends object = C>(
  load: LazyComponentLoader<C>,
  definition: BoundDefinition<NoInfer<P>, C> & MapPropsOption<P, C> & LazyOptions<C>,
): LazyBoundWidget<C, P> {
  if (!definition || !definition.type) {
    throw new Error('bindLazyComponent: the definition needs a "type", e.g. "app/chart".');
  }
  const { fallback, ...rest } = definition as BoundDefinition<P, C> & LazyOptions<C>;
  const type = rest.type;

  let pending: Promise<ComponentType<C>> | null = null;
  const loadOnce = (): Promise<ComponentType<C>> => {
    if (!pending) {
      const attempt = Promise.resolve()
        .then(load)
        .then((loaded) => resolveComponent<C>(loaded, type));
      pending = attempt;
      // A failed download can be tried again by the next preload().
      attempt.catch(() => {
        if (pending === attempt) pending = null;
      });
    }
    return pending;
  };

  const Loaded = lazy(() => loadOnce().then((component) => ({ default: component as ComponentType<any> })));

  function LazyBound(props: C) {
    const waiting = typeof fallback === 'function' ? fallback(props) : (fallback ?? null);
    return createElement(Suspense, { fallback: waiting }, createElement(Loaded, props as any));
  }
  LazyBound.displayName = `Lazy(${type})`;

  const widget = bindComponent<C, P>(LazyBound, rest as unknown as BoundDefinition<P, C> & MapPropsOption<P, C>);
  return Object.assign(widget, {
    preload: () => loadOnce().then(() => undefined),
  });
}

/**
 * Defines a widget in `node` mode (how the built-in widgets are written): the
 * component receives `{ node, props, children, slots, rootProps, editing }` and
 * renders its own root element with `rootProps` spread on it.
 */
export function defineWidget<P = Record<string, unknown>>(definition: LoomWidget<P>): LoomWidget<P> {
  return { propsMode: 'node', ...definition };
}
