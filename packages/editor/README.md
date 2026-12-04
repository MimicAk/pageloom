# @mimicak/pageloom-editor

The visual editor for Pageloom: a full-screen React component that edits a page of your app in
place. The page itself runs in an iframe, rendered by your own route with `@mimicak/pageloom-react`, so
what you edit is the real page with your real components and styles.

## What is in it

- **Empty page**: a start card with layout choices (1 to 4 columns, sidebar left or right) and the
  block library. Layouts use the `columns` widget when the config has one the editor understands
  (a `layout` option named by the ratios, such as `1-1-1`, or a column count); otherwise they are
  built from plain `container` nodes with flex styles, stacked on the narrowest breakpoint.
- **Left panel**, three tabs:
  - **Add**: every widget of `config.registry`, grouped by `config.categories`, live (a widget
    registered after the editor mounted appears at once). Collapsible categories with counts,
    fuzzy search over title, keywords and description with the match highlighted, favourites
    (star on hover) and recently used, grid or list density. Click adds after the selection,
    drag places it.
  - **Blocks**: `config.blocks` grouped by category, with a wireframe thumbnail drawn from each
    template (nothing is rendered live). Click or drag to insert. "Save selection" stores any
    node as a block of the user's own ("My blocks": rename, delete, export and import as JSON).
    "Browse all blocks" opens the same list as a large dialog with a category list.
  - **Layers**: the page as a tree with type icons. Search, expand and collapse all, rename on
    double-click, hide and lock toggles, drag to reorder with drop lines and auto-scroll. A
    selection made on the canvas opens the branches above it and scrolls its row into view.
