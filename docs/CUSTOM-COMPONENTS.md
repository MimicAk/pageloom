# Custom components

How to put your own React components into the editor, from code.

There are four ways, from least to most involved. Pick the first one that fits.

| You have | Use | The editor user can |
|---|---|---|
| A component, and you want it in the palette | [`bindComponent`](#1-bind-an-existing-component) | add it anywhere, edit its props, style its wrapper |
| A heavy component (chart, map, editor) | [`bindLazyComponent`](#4-lazy-components) | the same; its code loads on first use |
| A widget that needs full control of its root element or inline text editing | [`defineWidget`](#7-node-mode-definewidget) | the same, plus on-canvas text editing |
| A page you wrote by hand | [`Editable` and `Region`](#10-hand-written-pages-editable-and-region) | change marked parts, drop widgets into marked places |

Everything on this page is exported from `@mimicak/pageloom-react` unless another package is named.

Contents:

1. [Bind an existing component](#1-bind-an-existing-component)
2. [Children](#2-children)
3. [Named slots](#3-named-slots)
4. [Lazy components](#4-lazy-components)
5. [`mapProps`: stored values to component props](#5-mapprops-stored-values-to-component-props)
6. [Custom control types](#6-custom-control-types)
7. [Node mode: `defineWidget`](#7-node-mode-definewidget)
8. [Plugins](#8-plugins)
9. [Registering at run time](#9-registering-at-run-time)
10. [Hand-written pages: `Editable` and `Region`](#10-hand-written-pages-editable-and-region)
11. [Server rendering](#11-server-rendering)
12. [Pitfalls](#12-pitfalls)
13. [API summary](#13-api-summary)

## 1. Bind an existing component

```tsx
// ProductCard.tsx: an ordinary component. It knows nothing about the page builder.
export interface ProductCardProps {
  title: string;
  price: number;
  badge?: string;
  onSale?: boolean;
}

export function ProductCard({ title, price, badge, onSale }: ProductCardProps) {
  return (
    <article className="product-card">
      {badge ? <span className="product-card__badge">{badge}</span> : null}
      <h3>{title}</h3>
      <p className={onSale ? 'is-sale' : undefined}>{price.toFixed(2)}</p>
    </article>
  );
}
```

```tsx
// loom.config.tsx
import { defineLoom } from '@mimicak/pageloom-core';
import { bindComponent, builtinWidgets } from '@mimicak/pageloom-react';
import { ProductCard } from './ProductCard';

export const productCard = bindComponent(ProductCard, {
  type: 'app/product-card',          // unique; use a namespace for your own widgets
  title: 'Product card',             // name in the palette
  description: 'One product with its price.',
  icon: 'shopping-bag',              // a lucide icon name
  category: 'custom',                // palette group (the default for bound components)
  keywords: ['shop', 'item'],        // extra words the palette search matches
  controls: {
    title: { type: 'text', label: 'Title' },
    price: { type: 'number', label: 'Price', min: 0, step: 0.01 },
    badge: { type: 'text', label: 'Badge' },
    onSale: { type: 'toggle', label: 'On sale' },
  },
  defaultProps: { title: 'Product', price: 10, onSale: false },
});

export const loom = defineLoom({ widgets: [...builtinWidgets, productCard] });
```

What happens at render time:

- The values stored for a node are merged over `defaultProps` and passed as the component's own
  props.
- The renderer wraps the component in one element (a `div`; set `wrapper: 'li'` or any other tag
  name to change it). That wrapper carries the node's id (`data-lm-id`), its classes
  (`lm-n-<id>`, `lm-w-app-product-card`) and so the styles set in the editor's Style tab. Your
  component's own markup is untouched.

Other definition fields you can set: `defaultStyle` (a `NodeStyle` applied to new nodes),
`styleGroups` (which groups the Style tab offers; `false` hides the tab), `allowedParents`,
`allowedChildren`, `hidden` (renderable but not in the palette).

### Type safety

`controls`, `defaultProps` and `slots` are checked against the component's props:

```tsx
bindComponent(ProductCard, {
  type: 'app/product-card',
  title: 'Product card',
  controls: {
    titel: { type: 'text' },        // error: 'titel' does not exist in ProductCardProps
  },
  defaultProps: { price: 'ten' },   // error: string is not assignable to number
  slots: ['sidebar'],               // error: 'sidebar' is not a prop of ProductCard
});
```

Only the names are checked for `controls`: TypeScript cannot know that a `number` control fits a
`number` prop, so match the control type to the prop type yourself. A prop without a control is
simply not editable.

Control types: `text`, `textarea`, `richtext`, `number`, `slider`, `select`, `toggle`, `color`,
`media`, `link`, `icon`, `repeater`, and [your own](#6-custom-control-types). What each one stores:

| Control | Stored value |
|---|---|
| `text`, `textarea`, `select`, `color`, `icon` | a string (`select` stores the option's `value`) |
| `richtext` | an HTML string. Sanitise it before rendering, or render it through a built-in widget |
| `number`, `slider` | a number |
| `toggle` | a boolean |
| `media` | `{ url, alt?, width?, height?, id? }` (`MediaValue`) |
| `link` | `{ href, target?, rel? }` (`LinkValue`) |
| `repeater` | an array of objects with the repeater's `fields` |

`media` and `link` values are objects, which is rarely what an existing component takes. That is
what [`mapProps`](#5-mapprops-stored-values-to-component-props) is for.

## 2. Children

Set `container: true` and the widgets an editor drops into the component arrive as `children`:

```tsx
export function Panel({ heading, children }: { heading: string; children?: ReactNode }) {
  return (
    <section className="panel">
      <h3>{heading}</h3>
      <div className="panel__body">{children}</div>
    </section>
  );
}

export const panel = bindComponent(Panel, {
  type: 'app/panel',
  title: 'Panel',
  container: true,
  controls: { heading: { type: 'text', label: 'Heading' } },
  defaultProps: { heading: 'Panel' },
  // Optional: what a new panel starts with.
  defaultChildren: [{ type: 'text', props: { html: '<p>Panel content</p>' } }],
  // Optional: restrict what can be dropped in.
  // allowedChildren: ['heading', 'text', 'button'],
});
```

**Where to render `children`.** The editor finds a drop area by looking at the DOM: the parent
element of the child nodes is the drop area. So:

1. Render `{children}` as the direct content of **one element** (`.panel__body` above).
2. Put **nothing else** in that element: no heading before the children, no button after them.
3. Do **not wrap the individual children** (`React.Children.map(children, c => <li>{c}</li>)`
   breaks the editor: the child roots are no longer siblings in one parent).
4. Always render that element, also when there are no children. In the editor an empty area
   receives a placeholder (`<div data-lm-empty="<nodeId>:default">`) as `children`; it must end up
   in the DOM for the editor to offer the area as a drop target. Do not test `children` for
   emptiness to hide the element.

Outside the editor an empty area renders nothing.

In development, in the editor, a console warning names a bound container whose `children` did not
reach the DOM.

## 3. Named slots

For more than one drop area, list the slot names. Each one arrives as a prop of that name, holding
a `ReactNode`:

```tsx
interface LayoutProps {
  title: string;
  header?: ReactNode;
  aside?: ReactNode;
}

export function Layout({ title, header, aside }: LayoutProps) {
  return (
    <div className="layout">
      <header className="layout__header">{header}</header>
      <h2>{title}</h2>
      <aside className="layout__aside">{aside}</aside>
    </div>
  );
}

export const layout = bindComponent(Layout, {
  type: 'app/layout',
  title: 'Layout',
  slots: ['header', 'aside'],   // checked: each must be a prop of Layout
  controls: { title: { type: 'text', label: 'Title' } },
});
```

The four rules of the previous section apply to each slot prop: one element per slot, nothing else
in it, children not wrapped, element always rendered. The placeholder of an empty slot is
`<div data-lm-empty="<nodeId>:<slotName>">`.

`container: true` and `slots` can be combined: `children` is then the default area and the slot
props are the additional ones. A slot name must not also be the name of a control.

## 4. Lazy components

`bindLazyComponent` takes a loader in place of the component. The component's code becomes a
separate chunk that is fetched the first time a page (or the editor's canvas) shows the widget.

```tsx
import { bindLazyComponent } from '@mimicak/pageloom-react';

export const chart = bindLazyComponent(() => import('./Chart'), {
  type: 'app/chart',
  title: 'Chart',
  icon: 'chart-bar',
  // Shown while the code loads. Give it the size of the real thing to avoid a layout jump.
  fallback: <div style={{ height: 320 }} aria-hidden="true" />,
  controls: { title: { type: 'text', label: 'Title' } },
  defaultProps: { title: 'Sales' },
});
```

- The loader resolves to a module with the component as its **default export**, or to the
  component itself. For a named export: `() => import('./Chart').then((m) => m.Chart)`.
- `fallback` is a node, or a function of the component's props:
  `fallback: (props) => <Skeleton title={props.title} />`. Without one, nothing is shown while
  loading. The wrapper element with the node's id and styles is there from the start, so the
  editor can select the widget before its code has arrived.
- Everything `bindComponent` accepts works here too: `container`, `slots`, `mapProps`.
- The returned widget has `preload()`, which starts the download early and resolves when the code
  is there: `onMouseEnter={() => chart.preload()}`, or `await chart.preload()` before a server
  render. A failed download is retried by the next `preload()`.
- The props and controls are typed from the loader's component, exactly as with `bindComponent`.

Only the component's code is deferred. The definition (title, icon, controls) is part of the main
bundle, so the widget is in the palette immediately.

## 5. `mapProps`: stored values to component props

The editor stores what its controls produce; your component takes what it was written to take.
`mapProps` translates between the two, so the component does not change:

```tsx
import type { LinkValue, MediaValue } from '@mimicak/pageloom-core';
import { bindComponent, linkProps, mediaSrc } from '@mimicak/pageloom-react';

// The component's own props: plain strings.
function Hero(props: { heading: string; src: string; alt: string; href?: string; target?: string; rel?: string }) { ... }

// What the editor stores.
interface HeroSettings {
  heading: string;
  image: MediaValue | null;
  link: LinkValue | null;
}

export const hero = bindComponent(Hero, {
  type: 'app/hero',
  title: 'Hero',
  controls: {                        // checked against HeroSettings
    heading: { type: 'text', label: 'Heading' },
    image: { type: 'media', label: 'Image' },
    link: { type: 'link', label: 'Link' },
  },
  defaultProps: { heading: 'Welcome' },   // checked against HeroSettings
  mapProps: (settings: HeroSettings, context) => ({   // must return Hero's props
    heading: settings.heading,
    src: mediaSrc(settings.image),
    alt: settings.image?.alt ?? '',
    ...linkProps(settings.link),
  }),
});
```

**Annotate the first parameter** (`settings: HeroSettings`). That annotation is the type of the
stored props: `controls` and `defaultProps` are checked against it, and the return value is checked
against the component's props (without `children`, which the renderer supplies). When the stored
shape does not fit the component, leaving `mapProps` out is a compile error.

`mapProps(props, context)`:

- `props`: the stored values merged over `defaultProps` and the controls' `default`s.
- `context`: `{ node, editing, config, pageKey }`. `node` is the `LoomNode` (its `id` makes a
  stable key or DOM id), `editing` is `true` inside the editor, `pageKey` is the page being
  rendered or `null`.
- It runs on every render of the node, on the server too. Keep it a cheap, pure function: no
  hooks, no fetching, no side effects.
- Children and slots are added after `mapProps`, so it cannot drop them by accident.

Helpers for the two object-valued controls:

| Helper | Returns |
|---|---|
| `mediaSrc(media)` | the image URL, or `''` when there is none or it is unsafe |
| `mediaProps(media, fallbackAlt?)` | `{ src, alt, width?, height? }` for an `<img>`, or `null` |
| `linkProps(link)` | `{ href, target?, rel? }`, or `{}`. Always an object, so it can be spread |

All three accept a stored object or a plain URL string, reject `javascript:` and similar URLs, and
`linkProps` adds `rel="noopener noreferrer"` to links that open a new tab.

`mapProps` is also the place to rename props, convert units, or derive one prop from two settings.

## 6. Custom control types

A control's `type` can be any string. The built-in names are drawn by the editor; for any other
name you register a control component **with the editor** (`@mimicak/pageloom-editor`), not with the
renderer:

```tsx
// In the code that mounts the editor.
import { registerControl, type ControlProps } from '@mimicak/pageloom-editor';

function ProductPicker({ id, value, onChange, field }: ControlProps<string>) {
  const products = useProducts();
  return (
    <select id={id} value={value ?? ''} onChange={(event) => onChange(event.target.value || undefined)}>
      <option value="">{field.placeholder ?? 'Choose a product'}</option>
      {products.map((product) => (
        <option key={product.id} value={product.id}>{product.name}</option>
      ))}
    </select>
  );
}

registerControl('app/product', ProductPicker);
```

```tsx
// In the widget definition.
controls: { productId: { type: 'app/product', label: 'Product' } }
```

A control receives `{ field, name, id, value, onChange, values }`: put `id` on the main input (the
label points at it), call `onChange(undefined)` to clear the stored value, and read sibling values
from `values`. `registerControl` returns a function that removes the control again; an editor
instance can also take controls through its `controls` prop. See the `@mimicak/pageloom-editor` README for
the details.

The stored value must be JSON (strings, numbers, booleans, arrays, plain objects). The renderer
never needs the control: pages render without `@mimicak/pageloom-editor` in the bundle. A page whose
widget uses a control type that is not registered still renders; only that one field cannot be
edited.

## 7. Node mode: `defineWidget`

The built-in widgets are written this way. Use it when you need what a bound component cannot do:
your own root element (no wrapper), text that is edited directly on the canvas, or access to the
node.

```tsx
import { defineWidget, type WidgetProps } from '@mimicak/pageloom-react';
import { sanitizeHtml } from '@mimicak/pageloom-core';

interface NoteProps {
  title: string;
  body: string;
  tone: 'info' | 'warning';
}

function Note({ props, rootProps, children, editing }: WidgetProps<NoteProps>) {
  return (
    // 1. rootProps goes on the root element. Add to its className, never replace it.
    <aside {...rootProps} className={`${rootProps.className} note note--${props.tone}`}>
      {/* 2. data-lm-inline="<prop>" (edit mode only) lets the text be edited in place. */}
      <strong {...(editing ? { 'data-lm-inline': 'title' } : {})}>{props.title}</strong>
      <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(props.body) }} />
      {/* 3. children as the only content of one element, as in section 2. */}
      <div className="note__content">{children}</div>
    </aside>
  );
}

export const note = defineWidget<NoteProps>({
  type: 'app/note',
  title: 'Note',
  icon: 'sticky-note',
  component: Note,
  container: true,
  controls: {
    title: { type: 'text', label: 'Title', inline: true },
    body: { type: 'richtext', label: 'Text' },
    tone: { type: 'select', label: 'Tone', options: [{ label: 'Info', value: 'info' }, { label: 'Warning', value: 'warning' }] },
  },
  defaultProps: { title: 'Note', body: '<p>Text</p>', tone: 'info' },
});
```

The component receives one object:

| Prop | |
|---|---|
| `props` | the stored values over the defaults |
| `rootProps` | `className`, `data-lm-id` and friends. Must be spread on the root element |
| `children` | the default drop area (`container: true`) |
| `slots` | `Record<string, ReactNode>`, one entry per name in `slots` |
| `node` | the `LoomNode` |
| `editing` | `true` inside the editor |

Rules that a node-mode widget must keep:

- Exactly one root element, with `rootProps` on it, on every render path (also "empty" and
  "loading" states). Returning `null` makes the node unselectable.
- Stored HTML and URLs are untrusted input: pass HTML through `sanitizeHtml` and URLs through
  `sanitizeUrl` (both from `@mimicak/pageloom-core`) or the `mediaSrc` / `linkProps` helpers.
- Mark a control `inline: true` only if the component renders that prop as the text of an element
  carrying `data-lm-inline="<prop>"` in edit mode. With a custom `classPrefix` the attribute is
  `data-<prefix>-inline`.
- In edit mode, switch off what fights the editor: autoplay, timers that move content, navigation,
  opening overlays on click.

## 8. Plugins

A plugin is a named bundle of widgets, blocks and palette categories. It is how a feature module
or a shared package hands its widgets to the app in one value:

```tsx
// shop/loom-plugin.tsx
import { definePlugin } from '@mimicak/pageloom-react';

export const shopPlugin = definePlugin({
  name: 'acme/shop',
  widgets: [productCard, productGrid],
  categories: [{ id: 'shop', title: 'Shop' }],   // widgets with category: 'shop' appear under it
  blocks: [
    {
      id: 'shop/featured',
      title: 'Featured products',
      category: 'Shop',
      template: {
        type: 'section',
        children: [
          { type: 'heading', props: { text: 'Featured', tag: 'h2' } },
          { type: 'app/product-grid', props: { count: 3 } },
        ],
      },
    },
  ],
});
```

```tsx
// loom.config.tsx
import { defineLoom } from '@mimicak/pageloom-core';
import { builtinBlocks, builtinCategories, builtinWidgets, withPlugins } from '@mimicak/pageloom-react';

export const loom = defineLoom(
  withPlugins(
    { widgets: builtinWidgets, blocks: builtinBlocks, categories: builtinCategories, tokens: { ... } },
    [shopPlugin, blogPlugin],
  ),
);
```

`withPlugins(input, plugins)` returns a new input for `defineLoom`: the input's own widgets, blocks
and categories first, then each plugin's in order. Every other field of the input is passed
through.

**Duplicates.** When two widgets have the same `type`, or two blocks the same `id`, the **last
one wins** and keeps the position of the first in the palette. In development a console warning
names both sources. This is also how a plugin replaces a built-in widget on purpose: export a
widget with `type: 'heading'` and list the plugin after the built-ins.

`builtinPlugin` is the built-in set as a plugin (`builtinWidgets`, `builtinBlocks`,
`builtinCategories`), for `withPlugins({}, [builtinPlugin, shopPlugin])`.

A block's `template` may use any registered widget type. Its `style` replaces the widget's
`defaultStyle` for that node, so restate responsive rules you rely on.

## 9. Registering at run time

Widgets do not have to be known when `defineLoom` runs. A route that loads later can add its own:

```tsx
import { registerWidget, unregisterWidget, registerPlugin, useRegisteredWidgets } from '@mimicak/pageloom-react';

// Add (or replace) one widget. Returns the function that removes it again.
const remove = registerWidget(loom, productCard);
remove();

unregisterWidget(loom, 'app/product-card');   // true if it was registered

// A whole plugin: widgets, blocks and categories. Returns its undo.
const undo = registerPlugin(loom, shopPlugin);
```

- Pages that are on screen update at once: a node whose type was unknown renders as soon as its
  widget is registered, and disappears again when the widget is removed (the editor shows a
  "Missing widget" box in its place). The node's data is never touched.
- Registering a `type` that exists replaces the definition; rendered nodes switch to the new one.
- The function returned by `registerWidget` only removes the definition it added. If something
  else has replaced the type in the meantime, it does nothing.

In an effect:

```tsx
useEffect(() => registerWidget(loom, productCard), []);
```

`useRegisteredWidgets(config?)` returns the current list of definitions and re-renders the calling
component when the list changes. Without an argument it reads the config of the enclosing
`<LoomProvider>`:

```tsx
function WidgetCount() {
  const widgets = useRegisteredWidgets();
  return <span>{widgets.length} widgets</span>;
}
```

With `registerPlugin`, widgets go through the registry and so take effect immediately. Blocks and
categories are added to `config.blocks` / `config.categories`, which are plain arrays: code that
has already read them sees the additions the next time it reads.

A page that is server-rendered must have its widgets registered **before** the render, on the
server and in the browser alike: a widget registered later is missing from the HTML and only
appears once it is registered. Prefer `withPlugins` for anything a first render can contain.

## 10. Hand-written pages: `Editable` and `Region`

When the page stays a React component you write, you do not register widgets for its fixed parts.
You mark them:

```tsx
import { EditablePage, Editable, Region } from '@mimicak/pageloom-react';

export function AboutPage() {
  return (
    <EditablePage pageKey="about">
      <Editable
        id="team-card"
        as={TeamCard}
        title="Team card"
        controls={{
          name: { type: 'text', label: 'Name' },
          photo: { type: 'media', label: 'Photo' },
        }}
        name="Maria Jensen"
        photo={{ url: '/maria.jpg', alt: 'Maria' }}
      />

      {/* Editors can drop widgets here: built-in ones and everything you bound above. */}
      <Region id="below-team" title="Below the team" allowedChildren={['heading', 'text', 'app/product-card']} />
    </EditablePage>
  );
}
```

- **`Editable`** renders `as` with the props you wrote, overridden by what an editor stored for
  that `id`. Only props named in `controls` can change. `editable(Component, options)` declares
  the options once and returns a component that takes `id` and the props.
- **`Region`** is a drop area in your layout. Every widget of the config can go in, bound
  components included, unless `allowedChildren` narrows it.

How this relates to `bindComponent`:

| | `Editable` | `bindComponent` |
|---|---|---|
| Where the component sits | fixed, in your JSX | wherever an editor puts it |
| How many | the ones you wrote | as many as editors add |
| Defaults | the props in your JSX | `defaultProps` |
| Can be removed by an editor | no | yes |

The same component can be used both ways. `mapProps`, children and slots belong to bound widgets;
an `Editable` passes the stored values straight to the component, so give a component that takes
`src` / `href` a thin adapter component when you want a `media` or `link` control on it.

The full reference for `EditablePage`, `EditableText`, `EditableImage`, `Editable`, `editable()`
and `useEditable` is in the [`@mimicak/pageloom-react` README](../packages/react/README.md#2-hand-written-pages).

## 11. Server rendering

- **Bound components** render on the server like any component. `mapProps` runs there too.
- **Lazy components** depend on the renderer:
  - `renderToString`, `renderToStaticMarkup` and `renderDocument` (from `@mimicak/pageloom-react/server`)
    do not wait: they output the `fallback` inside the node's wrapper, and the browser loads the
    component after hydration. Nothing throws.
  - Streaming renderers (`renderToPipeableStream`, `renderToReadableStream`, `prerender`) wait
    for the component and send its markup.
  - When the component's markup must be in the HTML (search engines, visitors without
    JavaScript), use a streaming renderer, or bind the component with `bindComponent` on the
    server build. `preload()` warms the module cache but does not by itself make a
    non-streaming render wait.
- **Give the fallback a size.** It is what occupies the space in server-rendered HTML.
- **Nothing in a definition may touch `window` or `document` at module level** or during render.
  Read them in effects. `context.editing` is always `false` on the server.
- **Register before rendering** (section 9).
- The widgets' stylesheet does not cover your components: ship their CSS as you do for the rest
  of the app. The editor's canvas is your real page, so that CSS is there in the editor too.

## 12. Pitfalls

**The drop area does not appear in the editor.** The component does not render `children` (or a
slot prop), renders it only when it is non-empty, or renders other elements next to it in the same
parent. See the four rules in [section 2](#2-children).

**Children are wrapped one by one.** `React.Children.map`, `cloneElement` and render props that
wrap each child change the DOM shape the editor relies on: drag and drop then puts things in the
wrong place. A layout that needs a wrapper per item should take `slots`, or be a container whose
*children* are another bound widget (`allowedChildren: ['app/tab']`).

**The component portals its content.** Content rendered through `createPortal` (dialogs,
popovers) is not inside the node's wrapper, so the editor cannot select or fill it. Render in
place while `context.editing` is true (pass it on through `mapProps`), as the built-in `modal`
and `off-canvas` widgets do.

**Stored values are not what the component expects.** A `media` control stores an object, not a
URL; a `link` control an object, not an `href`. Use `mapProps` with `mediaSrc` / `linkProps`.

**A stored value has the wrong type.** Documents outlive your code. After you change a control
from `text` to `number`, old pages still hold strings. Coerce in `mapProps`
(`Number(settings.count) || 0`) when a prop's type has changed.

**Renaming a `type`.** Nodes are stored by `type`. Rename it and existing nodes become "missing".
Keep the old type registered with `hidden: true` (same component), or migrate the documents.

**Functions and elements as props.** Only JSON is stored. Callbacks, class instances and React
elements cannot be edited or saved; supply them in `mapProps` or inside the component.

**Unstable `mapProps` output.** `mapProps` runs on each render and returns a new object, so a
component wrapped in `React.memo` re-renders with it. That is normally fine; if the component is
expensive, memoise inside it on the primitive values.

**The wrapper is in the way of a layout.** The wrapper is a plain `div` by default. If a parent
layout expects the component as a direct flex or grid child, the wrapper is that child now. Choose
the tag with `wrapper` and size the wrapper through `defaultStyle`. Do not give it
`display: contents`: an element without a box cannot be selected or outlined on the canvas.

**Client-only components.** A component that reads `window` while rendering breaks server
rendering. Bind it with `bindLazyComponent` (the server then renders the fallback) or guard the
access.

**Same `type` twice.** The last definition wins, silently in production. Watch the development
console for the duplicate warning.

**Interactivity in the editor.** Clicks on the canvas select; links and form submits are stopped
by the page. Timers, carousels and autoplaying media keep running unless you stop them when
`editing` is true.

## 13. API summary

```ts
// Binding
bindComponent<C, P = C>(Component: ComponentType<C>, definition): BoundWidget<C, P>
bindLazyComponent<C, P = C>(load: () => Promise<{ default: ComponentType<C> } | ComponentType<C>>, definition & { fallback? }): LazyBoundWidget<C, P>
defineWidget<P>(definition: LoomWidget<P>): LoomWidget<P>

// definition (bindComponent / bindLazyComponent)
{
  type: string; title: string;
  description?; icon?; category?; keywords?;
  controls?: ControlsFor<P>;             // names checked against the stored props P
  defaultProps?: Partial<P>;
  defaultStyle?: NodeStyle;
  defaultChildren?: NodeTemplate[];
  container?: boolean;                   // dropped widgets arrive as children
  slots?: Array<keyof C & string>;       // each arrives as a prop of that name
  mapProps?: (props: P, context: MapPropsContext) => Omit<C, 'children'>;  // required when P does not fit C
  wrapper?: string;                      // wrapper tag, default 'div'
  allowedChildren?; allowedParents?; styleGroups?; hidden?;
}

interface MapPropsContext { node: LoomNode; editing: boolean; config: LoomConfig; pageKey: string | null }
type LazyBoundWidget<C, P> = BoundWidget<C, P> & { preload(): Promise<void> }

// Helpers for mapProps
mediaSrc(media: unknown): string
mediaProps(media: unknown, fallbackAlt?: string): { src: string; alt: string; width?: number; height?: number } | null
linkProps(link: unknown): { href?: string; target?: '_blank'; rel?: string }

// Plugins
definePlugin(plugin: { name: string; widgets?; blocks?; categories? }): LoomPlugin
withPlugins(input?: LoomConfigInput, plugins?: LoomPlugin[]): LoomConfigInput
builtinPlugin: LoomPlugin

// Run time
registerWidget(config: LoomConfig, definition: WidgetDefinition): () => void
unregisterWidget(config: LoomConfig, type: string): boolean
registerPlugin(config: LoomConfig, plugin: LoomPlugin): () => void
useRegisteredWidgets(config?: LoomConfig): WidgetDefinition[]

// Built-in sets
builtinWidgets: WidgetDefinition[]
builtinCategories: WidgetCategory[]
builtinBlocks: BlockDefinition[]
builtinBlockCategories: readonly string[]
```

The example app (`examples/demo/src/loom.config.tsx`) shows a bound component, a container, a
`mapProps` binding, a lazy component and a plugin, wired into one config.
