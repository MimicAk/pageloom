# Pageloom: contracts between packages

Pageloom is a standalone visual page builder for React front ends and Node back ends. It is new,
original code. The PHP builder in `D:\InqProjects\inq-elementor` is a reference for *which features
exist* only: no code, CSS, markup, class names, icons or assets are copied from it or from its
upstream.

| Package | Folder | Owns |
|---|---|---|
| `@mimicak/pageloom-core` | `packages/core` | Document model, tree operations, CSS compiler, controls helpers, history, validation, sanitisers, data-source clients, legacy importer. No React, no Node-only APIs. |
| `@mimicak/pageloom-react` | `packages/react` | Page runtime: provider, renderer, built-in widgets and their stylesheet, `<Region>`, `<Editable>`, `bindComponent`, SSR helper. |
| `@mimicak/pageloom-editor` | `packages/editor` | The visual editor UI (`<LoomEditor>`), its stylesheet, the editor side of the bridge. |
| `@mimicak/pageloom-server` | `packages/server` | Node REST handler, storage adapters, asset storage, auth hook. |
| demo | `examples/demo` | Vite + Express app that uses all four. Built last. |

The types and function signatures every package compiles against are in
`packages/core/src/types.ts` and `packages/core/src/api.ts`. Read both before writing code.

## Naming

- Nothing emitted anywhere may contain `elementor`, `e-con`, `inqb` or any other name from the PHP builder.
- Page output: class names and data attributes start with the configurable prefix (`config.classPrefix`,
  default `lm`). Always build them from the config, never hard-code `lm-`.
  - `lm-n-<nodeId>`: a node's own styles (`nodeClass`)
  - `lm-w-<type>`: widget type (`widgetClass`), plus BEM-style parts inside a widget: `lm-w-tabs__tab`, `lm-w-tabs__tab--active`
  - `lm-e-<editableId>`: editable override styles (`editableClass`)
- Editor UI: classes start with `lme-` (fixed, not configurable), and every rule in the editor
  stylesheet is scoped under `.lme-root` so it cannot leak into the host app.
- Because the built-in widget stylesheet must follow the prefix, `@mimicak/pageloom-react` generates it from
  the config (`getBaseCss(config)`), it is not a static file.

## DOM contract (page runtime -> editor)

The editor reads the canvas iframe's DOM directly (same origin). The runtime must emit, in every mode:

| Attribute | On | Value |
|---|---|---|
| `data-lm-id` | root element of every rendered node | node id |
| `data-lm-root` | wrapper of `document.root` in `<LoomPage>` | page key |
| `data-lm-region` | wrapper element of a `<Region>` | region id |
| `data-lm-editable` | wrapper/root element of an `<Editable>` | editable id |

(`lm` is the configured prefix.) Additional rules:

- The DOM parent of a node's root element is its slot container: sibling node roots are direct
  children of the same element, in document order. Widgets must not wrap each child individually.
- In edit mode only, an empty slot/area renders one placeholder child:
  `<div data-lm-empty="<nodeId>:<slot>">` (slot is `default` for `children`), or
  `data-lm-empty="root"` / `data-lm-empty="region:<regionId>"` for empty areas. The runtime gives it
  a minimum height; the editor styles and labels it.
- Page CSS is injected as `<style data-lm-css="<pageKey>">` (compiled with `compileDocumentCss`),
  the base widget CSS as `<style data-lm-base>`.
- A text prop whose control has `inline: true` is rendered in an element carrying
  `data-lm-inline="<propName>"`, so the editor can make it `contenteditable`.

## Component contract (`@mimicak/pageloom-react`)

```tsx
// node mode (built-in widgets)
interface WidgetProps<P> {
  node: LoomNode;
  props: P;                       // stored props merged over defaults
  children: React.ReactNode;      // rendered default slot (or the empty placeholder in edit mode)
  slots: Record<string, React.ReactNode>;
  rootProps: {                    // must be spread on the widget's root element
    className: string;            // nodeClass + widgetClass + meta.className
    id?: string;
    'data-lm-id': string;
    [attr: string]: unknown;
  };
  editing: boolean;
}

// binding a host component (spread mode): its own props are the stored props
const productCard = bindComponent(ProductCard, {
  type: 'app/product-card',
  title: 'Product card',
  controls: { title: { type: 'text', label: 'Title' }, image: { type: 'media' } },
  defaultProps: { title: 'Product' },
});
const loom = defineLoom({ widgets: [...builtinWidgets, productCard] });
```

Public exports the editor and the demo rely on (exact names):

- `LoomProvider` `{ config, dataSource?, stage?, children }`
- `LoomPage` `{ pageKey, document?, fallback? }`: renders a page built in the editor (`document.root`).
- `EditablePage` `{ pageKey, document?, children }`: wraps a hand-written page so the `<Region>`s
  and `<Editable>`s inside it know their document.
- `Region` `{ id, title?, allowedChildren?, as?, className? }`: a place inside a hand-written page
  where builder content can be added.
