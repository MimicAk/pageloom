import { normalizeDocument, validateDocument } from '@mimicak/pageloom-core';
import type { AssetRecord, Stage, LoomDocument, LoomErrorCode } from '@mimicak/pageloom-core';
import { DEFAULT_ASSET_TYPES, readImageSize, sanitizeAssetName, sniffAssetType } from './assets/sniff';
import type { AssetStore } from './assets/stores';
import { ERROR_STATUS, isLoomError, loomError } from './errors';
import { assertValidKey } from './keys';
import type { StorageAdapter } from './storage/types';

/** What `authorize` is asked about. `document:read:published` is only asked when `publicRead` is false. */
export type LoomAction =
  | 'documents:list'
  | 'document:read:published'
  | 'document:read:draft'
  | 'document:write'
  | 'document:publish'
  | 'document:delete'
  | 'assets:list'
  | 'assets:write';

/**
 * `true` allows the request. `'unauthenticated'` answers 401 (the caller is
 * not signed in). Everything else, including `undefined` and a thrown error,
 * denies it.
 */
export type AuthorizeResult = boolean | 'unauthenticated';

export interface AuthorizeContext {
  /** The page key the request is about, already checked for shape. Absent for list and asset actions. */
  key?: string;
}

export interface LoomHandlerOptions {
  storage: StorageAdapter;
  /** Without it the asset routes answer 501. */
  assets?: AssetStore;
  /**
   * Decides every request that is not public. When it is missing, everything
   * except reading published pages and asset files is refused.
   */
  authorize?: (
    request: Request,
    action: LoomAction,
    context: AuthorizeContext,
  ) => AuthorizeResult | Promise<AuthorizeResult>;
  /** Path the routes live under when the handler sees full URLs, e.g. `/api/loom`. Leave out behind `toExpress` mounted with `app.use(path, …)`. */
  basePath?: string;
  /** Largest PUT body. Default 2 MiB. */
  maxDocumentBytes?: number;
  /** Largest uploaded file. Default 10 MiB. */
  maxAssetBytes?: number;
  /** MIME types accepted for upload, matched against the type detected from the file's bytes. */
  allowedAssetTypes?: readonly string[];
  /** SVG is refused unless this is set, even when it is listed in `allowedAssetTypes`. */
  allowSvg?: boolean;
  /** Set to `false` to send reads of published pages through `authorize` too. Default `true`. */
  publicRead?: boolean;
  /**
   * When set, a request that changes something and carries an `Origin` header
   * is refused unless the origin is in this list (e.g. `https://example.com`).
   * A defence against cross-site requests for hosts that authenticate with cookies.
   */
  trustedOrigins?: readonly string[];
  /** Name recorded on revisions. */
  getAuthor?: (request: Request) => string | undefined | null | Promise<string | undefined | null>;
  /** Called after a page is published, e.g. to revalidate a cache. A failure here does not fail the request. */
  onPublish?: (key: string, document: LoomDocument) => void | Promise<void>;
  /** Receives every unexpected error. Responses never include the details. */
  onError?: (error: unknown, request: Request) => void;
}

export type LoomHandler = (request: Request) => Promise<Response>;

const DEFAULT_MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_ASSET_BYTES = 10 * 1024 * 1024;
/** Room for the multipart boundaries and part headers around the file. */
const MULTIPART_OVERHEAD = 64 * 1024;
const MAX_DOCUMENT_DEPTH = 200;
const ASSET_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const REVISION_ID_MAX = 128;

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

/** Files are served so that nothing in them can run in the site's origin, even when opened directly. */
const FILE_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
const ATTACHMENT_TYPES = new Set(['image/svg+xml', 'application/pdf']);

function json(body: unknown, status = 200, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });
}

function errorBody(code: LoomErrorCode, message: string, status: number, extra?: Record<string, string>): Response {
  return json({ error: { code, message } }, status, extra);
}

