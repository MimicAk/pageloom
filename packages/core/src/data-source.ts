import { createId, normalizeDocument } from './document';
import { LoomError } from './errors';
import type {
  AssetRecord,
  DocumentSummary,
  RevisionSummary,
  Stage,
  StoredDocument,
  LoomDataSource,
  LoomDocument,
  LoomErrorCode,
} from './types';
import { clone, isRecord } from './utils';

// --- HTTP ----------------------------------------------------------------------

export interface HttpDataSourceOptions {
  /** Base URL of the @mimicak/pageloom-server routes, e.g. `/api/loom`. */
  baseUrl: string;
  fetch?: typeof fetch;
  /** Extra headers, e.g. an auth token. May be async. */
  headers?: () => Record<string, string> | Promise<Record<string, string>>;
  credentials?: RequestCredentials;
}

const ERROR_CODES: readonly LoomErrorCode[] = [
  'not_found',
  'unauthorized',
  'forbidden',
  'conflict',
  'invalid',
  'too_large',
  'unsupported',
  'internal',
];

function codeForStatus(status: number): LoomErrorCode {
  switch (status) {
    case 400:
    case 422:
      return 'invalid';
    case 401:
      return 'unauthorized';
    case 403:
      return 'forbidden';
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    case 413:
      return 'too_large';
    case 405:
    case 415:
    case 501:
      return 'unsupported';
    default:
      return 'internal';
  }
}

async function toError(response: Response): Promise<LoomError> {
  let code = codeForStatus(response.status);
  let message = `Request failed with status ${response.status}.`;
  try {
    const body: unknown = await response.json();
    const error = isRecord(body) ? body.error : undefined;
    if (isRecord(error)) {
      if (ERROR_CODES.includes(error.code as LoomErrorCode)) code = error.code as LoomErrorCode;
      if (typeof error.message === 'string' && error.message !== '') message = error.message;
    }
  } catch {
    // Not JSON: keep the status-based code and message.
  }
  return new LoomError(code, message, response.status);
}

/**
 * Client for the REST API described in docs/CONTRACTS.md. Throws `LoomError` on error responses
 * (the code and message come from the `{ error }` body, or from the HTTP status when there is
 * none) and on network failures (`internal`, status 0). `getDocument` returns `null` on 404.
 */