- `Editable` `{ id, as, title?, controls?, styleGroups?, ...props }`: renders `as` (a component or a
  tag name) with the source props overridden by the stored override; `editable(Component, options)`
  is the HOC form. `EditableText` and `EditableImage` are thin presets.
- `bindComponent(Component, definition)` -> `WidgetDefinition` with `propsMode: 'spread'`.
- `builtinWidgets: WidgetDefinition[]`, `getBaseCss(config): string`.
- `useLoomDocument(pageKey)`, `useEditing(): boolean`.
- From `@mimicak/pageloom-react/server`: `renderDocument(document, config): { html, css }` for SSR and
  static output without a browser.

## Edit mode (bridge)

The editor loads the host's real page URL in a same-origin iframe with `?lm-edit=1`
(`EDIT_QUERY_PARAM`) and sets `window[BRIDGE_GLOBAL]` (see `EditorBridge` in `types.ts`).

Runtime side (`@mimicak/pageloom-react`): when `window.parent !== window` and
`window.parent[BRIDGE_GLOBAL]` exists (wrap the access in try/catch) and its `getState().pageKey`
equals the page's key, the page is in edit mode:

1. Render `bridge.getState().document` (via `useSyncExternalStore(bridge.subscribe, …)`), not the
   fetched one.
2. `<Region>` and `<Editable>` call `registerRegion` / `registerEditable` on mount and the returned
   function on unmount.
3. Call `bridge.canvasReady({ pageKey })` after the first render.
4. Render empty placeholders and inline markers as described above. Links and form submits inside
   the canvas must not navigate.

Editor side (`@mimicak/pageloom-editor`): owns the bridge object, all pointer handling in the iframe
(hover outline, click to select, drag to move, drop from the palette), overlays, inline text editing,
and every document change (through core's tree functions and `createHistory`).

`<LoomEditor>` props: `{ config, dataSource, pageKey, previewUrl, onExit?, title? }` where
`previewUrl: string | ((pageKey: string) => string)` is the host route that renders the page. The
editor appends `lm-edit=1`.

## REST API (`@mimicak/pageloom-server` <-> `createHttpDataSource`)

All paths are relative to the mount point. Page keys may contain `/`, so they travel as the `key`
query parameter. JSON in and out. Errors: HTTP status plus `{ "error": { "code": LoomErrorCode, "message": string } }`.

| Method and path | Body | Returns | Action name for `authorize` |
|---|---|---|---|
| `GET /documents` | | `{ items: DocumentSummary[] }` | `documents:list` |
| `GET /document?key=&stage=published\|draft` | | `StoredDocument` or 404 | `document:read:published` / `document:read:draft` |
| `PUT /document?key=` | `{ document, baseVersion? }` | `StoredDocument` (draft); 409 `conflict` when `baseVersion` is stale | `document:write` |
| `POST /document/publish?key=` | | `StoredDocument` (published) | `document:publish` |
| `DELETE /document?key=` | | 204 | `document:delete` |
| `GET /revisions?key=` | | `{ items: RevisionSummary[] }` | `document:read:draft` |
| `POST /revisions/restore?key=&id=` | | `StoredDocument` (draft) | `document:write` |
| `GET /assets` | | `{ items: AssetRecord[] }` | `assets:list` |
| `POST /assets` | `multipart/form-data`, field `file` | `AssetRecord` | `assets:write` |
| `DELETE /assets?id=` | | 204 | `assets:write` |
| `GET /assets/file/<id>/<name>` | | the file | public |

- `stage` defaults to `published`. Asking for `draft` when no draft exists returns the published one.
- Security defaults: `document:read:published` and asset files are public; every other action is
  denied unless the host's `authorize(request, action)` returns true.
- The handler is built on the Fetch API (`(request: Request) => Promise<Response>`) so it runs in
  Express, Fastify, Next.js route handlers, Hono and plain `node:http`; adapters for Express and
  `node:http` ship with the package.

## Working rules for parallel sessions

- Stay inside your package folder. The only shared files are `packages/core/src/types.ts` and
  `api.ts` signatures; if you truly need a contract change, make the smallest one, and add a line
  under "Contract changes" below.
- Do not commit, do not switch branches, do not run `git` write commands. Integration and the first
  commit happen after all packages are in.
- Dependencies are pre-installed per package (see each `package.json`). If you need another one,
  `pnpm add <dep> --filter @mimicak/pageloom-<pkg>` from the repo root; if the lockfile is busy, wait and retry.
- Until core is implemented its functions throw "not implemented". Compile against the signatures,
  write your tests so they exercise your package, and re-run them once core lands (a note will be
  sent). `pnpm exec tsc -p packages/<pkg>` must pass and `pnpm exec vitest run packages/<pkg>` must pass.

## Contract changes

- **server (REST details, no type or signature changed).** Things the table above leaves open, as
  `@mimicak/pageloom-server` implements them: `POST /assets` answers **201**; both `DELETE` routes answer
  204 even when the target did not exist; `PUT /document` requires `Content-Type: application/json`
  (415 otherwise); `POST /assets` also accepts an optional text field `name` that overrides the
  file's name; the returned asset `name` is sanitised and always ends in the extension of the type
  detected from the file's bytes, so it may differ from the name sent; wrong method is 405 and a
  missing asset store is 501, both with code `unsupported`; status per code is `invalid` 400,
  `unauthorized` 401, `forbidden` 403, `not_found` 404, `conflict` 409, `too_large` 413,
  `unsupported` 415, `internal` 500. Page keys: 1 to 200 characters, no control characters, no
  backslash, no `..` segment, no leading or trailing white space (400 `invalid` otherwise).
- **react (clarifications, no core type or signature changed).** As `@mimicak/pageloom-react` implements
  the parts the contract leaves open:
  - `useLoomDocument(pageKey)` returns `{ document: LoomDocument | null, loading, error, editing }`.
  - Edit-mode detection reads `bridge.getState().document` as its store snapshot, so the bridge
    must hand out the **same document object** until the document changes (core's tree functions
    already behave that way) and call its listeners after every change.
  - `data-lm-inline` and `data-lm-empty` are emitted in edit mode only. Inline markers exist for
    top-level props only (e.g. `text`, `html`, `title`, `caption`, `submitLabel`); text inside
    repeater items (tab titles, accordion items, slides) is edited in the panel. The marked element
    holds text for `text`/`textarea` controls and sanitised HTML for `richtext`; `heading.text` and
    `icon-box.text` may hold inline HTML and are rendered sanitised.
  - Unknown widget types and widgets that throw render, in edit mode, a box that carries
    `data-lm-id` (classes `lm-missing` / `lm-error`); in view mode nothing.
  - `<Editable>`: only props named in its `controls` are ever overridden, and `defaultProps` in the
    registration holds just those props (plain JSON values). A component `as` is wrapped in a
    `<div>` carrying `data-lm-editable` and the `lm-e-<id>` class (`wrapper` prop changes the tag or
    turns it off); a tag-name `as` carries them itself. `EditableText` registers one control named
    `text` (`inline: true`); `EditableImage` one named `image` (a `MediaValue`).
  - `<Region>` always renders its wrapper (class `lm-region`); the base CSS hides it when empty.
  - Built-in prop names follow the table in the core session's notes (`heading.tag`, `text.html`,
    `html.html`, `icon-box.iconPosition`, `gallery.images` as `{ image, caption }` items or bare
    media values). `nav-menu.collapse` is a breakpoint id, `always` or `never`.
  - Additions to the listed exports: `LoomProvider` also takes `allowRawHtml`, `onFormSubmit`,
    `injectBaseCss`; `LoomPage` takes `className`, `injectCss`; `renderDocument` takes a third
    `options` argument; also exported: `useEditable`, `defineWidget`, `NodeRenderer`, `NodeList`,
    `Icon`, `resolveIcon`, `getBridge`, `usePage`, `useLoom`, each built-in widget by name, and the
    types `WidgetProps`, `LoomWidget`, `ControlsFor`, `FormSubmission`.
