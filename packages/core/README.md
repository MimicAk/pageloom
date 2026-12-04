# @mimicak/pageloom-core

The framework-free heart of Pageloom: the document model, immutable tree operations, the CSS
compiler, control helpers, undo history, validation, HTML/URL/CSS sanitisers, data-source clients
and the importer for pages from the old PHP builder.

No React, no Node-only APIs, no runtime dependencies. It runs in browsers and in Node 20+.

```ts
import {
  defineLoom, createEmptyDocument, createNode, insertNode, updateNodeProps,
  compileDocumentCss, createHistory, createHttpDataSource,
} from '@mimicak/pageloom-core';

const config = defineLoom({ widgets: [/* WidgetDefinition[] */] });
let document = createEmptyDocument('home', 'Home');
const heading = createNode(config, 'heading', { props: { text: 'Hello' } });
document = insertNode(document, heading, { area: { kind: 'root' }, index: 0 });
document = updateNodeProps(document, heading.id, { text: 'Hello, world' });
const css = compileDocumentCss(document, config);   // ".lm-n-<id>{...}"
```

All types (`LoomDocument`, `LoomNode`, `WidgetDefinition`, `LoomDataSource`, ...) are exported
from the package root; see `src/types.ts`.

## Configuration

| Export | Purpose |
|---|---|
| `defineLoom(input?)` | Builds the `LoomConfig` every package takes: class prefix (default `lm`), breakpoints, widget registry, categories, tokens. |
| `createRegistry(widgets?)` | A standalone widget registry. |
| `DEFAULT_BREAKPOINTS`, `DEFAULT_CATEGORIES` | `desktop` (base), `tablet` (max 1024px), `mobile` (max 640px). |

## Documents and nodes

| Export | Purpose |
|---|---|
| `createId()` | 10-character id: lowercase letters and digits, starts with a letter. |
| `createEmptyDocument(key, title?)` | A document with no content. |
| `normalizeDocument(input, key?)` | Repairs anything into a valid document and never throws: accepts a JSON string, fills missing fields, drops entries that are not nodes, replaces missing or duplicate ids, keeps unknown widget types. `key`, when given, wins over the stored key. |
| `createNode(config, type, overrides?)` | New node with fresh ids. Props are control defaults, then `defaultProps`, then `overrides.props`; `style`, `meta`, `children`, `slots` in the overrides replace the widget's defaults. An unregistered type still gives a node. |
| `instantiateTemplate(config, template)` | Same, from a `NodeTemplate`. |
| `cloneNode(node)` | Deep copy with fresh ids throughout. |
| `validateDocument(document, config?)` | Returns `ValidationIssue[]`. Errors: `invalid_document`, `invalid_node`, `duplicate_id`. Warnings (config needed for most): `newer_schema`, `unknown_widget`, `not_a_container`, `unknown_slot`, `child_not_allowed`, `parent_not_allowed`, `unknown_breakpoint`. |

## Reading the tree

`getArea`, `findNode` (returns a `NodeLocation` with area, parent, slot, index, ancestors),
`walkDocument` (depth-first: `root`, then each region; within a node the default slot, then named
slots; return `false` to stop) and `canPlace`.

`canPlace(config, document, type, placement)` checks container/slot support, `allowedChildren`,
`allowedParents` (a type that declares it cannot sit at the top level) and locks on the parent or
its ancestors. Unregistered types are not restricted. It does not know about
`<Region allowedChildren>`; the editor checks that from the bridge registration.

## Changing the tree

`insertNode`, `moveNode`, `removeNode`, `duplicateNode`, `updateNodeProps`, `updateNode`,
`updateOverride`, `setStyleValue`.

- Nothing is mutated. Every function returns a new document that shares every untouched node, list
  and region with the old one, so `React.memo` components for unchanged nodes do not re-render.
- When nothing changes (unknown id, no-op patch, a move to the same place) the **same document
  object** comes back, so `next === document` means "no change".
- `placement.index` is clamped to the list. For `moveNode` it is a position in the target list
  **as it is before the move** ("insert before the item currently at this index"); moving within
  one list is adjusted for the removed item.
- `moveNode` into the node itself or one of its descendants returns the document unchanged.
- `duplicateNode` on an unknown id returns `{ document, newId: '' }`.
- `updateNodeProps` and the `props` of `updateOverride` shallow-merge; a value of `undefined`
  removes the key. `updateNode` replaces whole `props`/`style`/`meta`. `updateOverride(…, null)`
  removes the override.
- `setStyleValue(style, target, property, value)`: `target` is `base`, `hover` or a breakpoint id;
  `undefined` or `''` removes the declaration and empty groups are cleaned up.