const noContent = () =>
  new Response(null, { status: 204, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

function positive(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function normalizeBasePath(basePath: string | undefined): string {
  if (!basePath) return '';
  const trimmed = `/${basePath}`.replace(/\/+/g, '/').replace(/\/$/, '');
  return trimmed === '/' ? '' : trimmed;
}

/** Reads a body into memory, giving up as soon as it is larger than `limit`. */
async function readBody(request: Request, limit: number, what: string): Promise<Uint8Array> {
  const tooLarge = () => loomError('too_large', `The ${what} is larger than the limit of ${limit} bytes.`);
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw tooLarge();
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Deeply nested input is refused before anything recursive touches it. */
function exceedsDepth(value: unknown, max: number): boolean {
  let level: unknown[] = [value];
  for (let depth = 0; level.length > 0; depth++) {
    if (depth > max) return true;
    const next: unknown[] = [];
    for (const item of level) {
      if (typeof item !== 'object' || item === null) continue;
      for (const child of Array.isArray(item) ? item : Object.values(item)) {
        if (typeof child === 'object' && child !== null) next.push(child);
      }
    }
    level = next;
  }
  return false;
}

const isNotImplemented = (error: unknown) => error instanceof Error && /not implemented/i.test(error.message);

/**
 * Shape checks that hold whatever core does, then core's own normalising and
 * validation. Core's functions throw "not implemented" until that package is
 * finished; in that case the checks here are all there is.
 */
function prepareDocument(input: unknown, key: string): LoomDocument {
  const invalid = (message: string) => loomError('invalid', message);
  if (!isPlainObject(input)) throw invalid('`document` must be an object.');
  if (exceedsDepth(input, MAX_DOCUMENT_DEPTH)) throw invalid('The document is nested too deeply.');
  if (input.root !== undefined && !Array.isArray(input.root)) throw invalid('`document.root` must be an array.');
  for (const field of ['regions', 'overrides', 'settings'] as const) {
    if (input[field] !== undefined && !isPlainObject(input[field])) {
      throw invalid(`\`document.${field}\` must be an object.`);
    }
  }
  if (input.schemaVersion !== undefined && typeof input.schemaVersion !== 'number') {
    throw invalid('`document.schemaVersion` must be a number.');
  }
  if (input.title !== undefined && typeof input.title !== 'string') throw invalid('`document.title` must be a string.');
  for (const [region, nodes] of Object.entries((input.regions as Record<string, unknown> | undefined) ?? {})) {
    if (!Array.isArray(nodes)) throw invalid(`Region "${region.slice(0, 60)}" must be an array of nodes.`);
  }

  let document: LoomDocument;
  try {
    document = normalizeDocument(input, key);
  } catch (error) {
    if (!isNotImplemented(error)) throw invalid('The document is not valid.');
    document = {
      ...(input as Partial<LoomDocument>),
      schemaVersion: typeof input.schemaVersion === 'number' ? input.schemaVersion : 1,
      key,
      root: (input.root as LoomDocument['root'] | undefined) ?? [],
      regions: (input.regions as LoomDocument['regions'] | undefined) ?? {},
      overrides: (input.overrides as LoomDocument['overrides'] | undefined) ?? {},
      settings: (input.settings as LoomDocument['settings'] | undefined) ?? {},
    };
  }
  if (!isPlainObject(document)) throw invalid('The document is not valid.');
  // The key in the URL is the one that was authorised; the body does not get a say.
  document = { ...document, key };

  let problems: string[] = [];
  try {
    problems = validateDocument(document)
      .filter((issue) => issue.level === 'error')
      .map((issue) => String(issue.message));
  } catch (error) {
    if (!isNotImplemented(error)) throw invalid('The document is not valid.');
  }
  if (problems.length > 0) {
    const shown = problems.slice(0, 5).join(' ');
    throw invalid(`The document is not valid: ${shown}`.slice(0, 1000));
  }
  return document;
}

function cleanAuthor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  let cleaned = '';
  for (const char of value.slice(0, 400)) {
    const code = char.charCodeAt(0);
    cleaned += code < 0x20 || code === 0x7f ? ' ' : char;
  }
  cleaned = cleaned.trim().slice(0, 200);
  return cleaned || undefined;
}

/**
 * The REST API of docs/CONTRACTS.md as one Fetch-style function. It runs as
 * is in Next.js route handlers, Hono, Bun and Deno; `toExpress` and
 * `toNodeListener` adapt it to Express and `node:http`.
 */
export function createLoomHandler(options: LoomHandlerOptions): LoomHandler {
  if (!options || !options.storage) throw new TypeError('createLoomHandler: `storage` is required.');
  const { storage, assets } = options;
  const basePath = normalizeBasePath(options.basePath);
  const maxDocumentBytes = positive(options.maxDocumentBytes, DEFAULT_MAX_DOCUMENT_BYTES);
  const maxAssetBytes = positive(options.maxAssetBytes, DEFAULT_MAX_ASSET_BYTES);
  const allowedTypes = new Set((options.allowedAssetTypes ?? DEFAULT_ASSET_TYPES).map((type) => type.toLowerCase()));
  if (options.allowSvg) allowedTypes.add('image/svg+xml');
  else allowedTypes.delete('image/svg+xml');
  const publicRead = options.publicRead !== false;
  const trustedOrigins = options.trustedOrigins ? new Set(options.trustedOrigins.map((o) => o.toLowerCase())) : null;

  const report = (error: unknown, request: Request) => {
    try {
      options.onError?.(error, request);
    } catch {
      // A failing logger must not change the response.
    }
  };

  const authorize = async (request: Request, action: LoomAction, context: AuthorizeContext = {}) => {
    if (action === 'document:read:published' && publicRead) return;
    // No `authorize` means nobody is allowed, not everybody.
    const result = options.authorize ? await options.authorize(request, action, context) : false;
    if (result === true) return;
    if (result === 'unauthenticated') throw loomError('unauthorized', 'Sign in to do this.');
    throw loomError('forbidden', 'You are not allowed to do this.');
  };

  const pageKey = (url: URL): string => {
    const key = url.searchParams.get('key');
    assertValidKey(key);
    return key;
  };

  const author = async (request: Request) =>
    options.getAuthor ? cleanAuthor(await options.getAuthor(request)) : undefined;

  const assetStore = (): AssetStore => {
    if (!assets) throw loomError('unsupported', 'Asset storage is not configured.', 501);
    return assets;
  };

  const methodNotAllowed = (allow: string) =>
    errorBody('unsupported', 'This method is not supported here.', 405, { allow });

  async function upload(request: Request): Promise<AssetRecord> {
    const store = assetStore();
    const contentType = request.headers.get('content-type') ?? '';
    if (!/^multipart\/form-data\s*;/i.test(contentType)) {
      throw loomError('unsupported', 'Uploads must be sent as multipart/form-data.');
    }
    const body = await readBody(request, maxAssetBytes + MULTIPART_OVERHEAD, 'upload');
    let form: FormData;
    try {
      form = await new Response(body as BodyInit, { headers: { 'content-type': contentType } }).formData();
    } catch {
      throw loomError('invalid', 'The upload could not be read.');
    }
    const file = form.get('file');
    if (file === null || typeof file === 'string') throw loomError('invalid', 'The upload has no `file` field.');
    const data = new Uint8Array(await file.arrayBuffer());
    if (data.byteLength === 0) throw loomError('invalid', 'The uploaded file is empty.');
    if (data.byteLength > maxAssetBytes) {
      throw loomError('too_large', `The file is larger than the limit of ${maxAssetBytes} bytes.`);
    }
    // The type comes from the bytes. What the uploader says the file is plays no part.
    const type = sniffAssetType(data);
    if (!type || !allowedTypes.has(type.mime)) {
      throw loomError('unsupported', 'This type of file is not accepted.');
    }
    const givenName = form.get('name');
    const name = sanitizeAssetName(typeof givenName === 'string' && givenName ? givenName : file.name, type.ext);
    const size = readImageSize(data, type.mime);
    return store.put({ data, name, mime: type.mime, ...(size ?? {}) });
  }

  async function serveFile(rest: string): Promise<Response> {
    const store = assetStore();
    const notFound = () => loomError('not_found', 'The file does not exist.');
    const parts = rest.split('/');
    if (parts.length !== 2) throw notFound();
    let id: string;
    let name: string;
    try {
      id = decodeURIComponent(parts[0]!);
      name = decodeURIComponent(parts[1]!);
    } catch {
      throw notFound();
    }
    if (!ASSET_ID_PATTERN.test(id)) throw notFound();
    const file = await store.read(id);
    if (!file || file.record.name !== name) {
      if (file && typeof file.body !== 'string' && 'cancel' in file.body) await file.body.cancel().catch(() => undefined);
      throw notFound();
    }
    const { record } = file;
    const disposition = ATTACHMENT_TYPES.has(record.mime) ? 'attachment' : 'inline';
    const safeName = record.name.replace(/[^A-Za-z0-9._-]/g, '_');
    return new Response(file.body as BodyInit, {
      status: 200,
      headers: {
        'content-type': record.mime,
        'content-length': String(record.size),
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
        'content-security-policy': FILE_CSP,
        'content-disposition': `${disposition}; filename="${safeName}"`,
        'cross-origin-resource-policy': 'cross-origin',
      },
    });
  }

  async function route(request: Request, method: string): Promise<Response> {
    const url = new URL(request.url);
    let path = url.pathname;
    if (basePath) {
      if (path !== basePath && !path.startsWith(`${basePath}/`)) throw loomError('not_found', 'Not found.');
      path = path.slice(basePath.length);
    }
    path = path.replace(/\/+$/, '') || '/';

    const changes = method !== 'GET';
    if (changes && trustedOrigins) {
      const origin = request.headers.get('origin');
      if (origin !== null && !trustedOrigins.has(origin.toLowerCase())) {
        throw loomError('forbidden', 'Requests from this origin are not allowed.');
      }
    }

    if (path.startsWith('/assets/file/')) {
      if (method !== 'GET') return methodNotAllowed('GET, HEAD');
      return serveFile(path.slice('/assets/file/'.length));
    }

    switch (path) {
      case '/documents': {
        if (method !== 'GET') return methodNotAllowed('GET');
        await authorize(request, 'documents:list');
        return json({ items: await storage.listDocuments() });
      }

      case '/document': {
        if (method === 'GET') {
          const key = pageKey(url);
          const stageParam = url.searchParams.get('stage') ?? 'published';
          if (stageParam !== 'published' && stageParam !== 'draft') {
            throw loomError('invalid', '`stage` must be "published" or "draft".');
          }
          const stage: Stage = stageParam;
          await authorize(request, stage === 'draft' ? 'document:read:draft' : 'document:read:published', { key });
          const stored = await storage.getDocument(key, stage);
          if (!stored) throw loomError('not_found', 'The page does not exist.');
          return json(stored);
        }
        if (method === 'PUT') {
          const key = pageKey(url);
          await authorize(request, 'document:write', { key });
          if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) {
            throw loomError('unsupported', 'The body must be sent as application/json.');
          }
          const bytes = await readBody(request, maxDocumentBytes, 'document');
          let body: unknown;
          try {
            body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
          } catch {
            throw loomError('invalid', 'The body is not valid JSON.');
          }
          if (!isPlainObject(body)) throw loomError('invalid', 'The body must be an object with a `document`.');
          const { baseVersion } = body;
          if (baseVersion !== undefined && baseVersion !== null) {
            if (typeof baseVersion !== 'number' || !Number.isInteger(baseVersion) || baseVersion < 0) {
              throw loomError('invalid', '`baseVersion` must be a whole number.');
            }
          }
          const document = prepareDocument(body.document, key);
          const savedBy = await author(request);
          const stored = await storage.saveDraft(key, document, {
            ...(typeof baseVersion === 'number' ? { baseVersion } : {}),
            ...(savedBy ? { author: savedBy } : {}),
          });
          return json(stored);
        }
        if (method === 'DELETE') {
          const key = pageKey(url);
          await authorize(request, 'document:delete', { key });
          await storage.deleteDocument(key);
          return noContent();
        }
        return methodNotAllowed('GET, PUT, DELETE');
      }

      case '/document/publish': {
        if (method !== 'POST') return methodNotAllowed('POST');
        const key = pageKey(url);
        await authorize(request, 'document:publish', { key });
        const publishedBy = await author(request);
        const stored = await storage.publish(key, publishedBy ? { author: publishedBy } : {});
        if (options.onPublish) {
          try {
            await options.onPublish(key, stored.document);
          } catch (error) {
            report(error, request);
          }
        }
        return json(stored);
      }

      case '/revisions': {
        if (method !== 'GET') return methodNotAllowed('GET');
        const key = pageKey(url);
        await authorize(request, 'document:read:draft', { key });
        return json({ items: await storage.listRevisions(key) });
      }

      case '/revisions/restore': {
        if (method !== 'POST') return methodNotAllowed('POST');
        const key = pageKey(url);
        const id = url.searchParams.get('id');
        if (!id || id.length > REVISION_ID_MAX || !/^[A-Za-z0-9_-]+$/.test(id)) {
          throw loomError('invalid', 'The revision id is missing or not valid.');
        }
        await authorize(request, 'document:write', { key });
        const restoredBy = await author(request);
        return json(await storage.restoreRevision(key, id, restoredBy ? { author: restoredBy } : {}));
      }

      case '/assets': {
        if (method === 'GET') {
          await authorize(request, 'assets:list');
          return json({ items: await assetStore().list() });
        }
        if (method === 'POST') {
          await authorize(request, 'assets:write');
          return json(await upload(request), 201);
        }
        if (method === 'DELETE') {
          const id = url.searchParams.get('id');
          if (!id || !ASSET_ID_PATTERN.test(id)) throw loomError('invalid', 'The asset id is missing or not valid.');
          await authorize(request, 'assets:write');
          await assetStore().delete(id);
          return noContent();
        }
        return methodNotAllowed('GET, POST, DELETE');
      }

      default:
        throw loomError('not_found', 'Not found.');
    }
  }

  return async function loomHandler(request: Request): Promise<Response> {
    const method = request.method.toUpperCase();
    try {
      if (method === 'HEAD') {
        const response = await route(request, 'GET');
        await response.body?.cancel().catch(() => undefined);
        return new Response(null, { status: response.status, headers: response.headers });
      }
      return await route(request, method);
    } catch (error) {
      if (isLoomError(error) && error.code !== 'internal' && error.status >= 400 && error.status < 600) {
        return errorBody(error.code, error.message, error.status);
      }
      // Anything unexpected is logged for the host and hidden from the caller.
      report(error, request);
      return errorBody('internal', 'Something went wrong.', ERROR_STATUS.internal);
    }
  };
}