- **core (no signature changed, one export added).** Added `sanitizeCss(css: unknown): string`: what
  `compileDocumentCss` applies to `meta.customCss` and `settings.customCss` (removes every `@import`
  and anything that could close a `<style>` element). `api.ts` now only re-exports the modules next
  to it. Behaviour the signatures leave open is in `packages/core/README.md`: `moveNode` indexes
  refer to the target list before the move; tree functions return the same document object when
  nothing changes; `duplicateNode` on an unknown id returns `newId: ''`; `normalizeDocument(input, key)`
  lets `key` win; the widget props the legacy importer writes (table in the README);
  `sanitizeHtml` drops `id`, `name` and `data-*`.
- **editor (additions and clarifications, no core type or signature changed).** As
  `@mimicak/pageloom-editor` implements them: `<LoomEditor>` takes four more optional props, `controls`
  (`Record<string, ControlComponent>`, control types for that editor only), `autosaveDelay`
  (milliseconds, default 3000, `0` turns autosave off), `theme` (`'light' | 'dark' | 'auto'`,
  default `auto`) and `className`. Custom controls: `registerControl(type, Component)` (global,
  returns an unregister function) or the `controls` prop; lookup order is prop, `registerControl`,
  built-ins. In edit mode the editor adds one `<style data-lme-canvas>` element to the page
  document and sets `data-lme-preview` on its `<html>` while preview is on; it writes nothing else
  into the page. `canPlace` does not look at a region's `allowedChildren`, so the editor checks
  that itself. "Hide" in the navigator writes every breakpoint id to `meta.hiddenOn`. Icon values
  are stored kebab-case (`arrow-right`). The clipboard is also kept in `localStorage` under
  `lme-clipboard` so copy and paste work between pages.
