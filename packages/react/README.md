# @pageloom/react

The page runtime of Pageloom: it renders pages built in the visual editor, makes hand-written
React pages editable, and lets you offer your own components in the editor.

- Works with React 18 and 19, on the server and in the browser.
- Every class name and data attribute it emits starts with your configured prefix (default `lm`).
- The built-in widgets inherit your fonts and colours; their stylesheet has zero specificity
  (`:where(...)`), so your own CSS always wins without `!important`.
- Stored HTML and URLs are sanitised before they reach the DOM.

```
pnpm add @pageloom/core @pageloom/react
```

## Setup

Create one config and share it between the runtime, the editor and the server.

```tsx
// loom.config.ts
import { defineLoom, createHttpDataSource } from '@pageloom/core';
import { builtinWidgets } from '@pageloom/react';

export const loom = defineLoom({ widgets: [...builtinWidgets] });
export const dataSource = createHttpDataSource('/api/loom');
```

```tsx
// App.tsx
import { LoomProvider } from '@pageloom/react';
import { loom, dataSource } from './loom.config';

export function App() {
  return (
    <LoomProvider config={loom} dataSource={dataSource}>
      <Routes />
    </LoomProvider>
  );
}
```

`LoomProvider` props:

| Prop | Default | |
|---|---|---|
| `config` | required | From `defineLoom`. |
| `dataSource` | none | Where pages load their documents when you do not pass `document`. |
| `stage` | `'published'` | `'draft'` to preview unpublished changes. |
| `onFormSubmit` | none | Receives every `form` widget entry (see [Forms](#forms)). |
| `allowRawHtml` | `false` | Let the `html` widget output unsanitised markup, scripts included. |
| `injectBaseCss` | `true` | Set to `false` if you add `getBaseCss(config)` to your own stylesheet. |

In the Next.js App Router, use these components from a client component (`'use client'`).

## 1. Pages built in the editor

```tsx
import { LoomPage } from '@pageloom/react';

export function LandingPage() {
  return <LoomPage pageKey="landing" fallback={<Spinner />} />;
}
```

`LoomPage` loads the document for `pageKey` from the provider's data source and renders it.
Pass `document` when you already have it (server rendering, static data); pass `document={null}`
to say "there is none" and show the `fallback`.

It renders:

```html
<style data-lm-css="landing">/* this page's styles */</style>
<div data-lm-root="landing" class="lm-root">
  <section class="lm-n-k3f9 lm-w-container" data-lm-id="k3f9">…</section>
</div>
```

A widget type that is not registered renders nothing. A widget that throws is caught by its own
error boundary and renders nothing, so the rest of the page stays up.

## 2. Hand-written pages

Keep writing the page yourself, and mark what editors may change.

```tsx
import { EditablePage, EditableText, EditableImage, Editable, Region } from '@pageloom/react';

export function AboutPage() {
  return (
    <EditablePage pageKey="about">
      <header className="hero">
        <EditableText id="hero-title" as="h1">We build furniture that lasts</EditableText>
        <EditableText id="hero-lead" as="p" multiline>
          Three generations of joiners, one workshop.
        </EditableText>
        <EditableImage id="hero-image" src="/workshop.jpg" alt="Our workshop" width={1200} height={600} />
      </header>

      {/* Editors can drop any widgets here */}
      <Region id="after-hero" title="Below the hero" />

      <Editable
        id="team-card"
        as={TeamCard}
        title="Team card"
        controls={{
          name: { type: 'text', label: 'Name' },
          photo: { type: 'media', label: 'Photo' },
          bio: { type: 'richtext', label: 'Bio' },
        }}
        name="Maria Jensen"
        photo={{ url: '/maria.jpg', alt: 'Maria' }}
        bio="<p>Founder and master joiner.</p>"
      />

      <Region id="before-footer" allowedChildren={['heading', 'text', 'button']} />
    </EditablePage>
  );
}
```

What you write in the source is the default. What an editor changes is stored per `id` in the
page's document and applied on top; removing the change brings your source value back. Ids must be
unique within the page and stable over time.

### `EditablePage`

`{ pageKey, document?, children }`. Adds no element of its own. Until the document has loaded
(or when there is none) the page renders exactly as written.

### `Region`

`{ id, title?, allowedChildren?, as?, className? }`. Renders `<div data-lm-region="id">` (or the
tag in `as`) with the widgets dropped into it. The wrapper is always rendered; the base stylesheet
hides it while it is empty.

### `EditableText`

```tsx
<EditableText id="tagline" as="h2" className="tagline">Made to measure</EditableText>
<EditableText id="intro" as="div" rich text="<p>Rich <strong>text</strong></p>" />
```

`as` is a text tag (default `span`); other props go to that element. `multiline` keeps line
breaks, `rich` stores sanitised HTML. The text can be edited directly on the canvas.

### `EditableImage`

Takes the props of `<img>`. Editors can replace the image and its alternative text.

### `Editable` and `editable()`

`<Editable id as={ComponentOrTag} controls={...} {...props} />` renders `as` with your props,
overridden by the stored values. Two rules keep this safe and predictable:

- Only the props named in `controls` can be changed. Control names are checked against the
  component's props by TypeScript.
- Stored `richtext` values are sanitised, and URLs in `link` and `media` values are checked,
  before your component receives them.

A component is wrapped in a `<div>` that carries the marker and the styles set in the editor.
Use `wrapper="li"` for another tag, or `wrapper={false}` to receive `className` and the
`data-lm-editable` attribute as props and put them on your own root element. Tag names
(`as="a"`) never get a wrapper.

Declare the options once with the HOC form:

```tsx
import { editable } from '@pageloom/react';

export const EditableTeamCard = editable(TeamCard, {
  title: 'Team card',
  controls: { name: { type: 'text' }, photo: { type: 'media' } },
  styleGroups: ['spacing', 'background', 'border'],
});

<EditableTeamCard id="team-maria" name="Maria Jensen" photo={{ url: '/maria.jpg' }} />
```

### `useEditable`

For markup the presets do not fit:

```tsx
function Price({ id, amount }: { id: string; amount: string }) {
  const { props, rootProps, inline } = useEditable<{ amount: string }>({
    id,
    title: 'Price',
    controls: { amount: { type: 'text', inline: true } },
    defaultProps: { amount },
  });
  return (
    <p {...rootProps} className={`price ${rootProps.className}`}>
      from <strong {...inline('amount')}>{props.amount}</strong>
    </p>
  );
}
```

## 3. Your components as widgets

```tsx
import { bindComponent, builtinWidgets } from '@pageloom/react';
import { defineLoom } from '@pageloom/core';
import { ProductCard } from './ProductCard';

const productCard = bindComponent(ProductCard, {
  type: 'app/product-card',
  title: 'Product card',
  icon: 'shopping-bag',
  controls: {
    title: { type: 'text', label: 'Title' },
    price: { type: 'number', label: 'Price' },
    image: { type: 'media', label: 'Image' },
  },
  defaultProps: { title: 'Product', price: 10 },
});

export const loom = defineLoom({ widgets: [...builtinWidgets, productCard] });
```

The stored values are passed as the component's own props. `controls` and `defaultProps` are
checked against the component's prop types, so a typo in a control name is a compile error. The
renderer wraps the component in an element (`wrapper`, default `div`) that carries the node's id,
classes and styles. With `container: true` dropped widgets arrive as `children`; each name in
`slots` arrives as a prop of that name. Bound components appear under "Your components" in the
editor.

For full control over the root element, write a widget in node mode:

```tsx
import { defineWidget, type WidgetProps } from '@pageloom/react';

function Badge({ props, rootProps }: WidgetProps<{ label: string }>) {
  return <span {...rootProps}>{props.label}</span>; // rootProps must go on the root element
}

export const badge = defineWidget<{ label: string }>({
  type: 'app/badge',
  title: 'Badge',
  component: Badge,
  controls: { label: { type: 'text', inline: true } },
  defaultProps: { label: 'New' },
});
```

## Built-in widgets

`builtinWidgets` contains: `container`, `grid`, `spacer`, `heading`, `text`, `button`, `image`,
`icon`, `icon-box`, `divider`, `alert`, `testimonial`, `progress`, `social-icons`, `html`, `video`,
`gallery`, `carousel`, `tabs`, `accordion`, `counter`, `form`, `nav-menu`. Each is also exported by
name (`heading`, `iconBox`, `navMenu`, ...), so you can register a subset.

- **Layout.** `container` is a flex box (direction, wrap, justify, align, gap, boxed content
  width, HTML tag, optional link). `grid` has a `columns` prop; set a different
  `grid-template-columns` per breakpoint in the Style tab (its default style already folds to two
  columns on `tablet` and one on `mobile`).
- **Icons** are [lucide](https://lucide.dev) icons by name (`arrow-right`). Unknown names fall back
  to a neutral icon or to nothing. The whole lucide icon map is imported so that any name can be
  resolved; account for that in your bundle.
- **Video** embeds use `youtube-nocookie.com` and Vimeo's `dnt=1`. Only ids that match the
  providers' formats are placed in an embed URL.
- **`html`** output is sanitised unless the provider has `allowRawHtml`.
- **`nav-menu`** folds into a menu button below the breakpoint chosen in its settings. The choices
  are the breakpoint ids `mobile` and `tablet` (plus always / never).
- **Accessibility.** Tabs, accordion, carousel, gallery viewer, nav menu and form follow the
  WAI-ARIA patterns for their roles, with keyboard support (arrow keys, Home / End, Escape) and
  visible focus. Animation respects `prefers-reduced-motion`.

### Theming

The stylesheet uses your text colour and font. Two custom properties colour the solid button, the
form's submit button and the progress bar:

```css
:root {
  --lm-accent: #0f766e;
  --lm-accent-contrast: #fff;
}
```

`getBaseCss(config)` returns the stylesheet as a string, generated for your prefix and breakpoints.

### Forms

A `form` widget collects its fields into one object and then:

1. calls the provider's `onFormSubmit` when there is one, or
2. posts JSON to the widget's action URL.

```tsx
<LoomProvider
  config={loom}
  onFormSubmit={async ({ formName, pageKey, data }) => {
    await api.leads.create({ formName, pageKey, ...data });
    // return false or throw to show the form's error message
  }}
>
```

The payload (also the JSON body in case 2):

```json
{ "formId": "k3f9", "formName": "Contact", "pageKey": "landing", "action": "", "data": { "name": "Ada", "subscribe": true } }
```

Each form has a hidden honeypot field. An entry that fills it in is shown the success message and
is never sent. Validate and rate-limit on the server as you would for any public form.

## Server rendering

Inside your own server render, pass the document so nothing has to load:

```tsx
<LoomProvider config={loom}>
  <LoomPage pageKey="landing" document={document} />
</LoomProvider>
```

The provider and the page emit their `<style>` elements next to the markup, so the first paint is
styled. No component touches `window` while rendering.

For static output without your app:

```ts
import { renderDocument } from '@pageloom/react/server';

const { html, css } = renderDocument(document, loom);
// css: the widgets' stylesheet + this page's styles. html: the page markup, without <style> tags.
```

`renderDocument(document, config, { includeBaseCss?, allowRawHtml?, className? })` uses
`renderToStaticMarkup`: the result is not meant to be hydrated, and (as with any React server
render) a widget that throws fails the whole render.

## Hooks

- `useLoomDocument(pageKey)` returns `{ document, loading, error, editing }`.
- `useEditing()` is `true` when the page is shown inside the editor. Use it to switch off
  behaviour that gets in the way of editing (autoplay, redirects, analytics).

## Edit mode

You do not enable anything. The editor opens your page's real URL in an iframe (with `?lm-edit=1`)
and exposes a bridge object to it. When a `LoomPage` or `EditablePage` finds that bridge and the
bridge is editing its `pageKey`, it:

- renders the editor's live document instead of the stored one, and follows every change;
- registers its regions and editables with the editor;
- shows a placeholder in every empty slot and region, and a labelled box for unknown or broken
  widgets;
- stops links and form submits anywhere in the page from navigating.

So the route that serves a page must render it for the editor's user too, and must be on the same
origin as the editor.

## DOM reference

| Attribute | On |
|---|---|
| `data-lm-id="<nodeId>"` | root element of every rendered node |
| `data-lm-root="<pageKey>"` | wrapper of a `LoomPage` |
| `data-lm-region="<regionId>"` | wrapper of a `Region` |
| `data-lm-editable="<editableId>"` | root or wrapper of an editable |
| `data-lm-css="<pageKey>"`, `data-lm-base` | the page and base `<style>` elements |
| `data-lm-empty`, `data-lm-inline` | edit mode only: empty-slot placeholders, inline-editable text |

Classes: `lm-n-<nodeId>` (a node's own styles), `lm-w-<type>` and `lm-w-<type>__part--modifier`
(widgets), `lm-e-<editableId>` (editable overrides), `lm-root`, `lm-region`. `lm` is your
`classPrefix`.