## Controls

`normalizeControls` (always sections; a flat map becomes one "Content" section), `collectDefaults`
(field defaults, including nested `group` fields), `evaluateCondition` and `isFieldVisible`.
A condition rule must satisfy every operator it names (`eq`, `neq`, `in`, `truthy`; deep equality);
a rule with no operator means "truthy"; an array means "all of them". `field` may be a dotted path.

## Class names and CSS

| Export | Output |
|---|---|
| `nodeClass(config, id)` | `lm-n-<id>` |
| `widgetClass(config, type)` | `lm-w-<type>` (`app/product-card` becomes `lm-w-app-product-card`) |
| `editableClass(config, id)` | `lm-e-<id>` |
| `declarationsToCss(declarations)` | `font-size:16px;color:red` |
| `compileStyle(config, selector, style)` | base rule, `:hover` rule, then `@media (max-width:<n>px)` blocks, widest first |
| `compileDocumentCss(document, config)` | everything a page needs except the widgets' base stylesheet |
| `sanitizeCss(css)` | author CSS made safe to embed |

- Numbers become `px`, except `0`, custom properties and unitless properties (`opacity`,
  `lineHeight`, `zIndex`, `fontWeight`, `flexGrow`, `order`, `aspectRatio`, ...).
- Declarations stored under the base breakpoint's id (`responsive.desktop`) are merged into the
  base rule.
- `meta.hiddenOn` produces `display:none !important` inside a media query that covers only that
  breakpoint's own range, e.g. tablet is `(min-width:641px) and (max-width:1024px)`.
- In `meta.customCss` the word `selector` is replaced with the node's class selector.
- Order: nodes in document order (style, hidden rules, custom CSS), then editable overrides, then
  `settings.customCss`.

**Security.** The output is meant for a `<style>` element. Declaration values are cut at the first
`;` or `}` outside strings and parentheses and dropped when they open a block, leave a string open
or contain `expression(` / `javascript:`. Author CSS (`customCss`) goes through `sanitizeCss`:
`</` is rewritten so it cannot close the style element, `<!--`/`-->` are removed, unclosed
comments, strings and blocks are closed so they cannot swallow other nodes' rules, and **every
`@import` is removed** (including escaped spellings such as `@\69mport`), because it could pull a
remote stylesheet into the page and is not valid in the middle of a stylesheet anyway. Load fonts
with a `<link>` in the host page instead. Other remote references (`url(...)` in backgrounds,
`@font-face`) are left alone: custom CSS is a feature for trusted editors.

## History

```ts
let history = createHistory(document, { limit: 100, mergeWindowMs: 1000 });
history = history.push(next);              // new undo step
history = history.push(typed, 'text:abc'); // same key within the window replaces the last step
history = history.undo();                  // history.present, history.canUndo, history.canRedo
```

Immutable: every call returns a new history. A push of the state that is already present is
ignored, a push clears the redo stack, the merge window slides with each merged push, and undo or
redo ends a merge run. `limit` is the number of undo steps kept.

## Sanitisers

`sanitizeHtml(html)` is for richtext values. It does not need a DOM. It never passes input
through: it tokenises the input and writes new markup made only of allow-listed tags and
attributes with re-escaped values, plus escaped text.

- Kept: text formatting, headings, lists, tables, `blockquote`, `pre`, `hr`, `br`, `figure`, `a`,
  `img`. Unknown tags are removed and their text kept.
- Removed with their content: `script`, `style`, `iframe`, `object`, `embed`, `svg`, `math`,
  `template`, `noscript`, `textarea`, `select`, `button`, `audio`, `video` and similar.
