# @pageloom/editor

The visual editor for Pageloom: a full-screen React component that edits a page of your app in
place. The page itself runs in an iframe, rendered by your own route with `@pageloom/react`, so
what you edit is the real page with your real components and styles.

## Mounting the editor in a host app

You need two routes on the same origin:

1. **The page route** renders the page with `@pageloom/react` (see that package's README). When
   the address carries `?lm-edit=1` the runtime switches to edit mode and talks to the editor.
2. **The editor route** renders `<LoomEditor>`, usually behind your own login.

```tsx
// app/loom.ts: one config, shared by the page route and the editor route
import { defineLoom, createHttpDataSource } from '@pageloom/core';

export const loom = defineLoom({ /* widgets, tokens, breakpoints, classPrefix … */ });
export const dataSource = createHttpDataSource('/api/loom');
```

```tsx
// app/routes/edit.tsx
import { LoomEditor } from '@pageloom/editor';
import '@pageloom/editor/styles.css';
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
| `dataSource` | `LoomDataSource` | Loads and saves the document, revisions and assets. `createHttpDataSource` for `@pageloom/server`, `createMemoryDataSource` for demos and tests. |
| `pageKey` | `string` | Which page to edit. |
| `previewUrl` | `string \| (pageKey) => string` | Address of the page route. Must be same-origin. The editor adds `?lm-edit=1`. |
| `onExit` | `() => void` | Optional. Shows a "leave" button; called after the user confirmed leaving with unsaved changes. |
| `title` | `string` | Optional. Top-bar title. Defaults to the document title, then the page key. |
| `controls` | `Record<string, ControlComponent>` | Optional. Control types for this editor only (see below). |
| `autosaveDelay` | `number` | Optional. Milliseconds of quiet before the draft is saved. `0` turns autosave off. Default `3000`. |
| `theme` | `'light' \| 'dark' \| 'auto'` | Optional. `auto` (default) follows the system. |
| `className` | `string` | Optional. Added to the editor's root element. |

### What the page must provide

Nothing beyond rendering with `@pageloom/react`. The editor finds things on the page by the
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
- Any other failure shows the error with "Try again"; nothing is lost.
- Leaving the tab with unsaved changes triggers the browser's own confirmation.

### Keyboard

| Keys | Action |
| --- | --- |
| `Ctrl/Cmd+Z`, `Shift+Ctrl/Cmd+Z` (or `Ctrl+Y`) | Undo, redo |
| `Ctrl/Cmd+S` | Save draft |
| `Ctrl/Cmd+D` | Duplicate the selection |
| `Ctrl/Cmd+C`, `Ctrl/Cmd+V` | Copy, paste (also between pages) |
| `Delete` / `Backspace` | Delete the selection |
| `Escape` | Select the parent, then clear the selection |
| Click a palette item | Adds it after the selection (the keyboard alternative to dragging) |
| `Alt+↑` / `Alt+↓` in Layers | Move the element up or down |
| `F2` in Layers | Rename |

Shortcuts work while focus is in the page too, and never while typing in a field.

### Theming

All editor CSS lives in `styles.css`, every rule under `.lme-root`, and is driven by custom
properties. Override them on `.lme-root` (or pass `className` and scope to that):

```css
.lme-root {
  --lme-accent: #7c3aed;
  --lme-accent-strong: #5b21b6;
  --lme-accent-soft: #ede9fe;
  --lme-radius: 4px;
  --lme-left-width: 300px;
  --lme-right-width: 340px;
}
```

Main tokens: `--lme-bg`, `--lme-surface`, `--lme-raised`, `--lme-sunken`, `--lme-border`,
`--lme-border-strong`, `--lme-text`, `--lme-muted`, `--lme-accent`, `--lme-accent-strong`,
`--lme-accent-soft`, `--lme-on-accent`, `--lme-danger`, `--lme-warning`, `--lme-radius`,
`--lme-font`, `--lme-mono`, `--lme-topbar-height`, `--lme-left-width`, `--lme-right-width`.
Dark values apply under `.lme-root[data-theme='dark']`, and under `data-theme='auto'` when the
system prefers dark.

## Adding a custom control

A control is a React component that edits one prop. Give the field a `type` of your own in the
widget's `controls`, then tell the editor which component draws it.

```tsx
import type { ControlProps } from '@pageloom/editor';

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
import { registerControl } from '@pageloom/editor';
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

## Development

```
pnpm exec tsc -p packages/editor
pnpm exec vitest run packages/editor
pnpm --filter @pageloom/editor build
```

The build writes `dist/index.js`, `dist/index.cjs`, type declarations and `dist/styles.css`.
