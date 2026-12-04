import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import type { DocumentSummary, RevisionSummary, StoredDocument, LoomDocument } from '@mimicak/pageloom-core';
import { loomError } from '../errors';
import { assertValidKey } from '../keys';
import { REVISION_ID_PATTERN, documentTitle, makeRevisionId, resolveLimits } from './types';
import type { RevisionLimits, StorageAdapter } from './types';

export interface FileStorageOptions extends RevisionLimits {
  /** Folder that holds one sub-folder per page. Created when missing. */
  dir: string;
}

interface DraftFile {
  key: string;
  document: LoomDocument;
  version: number;
  updatedAt: string;
}

interface PublishedFile {
  key: string;
  document: LoomDocument;
  version: number;
  publishedAt: string;
}

interface RevisionFile extends RevisionSummary {
  document: LoomDocument;
}

const MAX_ENCODED_LENGTH = 120;

/**
 * Folder name for a page key. Only `a-z 0-9 - _` are kept as they are; every
 * other byte (upper case included, because Windows and macOS file systems
 * ignore case) becomes `~xx`. The `k_` prefix keeps the name clear of reserved
 * device names such as `con` and `nul`. Long keys fall back to a hash; the real
 * key is stored inside the files, so the name never has to be decoded.
 */
export function encodeKeyForPath(key: string): string {
  let out = 'k_';
  for (const byte of Buffer.from(key, 'utf8')) {
    const isSafe =
      (byte >= 0x61 && byte <= 0x7a) || (byte >= 0x30 && byte <= 0x39) || byte === 0x2d || byte === 0x5f;
    out += isSafe ? String.fromCharCode(byte) : `~${byte.toString(16).padStart(2, '0')}`;
    if (out.length > MAX_ENCODED_LENGTH) {
      return `h_${createHash('sha256').update(key, 'utf8').digest('hex')}`;
    }
  }
  return out;
}

const isMissing = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === 'ENOENT';

async function readJson<T>(file: string): Promise<T | null> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  return JSON.parse(text) as T;
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Windows refuses a rename while another handle has the target open; a short retry gets past it. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (attempt >= 6 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw error;
      await sleep(10 * 2 ** attempt);
    }
  }
}

/** Writes to a temporary file next to the target, then renames it into place. */
export async function writeFileAtomic(file: string, data: string | Uint8Array): Promise<void> {
  const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(temp, data, { flag: 'wx' });
    await renameWithRetry(temp, file);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
}

/**
 * One folder per page under `dir`:
 *
 *     <dir>/<encoded key>/draft.json
 *     <dir>/<encoded key>/published.json
 *     <dir>/<encoded key>/revisions/<revision id>.json
 *
 * Writes for one page are queued inside this process. Two processes writing
 * the same folder are not coordinated: use the SQL storage for that.
 */