- Attributes: `class`, `title`, `lang`, `dir`, `role`, `aria-label`, `aria-hidden`, a filtered
  `style` (text and box properties, no `url()`, no `position`), plus per-tag ones (`href`,
  `target`, `rel`, `src`, `srcset`, `alt`, `width`, `height`, `colspan`, ...). Event handlers,
  `id`, `name` and `data-*` are always dropped (`id`/`name` allow DOM clobbering, `data-*` could
  imitate the editor's own attributes).
- `target="_blank"` links get `rel="noopener noreferrer"`.
- Comments, doctypes and processing instructions are removed. An unterminated tag, comment or
  dangerous element removes the rest of the input. Output is always well formed.

`sanitizeUrl(url, { allowDataImages? })` returns the URL or `''`. Allowed: relative URLs,
fragments, protocol-relative URLs, `http`, `https`, `mailto`, `tel`, `sms`; with
`allowDataImages`, `data:` URLs of raster images (never SVG). Everything else is rejected
(`javascript:`, `vbscript:`, `data:`, `blob:`, `file:`, unknown schemes). The scheme is checked
after stripping whitespace, control and invisible characters and decoding character references
repeatedly, so `java\tscript:`, `&#106;avascript:` and `javascript&colon;` are caught.

These are for values that end up in markup. They are not a substitute for server-side
authorisation, and the `html` widget's raw HTML is by design not sanitised.

## Data sources

Both implement `LoomDataSource` and throw `LoomError` (`code`, `status`, `message`).

`createHttpDataSource('/api/loom')` or `createHttpDataSource({ baseUrl, fetch?, headers?, credentials? })`
talks to `@mimicak/pageloom-server` exactly as the REST table in `docs/CONTRACTS.md` describes: page keys
travel as `?key=`, `getDocument` returns `null` on 404, error bodies `{ error: { code, message } }`
become `LoomError`s (without a body the code comes from the HTTP status), network failures are
`internal` with status 0, uploads are `multipart/form-data` with the field `file`. `headers` may be
async and is called for every request.

`createMemoryDataSource(initial?)` has the same semantics in memory, for tests, demos and static
documents: `initial` documents start published at version 1; each save adds one to the version; a
stale `baseVersion` throws `conflict` (409); `draft` falls back to the published document;
publish, save and restore add revisions (newest first); assets get an object URL, or a data URL
where `URL.createObjectURL` does not exist. Returned documents are copies.

## Importing pages from the old builder

```ts
const { document, warnings } = importLegacyBuilderData(jsonOrParsedData, 'home');
```

Accepts the stored element array, an exported template (`{ content: [...] }`), a single element, or
any of those as a JSON string. It never throws; problems come back as `warnings`.

- Sections, columns and containers become `container` widgets with flex (or grid) styles. A boxed
  section or container becomes two containers: the outer one keeps the full-width background and
  spacing, the inner one (`<id>i`) holds the content at the boxed width. Columns stack on mobile.
- Element ids are kept (prefixed with `n` when they start with a digit).
- Carried over where the mapping is clear, with `_tablet` / `_mobile` variants written to the
  `tablet` / `mobile` breakpoints: margin, padding, background colour, image and gradient, border,
  radius, shadow, z-index, alignment, colours, typography, sizes, CSS classes, element id,
  hide-on-device, custom CSS.
- The old builder's own class names are removed from class lists and from imported rich text.
  Custom CSS is kept as written; a warning says so when it targets old class names.
- Global colours/fonts and dynamic values cannot be resolved and are skipped with one warning each.
- Unknown widgets become an `html` widget showing "Unsupported widget: <type>" plus a warning.

Widget mapping and the props written (the built-in widgets in `@mimicak/pageloom-react` read these):

| Old widget | Type | Props | Styles on the node |
|---|---|---|---|
| section / column / container | `container` | `tag?` | flex or grid layout, width, min-height, box styles |
| heading | `heading` | `text`, `tag`, `link?` | `textAlign`, `color`, typography |
| text editor | `text` | `html` (sanitised) | `textAlign`, `color`, typography |
| image | `image` | `image: MediaValue`, `caption?`, `link?` | `alignSelf`, `width`, `maxWidth`, `borderRadius` |
| button | `button` | `text`, `link?`, `icon?`, `iconPosition?` | `alignSelf`, colours (and hover), typography, `borderRadius`, `padding`, border |
| spacer | `spacer` | | `height` |
| divider | `divider` | | `borderTopStyle/Width/Color`, `width`, `marginTop/Bottom`, `alignSelf` |
| video | `video` | `source` (`youtube`/`vimeo`/`file`), `url`, `autoplay`, `muted`, `loop`, `controls` | `aspectRatio` |
| icon | `icon` | `icon` (lucide name), `link?` | `color`, `fontSize`, `alignSelf` |
| icon box | `icon-box` | `icon`, `title`, `text` (sanitised HTML), `titleTag`, `link?`, `iconPosition` | `textAlign` |
| html | `html` | `html` (raw, not sanitised) | |
| tabs | `tabs` | `items: { title, content }[]` | |
| accordion, toggle | `accordion` | `items: { title, content }[]` | |
| image gallery | `gallery` | `images: MediaValue[]`, `columns`, `link` (`file`/`none`) | |

Known limits: colours of widget sub-parts (for example an icon box's title colour), motion effects,
shape dividers, entrance animations and per-widget hover transitions are not imported.

## Development

```
pnpm exec tsc -p packages/core
pnpm exec vitest run packages/core
pnpm --filter @mimicak/pageloom-core build
```
