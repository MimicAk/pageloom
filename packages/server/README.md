# @mimicak/pageloom-server

The Node side of Pageloom: it stores the pages built in the editor and the files uploaded to
them, and serves them to the page runtime. It is one function on the Fetch API,
`(request: Request) => Promise<Response>`, plus adapters for Express and `node:http`, three page
storages (memory, files, SQL) and two asset stores (memory, files). Node 20 or newer. No runtime
dependencies besides `@mimicak/pageloom-core`.

```ts
import { createLoomHandler, createFileStorage, createFileAssetStore } from '@mimicak/pageloom-server';

const loom = createLoomHandler({
  storage: createFileStorage({ dir: './data/pages' }),
  assets: createFileAssetStore({ dir: './data/uploads', publicUrl: '/api/loom/assets/file' }),
  authorize: async (request, action) => {
    const user = await getUser(request);          // your own session lookup
    if (!user) return 'unauthenticated';          // 401
    return user.canEditPages;                     // true, or false for 403
  },
});
```

On the browser side, point `createHttpDataSource('/api/loom')` from `@mimicak/pageloom-core` at the same
path. The routes are listed in [docs/CONTRACTS.md](../../docs/CONTRACTS.md#rest-api-pageloomserver---createhttpdatasource).

## Setup

### Express

```ts
import express from 'express';
import { toExpress } from '@mimicak/pageloom-server';

const app = express();
app.use('/api/loom', toExpress(loom));
```

Mount it with a path and leave the handler's `basePath` unset: Express removes the mount path
before the handler sees the URL. It works with or without `express.json()` in front of it. If a
JSON parser runs first, that parser's own size limit (100 kB by default) applies before the
handler's, so either mount Loom before it or raise it: `express.json({ limit: '2mb' })`. Do not
put a multipart parser (multer and the like) in front: uploads have to arrive unread.

### Next.js (App Router)

`app/api/loom/[...path]/route.ts`:

```ts
import { createLoomHandler, createSqlStorage } from '@mimicak/pageloom-server';
import { revalidatePath } from 'next/cache';

export const runtime = 'nodejs';

const loom = createLoomHandler({
  basePath: '/api/loom',
  storage,                       // see "Page storage"
  authorize,
  onPublish: (key) => revalidatePath(`/${key}`),
});

export { loom as GET, loom as PUT, loom as POST, loom as DELETE, loom as HEAD };
```

### Hono

```ts
const loom = createLoomHandler({ basePath: '/api/loom', storage, authorize });
app.all('/api/loom/*', (c) => loom(c.req.raw));
```

### Plain Node

```ts
import { createServer } from 'node:http';
import { toNodeListener } from '@mimicak/pageloom-server';

const loom = createLoomHandler({ basePath: '/api/loom', storage, authorize });
const listener = toNodeListener(loom);

createServer((req, res) => {
  if (req.url?.startsWith('/api/loom')) return listener(req, res);
  res.statusCode = 404;
  res.end();
}).listen(3000);
```

## Handler options

| Option | Default | |
|---|---|---|
| `storage` | required | A `StorageAdapter`. |
| `assets` | none | An `AssetStore`. Without one the asset routes answer 501. |
| `authorize(request, action, { key })` | deny | See "Security model". |
| `basePath` | `''` | Path the routes live under when the handler sees full URLs. |
| `maxDocumentBytes` | 2 MiB | Largest `PUT /document` body. |
| `maxAssetBytes` | 10 MiB | Largest uploaded file. |
| `allowedAssetTypes` | png, jpeg, gif, webp, avif, mp4, webm | MIME types accepted for upload. Add `application/pdf` to accept PDF. |
| `allowSvg` | `false` | Accept SVG uploads. |
| `publicRead` | `true` | `false` sends reads of published pages through `authorize` too. |
| `trustedOrigins` | none | When set, requests that change something and carry an `Origin` not in the list get 403. |
| `getAuthor(request)` | none | Name recorded on the revisions a request creates. |
| `onPublish(key, document)` | none | Runs after a publish, for cache revalidation. A failure is reported to `onError` and does not fail the request. |
| `onError(error, request)` | none | Receives unexpected errors for your logs. |

## Page storage

All three follow the same rules, checked by one shared test suite
(`test/storage-conformance.ts`): the draft `version` goes up by one on every save; a save whose
`baseVersion` is not the current version fails with 409 `conflict` and writes nothing; publishing
copies the draft and records a `publish` revision; every save records a `draft` revision;
restoring a revision writes it as a new draft; reading the draft falls back to the published copy.
Each takes `maxDraftRevisions` (default 20) and `maxPublishRevisions` (default 50).

**`createMemoryStorage()`**: in the process, gone on restart. For tests and demos.

**`createFileStorage({ dir })`**: one folder per page with `draft.json`, `published.json` and
`revisions/`. Writes go to a temporary file and are renamed into place. Page keys are encoded
into the folder name (only `a-z 0-9 - _` are kept as they are, long keys become a hash), so `/`,
upper case, reserved Windows names and odd characters are safe and a key cannot point outside
`dir`. Writes to one page are queued within the process; two processes sharing the folder are not
coordinated, so use SQL when you run more than one instance.

**`createSqlStorage({ query, dialect })`**: `dialect` is `'postgres'`, `'mysql'` or `'sqlite'`.
You pass the function that runs a statement, so there is no driver dependency:

```ts
// pg
const storage = createSqlStorage({ dialect: 'postgres', query: (sql, params) => pool.query(sql, params) });

// mysql2/promise
const storage = createSqlStorage({ dialect: 'mysql', query: async (sql, params) => (await pool.query(sql, params))[0] });

// better-sqlite3 (node:sqlite is the same with DatabaseSync)
const storage = createSqlStorage({
  dialect: 'sqlite',
  query: (sql, params) => {
    const statement = db.prepare(sql);
    return statement.reader ? statement.all(...params) : (statement.run(...params), []);
  },
});

await storage.ensureSchema();   // CREATE TABLE IF NOT EXISTS, safe on every start
```

`query` must resolve to the rows of a SELECT as an array of objects keyed by column name (an
object with such an array in `rows` is accepted too). `getSqlSchema(dialect, { tablePrefix })`
returns the same CREATE statements as an array if you would rather put them in a migration.
Tables are `loom_documents` and `loom_revisions`; change the prefix with `tablePrefix`. Values
are always bound parameters. Concurrent writers, including separate processes, are resolved with
a compare-and-swap on a per-row token, so no transaction support is needed from `query`.

For anything else, implement the `StorageAdapter` interface (seven methods, documented on the
type) and run `runStorageConformance` from `test/storage-conformance.ts` against it.

## Assets

**`createFileAssetStore({ dir, publicUrl })`** keeps each upload in `<dir>/<id>/` as `data` plus
`meta.json`. `publicUrl` is the prefix records get their `url` from, normally the handler's own
file route (`<mount path>/assets/file`). Keep `dir` out of any folder your web server serves
directly, so files are only reachable through the handler and its headers.
**`createMemoryAssetStore({ publicUrl? })`** is for tests and demos.

Files are served by `GET /assets/file/<id>/<name>` with the stored content type,
`X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=31536000, immutable` (an id
never changes its content) and a `Content-Security-Policy` that stops anything in the file from
running. Range requests are not supported; put large video behind a CDN or object storage by
implementing `AssetStore` (four methods).

## Security model

**Nothing is open unless you open it.** Without `authorize` returning `true`, the only things
anyone can do are read *published* pages and fetch uploaded files by their URL. A missing
`authorize` means every other request gets 403; it never means open access. `authorize` returns
`true` to allow, `'unauthenticated'` for 401, anything else for 403, and a thrown error is a
refusal (500, reported to `onError`). It runs before the request body is read. Actions:
`documents:list`, `document:read:draft`, `document:write`, `document:publish`, `document:delete`,
`assets:list`, `assets:write`, and `document:read:published` only when `publicRead` is `false`.
The third argument carries the page key, so you can authorise per page.

**Cross-site requests.** If `authorize` relies on cookies, protect the routes that change things:
use `SameSite=Lax` or `Strict` cookies, and set `trustedOrigins` so a request with a foreign
`Origin` is refused. `PUT /document` only accepts `application/json`, which a plain HTML form
cannot send.

**Documents.** Bodies are read with a hard size limit (a declared `Content-Length` over the limit
is refused outright; a stream is cut off as soon as it passes it). The JSON is checked for shape
and nesting depth, then run through core's `normalizeDocument` and `validateDocument`; validation
errors are 400. The key in the URL is the key that is stored, whatever the body says. Page keys
must be 1 to 200 characters with no control characters, no backslash, no `..` segment and no
surrounding white space. The server stores rich text as it receives it: sanitising HTML for
display is the renderer's job (`sanitizeHtml` in core), because the server cannot know which
props a host's widgets treat as HTML.

**Uploads.**
- The type is detected from the file's bytes. The `Content-Type` and extension the uploader sends
  are ignored, so a script renamed to `photo.png` is refused and a PNG named `index.html` is
  stored and served as `image/png`.
- Only types on the allow-list are accepted. SVG needs `allowSvg: true` and PDF needs to be added
  to `allowedAssetTypes`; both are then served with `Content-Disposition: attachment`, so they
  still work in `<img>` and as download links but never open as a document in your origin. SVG
  is not rewritten, so only allow it for uploaders you trust.
- Stored names are generated ids. The original name is reduced to letters, digits, `-` and `_`
  with the detected type's extension, and is only used in the URL and the listing.
- The file route accepts exactly `<id>/<name>` where `<id>` is an id the store issued and `<name>`
  matches the stored name; nothing from the URL is joined into a path.

**Errors.** Every error is `{ "error": { "code", "message" } }`. Unexpected failures answer 500
with a fixed message; the real error goes to `onError` and nowhere else.

What this package does not do: rate limiting, authentication itself, virus scanning, and image
re-encoding (EXIF data in uploads is kept). Add those in front of or around it as your host needs.

## Development

```
pnpm exec tsc -p packages/server
pnpm exec vitest run packages/server
pnpm --filter @mimicak/pageloom-server build
```

The SQL tests run on `node:sqlite` (Node 22.5+; they are skipped on older versions). The postgres
and mysql dialects are exercised through SQLite with their own placeholders and statements; they
have not been run against live PostgreSQL or MySQL servers yet.