- **Canvas**: hover and selection frames with a name tag (a different colour for host components
  bound with `propsMode: 'spread'` and for editable parts of the page's code); a toolbar on the
  selection (drag, move up and down, parent, duplicate, wrap in container, delete, more) that sits
  above the element, below it when the element is at the top of the page, and inside its top
  right corner when it fills the viewport; "+" buttons between siblings and at the end of
  containers that open quick insert at that place; a breadcrumb of the selection's ancestors
  under the canvas; drag handles on both edges for a custom width with a live pixel readout.
- **Right panel**: Content, Style and Advanced tabs with a filter field over the controls,
  sections that remember open or closed per widget type, "reset to default" on changed values,
  markers for the breakpoints (and hover) that also set a style value, and size fields with a
  unit picker (`px % rem em vw vh auto`), arrow-key stepping and scrubbing on the label.
- **Top bar**: save state (saved, saving, unsaved, error with retry), breakpoints, undo and redo,
  zoom (fit, 50 to 150%), panel toggles, theme switch, shortcuts, earlier versions, preview,
  save and publish. Toasts confirm saves and publishes and offer Undo after a delete or an
  inserted block.
- **Command palette** (`/` or `Ctrl/Cmd+K`): every command above plus "Insert X" for each widget
  and block.

Both side panels resize by their inner edge (double-click resets) and collapse. Below 1024px
they open over the canvas instead of beside it, one at a time, from the buttons in the top bar.

### Remembered in the browser

Everything is under `lme-` keys in `localStorage`; all access is wrapped in `try/catch`, so the
editor works the same (without remembering) where storage is unavailable.

| Key | Holds |
| --- | --- |
| `lme-palette` | Collapsed categories, favourites, recently used widgets, grid or list |
| `lme-panels` | Panel widths and whether each panel is open |
| `lme-sections` | Open or closed right-panel sections, per widget type |
| `lme-theme` | The theme picked with the switch in the top bar |
| `lme-user-blocks` | The user's own blocks |
| `lme-clipboard` | The copied element, so that paste works between pages |

## Mounting the editor in a host app

You need two routes on the same origin:

1. **The page route** renders the page with `@mimicak/pageloom-react` (see that package's README). When
   the address carries `?lm-edit=1` the runtime switches to edit mode and talks to the editor.
2. **The editor route** renders `<LoomEditor>`, usually behind your own login.

```tsx
// app/loom.ts: one config, shared by the page route and the editor route
import { defineLoom, createHttpDataSource } from '@mimicak/pageloom-core';

export const loom = defineLoom({ /* widgets, tokens, breakpoints, classPrefix … */ });
export const dataSource = createHttpDataSource('/api/loom');
```

```tsx
// app/routes/edit.tsx
import { LoomEditor } from '@mimicak/pageloom-editor';
import '@mimicak/pageloom-editor/styles.css';
import { loom, dataSource } from '../loom';

export function EditPage({ pageKey }: { pageKey: string }) {
  return (
    <LoomEditor
      config={loom}
      dataSource={dataSource}
      pageKey={pageKey}
      previewUrl={(key) => `/pages/${key}`}
      onExit={() => history.back()}
    />
  );
}
```

The editor fills the viewport (`position: fixed`). Render it on a route of its own, client-side
only (it uses `window`); with a server-rendering framework, load it without SSR.

### Props

| Prop | Type | Notes |
| --- | --- | --- |
| `config` | `LoomConfig` | The same object the page route uses. Widgets, categories, tokens, breakpoints and the class prefix are read from it. |
| `dataSource` | `LoomDataSource` | Loads and saves the document, revisions and assets. `createHttpDataSource` for `@mimicak/pageloom-server`, `createMemoryDataSource` for demos and tests. |
| `pageKey` | `string` | Which page to edit. |
| `previewUrl` | `string \| (pageKey) => string` | Address of the page route. Must be same-origin. The editor adds `?lm-edit=1`. |
| `onExit` | `() => void` | Optional. Shows a "leave" button; called after the user confirmed leaving with unsaved changes. |
| `title` | `string` | Optional. Top-bar title. Defaults to the document title, then the page key. |
| `controls` | `Record<string, ControlComponent>` | Optional. Control types for this editor only (see below). |
| `autosaveDelay` | `number` | Optional. Milliseconds of quiet before the draft is saved. `0` turns autosave off. Default `3000`. |
| `theme` | `'light' \| 'dark' \| 'auto'` | Optional. `auto` (default) follows the system. This is the starting value: once the user picks a theme with the switch in the top bar, that choice (kept in `lme-theme`) wins. |
| `onThemeChange` | `(theme) => void` | Optional. Called when the user picks a theme with the switch. |
| `className` | `string` | Optional. Added to the editor's root element. |

### What the page must provide

Nothing beyond rendering with `@mimicak/pageloom-react`. The editor finds things on the page by the
attributes the runtime writes (`data-<prefix>-id`, `-root`, `-region`, `-editable`, `-empty`,
`-inline`; the prefix is `config.classPrefix`, `lm` by default), and the runtime reads the live
document from the bridge the editor puts on `window`.

In edit mode the editor adds one `<style data-lme-canvas>` element to the page (placeholder and
drag styling) and sets `data-lme-preview` on its `<html>` element while preview is on. It changes
nothing else on the page.

### Saving

- **Save draft** (also `Ctrl/Cmd+S`, and autosave) writes the draft. **Publish** saves, then
  publishes.
- If the draft was changed somewhere else in the meantime (HTTP 409 / `LoomError` code
  `conflict`), the editor keeps the user's work and offers to load the newer version or to save
  over it.
- Any other failure shows the error with "Try again" (and a "Retry" next to the save state in
  the top bar); nothing is lost.
- A manual save or publish is confirmed with a toast. Autosave stays quiet.
- Leaving the tab with unsaved changes triggers the browser's own confirmation.

### Keyboard

| Keys | Action |
| --- | --- |
| `/` | Command palette |
| `Ctrl/Cmd+K` | Command palette, also while typing in a field |
| `?` | Keyboard shortcuts |
| `Ctrl/Cmd+\` | Hide both side panels, or show them |
| `Ctrl/Cmd+Z`, `Shift+Ctrl/Cmd+Z` (or `Ctrl+Y`) | Undo, redo |
| `Ctrl/Cmd+S` | Save draft |
| `Ctrl/Cmd+D` | Duplicate the selection |
| `Ctrl/Cmd+C`, `Ctrl/Cmd+V` | Copy, paste (also between pages) |
| `Delete` / `Backspace` | Delete the selection (a toast offers Undo) |
| `Alt+↑` / `Alt+↓` | Move the selection up or down among its siblings (also in Layers) |
| `Escape` | Select the parent, then clear the selection; leaves the preview; closes a dialog, menu or popover |
| Click a palette item or a block | Adds it after the selection (the keyboard alternative to dragging) |
| `↑` `↓` `Enter` `Esc` in the command palette and quick insert | Move, run or insert, close |
| `↑` `↓` `←` `→` `Home` `End` in Layers | Move between rows, collapse and expand |
| `F2` in Layers (or double-click) | Rename |
| `↑` / `↓` in a size or spacing field | Step by 1 (`Shift`: 10, `Alt`: 0.1; `rem` and `em` step by 0.1) |
| Drag the label of a size field | Scrub the value |
| `←` `→` `Home` `End` on a panel handle, `Enter` | Resize the panel, reset its width |
| `←` `→` on a canvas edge handle (`Shift`: larger steps) | Set a custom canvas width |

Shortcuts work while focus is in the page too, and never while typing in a field (except
`Ctrl/Cmd+K`, `Ctrl/Cmd+S` and `Ctrl/Cmd+\`).

### Theming

All editor CSS lives in `styles.css`, every rule under `.lme-root`, and is driven by custom
properties. Override them on `.lme-root` (or pass `className` and scope to that):

```css
.lme-root {
  --lme-accent: #7c3aed;
  --lme-accent-strong: #5b21b6;
  --lme-accent-soft: #ede9fe;
  --lme-radius: 4px;
}
```

Main tokens: `--lme-bg`, `--lme-surface`, `--lme-raised`, `--lme-sunken`, `--lme-border`,
`--lme-border-strong`, `--lme-text`, `--lme-muted`, `--lme-accent`, `--lme-accent-strong`,
`--lme-accent-soft`, `--lme-on-accent`, `--lme-danger`, `--lme-warning`, `--lme-radius`,
`--lme-font`, `--lme-mono`, `--lme-topbar-height`, and for the canvas `--lme-component` (host
components) and `--lme-editable` (editable parts of the page's code). The type scale is
`--lme-text-xs`, `--lme-text-s`, `--lme-text-l` around the 13px base.
Dark values apply under `.lme-root[data-theme='dark']`, and under `data-theme='auto'` when the
system prefers dark.

`--lme-left-width` and `--lme-right-width` are set by the editor from the widths the user
dragged (left 220 to 480px, default 280; right 260 to 560px, default 320), so overriding them
in CSS no longer has an effect.

Motion is switched off under `prefers-reduced-motion`, and focus rings and the canvas frames
have `forced-colors` fallbacks.

## Adding a custom control

A control is a React component that edits one prop. Give the field a `type` of your own in the
widget's `controls`, then tell the editor which component draws it.

```tsx
import type { ControlProps } from '@mimicak/pageloom-editor';

export function RatingControl({ id, field, value, onChange }: ControlProps<number>) {
  const max = field.max ?? 5;
  return (
    <div role="radiogroup" aria-labelledby={`${id}__label`}>
      {Array.from({ length: max }, (_, index) => index + 1).map((stars) => (
        <button
          key={stars}
          id={stars === 1 ? id : undefined}
          type="button"
          role="radio"
          aria-checked={value === stars}
          onClick={() => onChange(value === stars ? undefined : stars)}
        >
          {stars}
        </button>
      ))}
    </div>
  );
}
```

```ts
// in the widget definition
controls: {
  rating: { type: 'rating', label: 'Rating', max: 5, default: 4 },
}
```

Register it in one of two ways:

```tsx
// 1. For every editor in the app, once at start-up. Returns a function that removes it.
import { registerControl } from '@mimicak/pageloom-editor';
registerControl('rating', RatingControl);

// 2. For one editor only. Wins over registerControl and over built-ins.
<LoomEditor controls={{ rating: RatingControl }} … />
```

Registering a built-in type name (`text`, `color`, `media` …) replaces that built-in.

`ControlProps`:

| Prop | Meaning |
| --- | --- |
| `field` | The field definition from `controls` (label, options, min/max, placeholder, your own keys). |
| `name` | The prop name being edited. |
| `id` | Put it on the main input: the visible label points at it. The label element's id is `` `${id}__label` ``. |
| `value` | Current value, or `undefined` when nothing is stored and there is no default. |
| `onChange(value)` | Write a new value. `undefined` removes the stored value (back to the default). |
| `values` | The sibling values (the widget's props, or the repeater row), for controls that depend on others. |

Inside a control you can use `useEditor()` for the config, data source and store,
`useEditorState(selector)` to read a slice of editor state, and the exported building blocks
`ColorInput`, `SidesInput`, `AssetPicker` and `FieldList` (renders a set of fields, which is how
`group` and `repeater` nest controls). Use the `lme-input` class on inputs to match the editor.

## Other exports

For hosts that build their own shell or test against the editor: `createEditorStore`,
`attachAutosave`, `isDirty`, `createBridge`, `installBridge`, `canvasAttrs`, `buildCanvasUrl`,
`builtinControls`, `resolveControl`, `listControlTypes`.

Added with the block library and the new chrome:

| Export | What it is |
| --- | --- |
| `createShell`, `createActions`, `useShell` | The editor chrome state (left tab, open dialog or popover, toasts, zoom, custom width, panels) and the store operations that give feedback (`insertWidget`, `insertBlock`, `deleteNode`, `save`, `publish`, ...). `useEditor()` now also returns `shell` and `actions`. |
| `addUserBlock`, `renameUserBlock`, `deleteUserBlock`, `listUserBlocks`, `exportUserBlocks`, `importUserBlocks`, `USER_BLOCKS_KEY`, `USER_BLOCK_CATEGORY` | The user's own blocks in `localStorage`. The export format is `{ "format": "pageloom-blocks", "version": 1, "blocks": [...] }`; import also takes a bare array of blocks or a single block, and skips what is already saved. |
| `nodeToTemplate`, `layoutTemplate` | A node as a `NodeTemplate` (ids dropped); the template behind a layout choice of the empty page. |
| `UnitInput`, `parseLength`, `parseLengthInput`, `formatLength`, `stepLength`, `UNITS` | The size field with a unit picker and its parsing and stepping, for custom controls. |
| `placeToolbar` | Where a toolbar goes next to an element's box (above, below, inside), kept inside the viewport. |

The store gained `insertTemplate` / `canInsertTemplate` (a block as one undo step), `moveBy` /
`canMoveBy`, `wrapInContainer` / `canWrapInContainer`, `toggleLocked` and `defaultPlacement`.

## Development

```
pnpm exec tsc -p packages/editor
pnpm exec vitest run packages/editor
pnpm --filter @mimicak/pageloom-editor build
```

The build writes `dist/index.js`, `dist/index.cjs`, type declarations and `dist/styles.css`.