export function createHttpDataSource(options: HttpDataSourceOptions | string): LoomDataSource {
  const settings: HttpDataSourceOptions = typeof options === 'string' ? { baseUrl: options } : options;
  const baseUrl = settings.baseUrl.replace(/\/+$/, '');

  const request = async (
    method: string,
    path: string,
    query: Record<string, string | undefined> = {},
    body?: { json: unknown } | { form: FormData },
  ): Promise<Response> => {
    const fetchImpl = settings.fetch ?? (globalThis as { fetch?: typeof fetch }).fetch;
    if (typeof fetchImpl !== 'function') {
      throw new LoomError('unsupported', 'No fetch implementation is available; pass one in the options.', 0);
    }
    const params = Object.entries(query)
      .filter((entry): entry is [string, string] => entry[1] !== undefined)
      .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
      .join('&');
    const headers: Record<string, string> = { Accept: 'application/json' };
    const init: RequestInit = { method, headers };
    if (body && 'json' in body) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body.json);
    } else if (body) {
      // The runtime sets the multipart Content-Type with its boundary.
      init.body = body.form;
    }
    if (settings.headers) Object.assign(headers, await settings.headers());
    if (settings.credentials) init.credentials = settings.credentials;

    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}${params ? `?${params}` : ''}`, init);
    } catch (cause) {
      throw new LoomError('internal', cause instanceof Error ? cause.message : 'Network request failed.', 0);
    }
    return response;
  };

  const json = async <T>(response: Response): Promise<T> => {
    if (!response.ok) throw await toError(response);
    return (await response.json()) as T;
  };
  const empty = async (response: Response): Promise<void> => {
    if (!response.ok) throw await toError(response);
  };
  const items = async <T>(response: Response): Promise<T[]> => {
    const body = await json<{ items?: T[] }>(response);
    return Array.isArray(body?.items) ? body.items : [];
  };

  return {
    async getDocument(key, stage = 'published') {
      const response = await request('GET', '/document', { key, stage });
      if (response.status === 404) return null;
      return json<StoredDocument>(response);
    },
    async listDocuments() {
      return items<DocumentSummary>(await request('GET', '/documents'));
    },
    async saveDraft(key, document, saveOptions) {
      const payload: { document: LoomDocument; baseVersion?: number } = { document };
      if (saveOptions?.baseVersion !== undefined) payload.baseVersion = saveOptions.baseVersion;
      return json<StoredDocument>(await request('PUT', '/document', { key }, { json: payload }));
    },
    async publish(key) {
      return json<StoredDocument>(await request('POST', '/document/publish', { key }));
    },
    async deleteDocument(key) {
      return empty(await request('DELETE', '/document', { key }));
    },
    async listRevisions(key) {
      return items<RevisionSummary>(await request('GET', '/revisions', { key }));
    },
    async restoreRevision(key, revisionId) {
      return json<StoredDocument>(await request('POST', '/revisions/restore', { key, id: revisionId }));
    },
    async listAssets() {
      return items<AssetRecord>(await request('GET', '/assets'));
    },
    async uploadAsset(file, name) {
      const form = new FormData();
      form.append('file', file, name);
      return json<AssetRecord>(await request('POST', '/assets', {}, { form }));
    },
    async deleteAsset(id) {
      return empty(await request('DELETE', '/assets', { id }));
    },
  };
}

// --- memory ----------------------------------------------------------------------

interface MemoryEntry {
  draft: LoomDocument;
  published?: LoomDocument;
  version: number;
  updatedAt: string;
  publishedAt?: string;
  dirty: boolean;
  revisions: Array<{ summary: RevisionSummary; document: LoomDocument }>;
}

async function toDataUrl(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let base64 = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    base64 += alphabet[a >> 2];
    base64 += alphabet[((a & 3) << 4) | ((b ?? 0) >> 4)];
    base64 += b === undefined ? '=' : alphabet[((b & 15) << 2) | ((c ?? 0) >> 6)];
    base64 += c === undefined ? '=' : alphabet[c & 63];
  }
  return `data:${file.type || 'application/octet-stream'};base64,${base64}`;
}

/**
 * In-memory data source for tests, demos and static documents. It follows the REST semantics:
 * versions go up by one on every draft save, a stale `baseVersion` is rejected with a `conflict`
 * error (status 409), `draft` falls back to the published document, and saving, publishing and
 * restoring add revisions. The `initial` documents start out published, at version 1.
 * Uploaded assets get an object URL where the runtime has `URL.createObjectURL`, else a data URL.
 */
export function createMemoryDataSource(initial: LoomDocument[] = []): LoomDataSource {
  const entries = new Map<string, MemoryEntry>();
  const assets = new Map<string, AssetRecord>();
  let clock = 0;

  /** ISO timestamps that never repeat or go backwards, so ordering by time is stable. */
  const now = (): string => {
    clock = Math.max(clock + 1, Date.now());
    return new Date(clock).toISOString();
  };

  const addRevision = (entry: MemoryEntry, kind: RevisionSummary['kind'], document: LoomDocument, createdAt: string) => {
    entry.revisions.unshift({ summary: { id: createId(), createdAt, kind }, document });
  };

  const stored = (entry: MemoryEntry, stage: Stage): StoredDocument => {
    const result: StoredDocument = {
      document: clone(stage === 'published' && entry.published ? entry.published : entry.draft),
      stage,
      version: entry.version,
      updatedAt: entry.updatedAt,
    };
    if (entry.publishedAt) result.publishedAt = entry.publishedAt;
    return result;
  };

  const requireEntry = (key: string): MemoryEntry => {
    const entry = entries.get(key);
    if (!entry) throw new LoomError('not_found', `No document with the key "${key}".`, 404);
    return entry;
  };

  const writeDraft = (key: string, document: LoomDocument, baseVersion: number | undefined): MemoryEntry => {
    const existing = entries.get(key);
    const currentVersion = existing?.version ?? 0;
    if (baseVersion !== undefined && baseVersion !== currentVersion) {
      throw new LoomError(
        'conflict',
        `The document "${key}" is at version ${currentVersion}, not ${baseVersion}.`,
        409,
      );
    }
    const draft = clone(normalizeDocument(document, key));
    const updatedAt = now();
    const entry: MemoryEntry = existing ?? { draft, version: 0, updatedAt, dirty: true, revisions: [] };
    entry.draft = draft;
    entry.version = currentVersion + 1;
    entry.updatedAt = updatedAt;
    entry.dirty = true;
    addRevision(entry, 'draft', draft, updatedAt);
    entries.set(key, entry);
    return entry;
  };

  for (const document of initial) {
    const normalized = clone(normalizeDocument(document));
    const at = now();
    const entry: MemoryEntry = {
      draft: normalized,
      published: normalized,
      version: 1,
      updatedAt: at,
      publishedAt: at,
      dirty: false,
      revisions: [],
    };
    addRevision(entry, 'publish', normalized, at);
    entries.set(normalized.key, entry);
  }

  return {
    async getDocument(key, stage = 'published') {
      const entry = entries.get(key);
      if (!entry) return null;
      if (stage === 'published') return entry.published ? stored(entry, 'published') : null;
      return stored(entry, entry.dirty || !entry.published ? 'draft' : 'published');
    },
    async listDocuments() {
      return [...entries.entries()].map(([key, entry]) => {
        const summary: DocumentSummary = {
          key,
          updatedAt: entry.updatedAt,
          hasUnpublishedChanges: entry.dirty || !entry.published,
        };
        const title = entry.draft.title ?? entry.draft.settings?.title;
        if (typeof title === 'string') summary.title = title;
        if (entry.publishedAt) summary.publishedAt = entry.publishedAt;
        return summary;
      });
    },
    async saveDraft(key, document, options) {
      return stored(writeDraft(key, document, options?.baseVersion), 'draft');
    },
    async publish(key) {
      const entry = requireEntry(key);
      entry.published = entry.draft;
      entry.publishedAt = now();
      entry.dirty = false;
      addRevision(entry, 'publish', entry.draft, entry.publishedAt);
      return stored(entry, 'published');
    },
    async deleteDocument(key) {
      entries.delete(key);
    },
    async listRevisions(key) {
      return (entries.get(key)?.revisions ?? []).map((revision) => ({ ...revision.summary }));
    },
    async restoreRevision(key, revisionId) {
      const entry = requireEntry(key);
      const revision = entry.revisions.find((candidate) => candidate.summary.id === revisionId);
      if (!revision) throw new LoomError('not_found', `No revision "${revisionId}" for "${key}".`, 404);
      return stored(writeDraft(key, revision.document, undefined), 'draft');
    },
    async listAssets() {
      return [...assets.values()].reverse().map((asset) => ({ ...asset }));
    },
    async uploadAsset(file, name) {
      const urlApi = (globalThis as { URL?: { createObjectURL?: (blob: Blob) => string } }).URL;
      let url: string;
      try {
        url = typeof urlApi?.createObjectURL === 'function' ? urlApi.createObjectURL(file) : await toDataUrl(file);
      } catch {
        url = await toDataUrl(file);
      }
      const asset: AssetRecord = {
        id: createId(),
        url,
        name,
        mime: file.type || 'application/octet-stream',
        size: file.size,
        createdAt: now(),
      };
      assets.set(asset.id, asset);
      return { ...asset };
    },
    async deleteAsset(id) {
      const asset = assets.get(id);
      if (!asset) return;
      assets.delete(id);
      if (asset.url.startsWith('blob:')) {
        const urlApi = (globalThis as { URL?: { revokeObjectURL?: (url: string) => void } }).URL;
        try {
          urlApi?.revokeObjectURL?.(asset.url);
        } catch {
          // Nothing to release.
        }
      }
    },
  };
}