export function createFileStorage(options: FileStorageOptions): StorageAdapter {
  if (!options || typeof options.dir !== 'string' || options.dir.length === 0) {
    throw new TypeError('createFileStorage: `dir` is required.');
  }
  const root = resolve(options.dir);
  const limits = resolveLimits(options);
  const queues = new Map<string, Promise<unknown>>();

  const pageDir = (key: string) => {
    assertValidKey(key);
    const dir = join(root, encodeKeyForPath(key));
    // The encoding cannot produce a separator; this is a second line of defence.
    if (!dir.startsWith(root + sep)) throw loomError('invalid', 'The page key is not valid.');
    return dir;
  };

  /** Runs `task` after every earlier task for the same key has settled. */
  const locked = <T>(key: string, task: () => Promise<T>): Promise<T> => {
    const previous = queues.get(key) ?? Promise.resolve();
    const run = previous.then(task, task);
    const tail = run.catch(() => undefined);
    queues.set(key, tail);
    void tail.then(() => {
      if (queues.get(key) === tail) queues.delete(key);
    });
    return run;
  };

  const toDraft = (draft: DraftFile, published: PublishedFile | null): StoredDocument => ({
    document: draft.document,
    stage: 'draft',
    version: draft.version,
    updatedAt: draft.updatedAt,
    ...(published ? { publishedAt: published.publishedAt } : {}),
  });

  const toPublished = (published: PublishedFile): StoredDocument => ({
    document: published.document,
    stage: 'published',
    version: published.version,
    updatedAt: published.publishedAt,
    publishedAt: published.publishedAt,
  });

  const revisionNames = async (dir: string): Promise<string[]> => {
    try {
      const names = await readdir(join(dir, 'revisions'));
      return names.filter((name) => name.endsWith('.json') && REVISION_ID_PATTERN.test(name.slice(0, -5))).sort();
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
  };

  const addRevision = async (
    dir: string,
    kind: RevisionSummary['kind'],
    document: LoomDocument,
    createdAt: string,
    author: string | undefined,
  ) => {
    if (limits[kind] === 0) return;
    const names = await revisionNames(dir);
    const last = names[names.length - 1];
    const seq = (last ? Number(last.slice(0, 10)) : 0) + 1;
    const id = makeRevisionId(seq, kind);
    const revision: RevisionFile = { id, kind, createdAt, ...(author ? { author } : {}), document };
    await mkdir(join(dir, 'revisions'), { recursive: true });
    await writeFileAtomic(join(dir, 'revisions', `${id}.json`), JSON.stringify(revision));

    const marker = kind === 'draft' ? '-d-' : '-p-';
    const sameKind = names.filter((name) => name.slice(10, 13) === marker);
    const extra = sameKind.length + 1 - limits[kind];
    for (const name of sameKind.slice(0, Math.max(0, extra))) {
      await unlink(join(dir, 'revisions', name)).catch(() => undefined);
    }
  };

  const writeDraft = async (
    key: string,
    document: LoomDocument,
    baseVersion: number | undefined,
    author: string | undefined,
  ): Promise<StoredDocument> => {
    const dir = pageDir(key);
    const [existing, published] = await Promise.all([
      readJson<DraftFile>(join(dir, 'draft.json')),
      readJson<PublishedFile>(join(dir, 'published.json')),
    ]);
    const current = existing?.version ?? published?.version ?? 0;
    if (baseVersion !== undefined && baseVersion !== current) {
      throw loomError('conflict', 'The page was changed by someone else since it was loaded.');
    }
    const draft: DraftFile = {
      key,
      document: { ...document, key },
      version: current + 1,
      updatedAt: new Date().toISOString(),
    };
    await mkdir(dir, { recursive: true });
    await writeFileAtomic(join(dir, 'draft.json'), JSON.stringify(draft));
    await addRevision(dir, 'draft', draft.document, draft.updatedAt, author);
    return toDraft(draft, published);
  };

  return {
    async getDocument(key, stage) {
      const dir = pageDir(key);
      const published = await readJson<PublishedFile>(join(dir, 'published.json'));
      if (stage === 'draft') {
        const draft = await readJson<DraftFile>(join(dir, 'draft.json'));
        if (draft) return toDraft(draft, published);
      }
      return published ? toPublished(published) : null;
    },

    async listDocuments() {
      let names: string[];
      try {
        const entries = await readdir(root, { withFileTypes: true });
        names = entries
          .filter((entry) => entry.isDirectory() && (entry.name.startsWith('k_') || entry.name.startsWith('h_')))
          .map((entry) => entry.name);
      } catch (error) {
        if (isMissing(error)) return [];
        throw error;
      }
      const items: DocumentSummary[] = [];
      for (const name of names) {
        const [draft, published] = await Promise.all([
          readJson<DraftFile>(join(root, name, 'draft.json')),
          readJson<PublishedFile>(join(root, name, 'published.json')),
        ]);
        const head = draft ?? published;
        if (!head) continue;
        const title = documentTitle(head.document);
        items.push({
          key: head.key,
          ...(title ? { title } : {}),
          updatedAt: draft ? draft.updatedAt : published!.publishedAt,
          ...(published ? { publishedAt: published.publishedAt } : {}),
          hasUnpublishedChanges: !published || (draft !== null && draft.version !== published.version),
        });
      }
      return items.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    },

    async saveDraft(key, document, saveOptions = {}) {
      pageDir(key);
      return locked(key, () => writeDraft(key, document, saveOptions.baseVersion, saveOptions.author));
    },

    async publish(key, meta = {}) {
      const dir = pageDir(key);
      return locked(key, async () => {
        const draft = await readJson<DraftFile>(join(dir, 'draft.json'));
        if (!draft) {
          const existing = await readJson<PublishedFile>(join(dir, 'published.json'));
          if (existing) return toPublished(existing);
          throw loomError('not_found', 'There is no draft to publish.');
        }
        const published: PublishedFile = {
          key,
          document: draft.document,
          version: draft.version,
          publishedAt: new Date().toISOString(),
        };
        await writeFileAtomic(join(dir, 'published.json'), JSON.stringify(published));
        await addRevision(dir, 'publish', published.document, published.publishedAt, meta.author);
        return toPublished(published);
      });
    },

    async deleteDocument(key) {
      const dir = pageDir(key);
      return locked(key, async () => {
        // Move the folder aside first so readers never see a half-deleted page.
        const trash = join(root, `.trash-${randomBytes(6).toString('hex')}`);
        try {
          await renameWithRetry(dir, trash);
        } catch (error) {
          if (isMissing(error)) return;
          await rm(dir, { recursive: true, force: true });
          return;
        }
        await rm(trash, { recursive: true, force: true, maxRetries: 3 });
      });
    },

    async listRevisions(key) {
      const dir = pageDir(key);
      const names = await revisionNames(dir);
      const items: RevisionSummary[] = [];
      for (const name of names.reverse()) {
        const revision = await readJson<RevisionFile>(join(dir, 'revisions', name));
        if (!revision) continue;
        items.push({
          id: name.slice(0, -5),
          createdAt: revision.createdAt,
          ...(revision.author ? { author: revision.author } : {}),
          kind: revision.kind,
        });
      }
      return items;
    },

    async restoreRevision(key, revisionId, meta = {}) {
      const dir = pageDir(key);
      // The pattern is what keeps the id from being used as a path.
      if (typeof revisionId !== 'string' || !REVISION_ID_PATTERN.test(revisionId)) {
        throw loomError('not_found', 'The revision does not exist.');
      }
      return locked(key, async () => {
        const revision = await readJson<RevisionFile>(join(dir, 'revisions', `${revisionId}.json`));
        if (!revision) throw loomError('not_found', 'The revision does not exist.');
        return writeDraft(key, revision.document, undefined, meta.author);
      });
    },
  };
}
