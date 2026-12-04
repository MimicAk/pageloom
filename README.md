# Pageloom

A standalone visual page builder for React front ends and Node back ends. Install it in any
project, mount the editor on a route, and both pages built in the editor and pages written by
developers become editable.

| Package | What it is |
|---|---|
| [`@mimicak/pageloom-core`](packages/core/README.md) | Page document model, tree operations, CSS compiler, sanitisers, data-source clients, importer for pages from the PHP InQ Builder |
| [`@mimicak/pageloom-react`](packages/react/README.md) | Page runtime: renderer, 23 built-in widgets, `<Region>` / `<Editable>` for hand-written pages, `bindComponent` for your own components |
| [`@mimicak/pageloom-editor`](packages/editor/README.md) | The visual editor (`<LoomEditor>`) |
| [`@mimicak/pageloom-server`](packages/server/README.md) | Node REST handler (Express, Next.js, plain Node), file / SQL storage, uploads, auth hook |

Every class name and data attribute on your pages starts with a prefix you choose
(`defineLoom({ classPrefix })`, default `lm`). The editor's own UI uses `lme-`.

## Try it

```powershell
pnpm install
pnpm build
pnpm demo        # http://localhost:5179
```

The demo (`examples/demo`) shows the three ways to use it:

- **`home`**: a page built entirely in the editor (`<LoomPage pageKey="home" />`).
- **`about`**: a hand-written React page. `<EditableText>`, `<EditableImage>` and `<Editable>`
  make its existing parts editable; `<Region>` marks places where builder content can be added.
- **Pricing card**: an ordinary app component offered in the editor through `bindComponent`
  (`examples/demo/src/loom.config.tsx`).

The demo's `authorize` lets everyone edit. In a real app, check the user's session there.

## Development

```powershell
pnpm typecheck   # all packages and the demo
pnpm test        # vitest, all packages
```

How the packages fit together (DOM contract, editor bridge, REST API) is in
[`docs/CONTRACTS.md`](docs/CONTRACTS.md).
