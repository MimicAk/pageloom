import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import type { AssetRecord } from '@mimicak/pageloom-core';
import { writeFileAtomic } from '../storage/file';
import { KNOWN_ASSET_TYPES, sanitizeAssetName } from './sniff';

export interface AssetInput {
  data: Uint8Array;
  /** Already sanitised by the handler; stores sanitise again because they can be called directly. */
  name: string;
  /** Detected from the bytes by the handler. */
  mime: string;
  width?: number;
  height?: number;
}

export interface AssetFile {
  record: AssetRecord;
  body: Uint8Array | ReadableStream<Uint8Array>;
}

/**
 * Where uploaded files live. The handler does the checking (size, type from
 * the file's bytes, name); a store only keeps bytes under an id it generates.
 * `read` must return `null` for anything that is not an id it issued.
 */
export interface AssetStore {
  put(input: AssetInput): Promise<AssetRecord>;
  list(): Promise<AssetRecord[]>;
  read(id: string): Promise<AssetFile | null>;
  /** Succeeds when the asset does not exist. */
  delete(id: string): Promise<void>;
}

const ID_PATTERN = /^[a-f0-9]{32}$/;
const newId = () => randomBytes(16).toString('hex');

function assetUrl(publicUrl: string, id: string, name: string): string {
  return `${publicUrl.replace(/\/+$/, '')}/${id}/${encodeURIComponent(name)}`;
}

function buildRecord(publicUrl: string, input: AssetInput): AssetRecord {
  const ext = KNOWN_ASSET_TYPES[input.mime] ?? 'bin';
  const id = newId();
  const name = sanitizeAssetName(input.name, ext);
  return {
    id,
    url: assetUrl(publicUrl, id, name),
    name,
    mime: input.mime,
    size: input.data.byteLength,
    ...(input.width && input.height ? { width: input.width, height: input.height } : {}),
    createdAt: new Date().toISOString(),
  };
}

const newestFirst = (a: AssetRecord, b: AssetRecord) =>
  a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;

export interface MemoryAssetStoreOptions {
  /** URL prefix of the handler's file route. Default `/api/loom/assets/file`. */
  publicUrl?: string;
}

/** Keeps uploads in the process. For tests and demos. */
export function createMemoryAssetStore(options: MemoryAssetStoreOptions = {}): AssetStore {
  const publicUrl = options.publicUrl ?? '/api/loom/assets/file';
  const files = new Map<string, { record: AssetRecord; data: Uint8Array }>();
  return {
    async put(input) {
      const record = buildRecord(publicUrl, input);
      files.set(record.id, { record, data: input.data.slice() });
      return { ...record };
    },
    async list() {
      return [...files.values()].map((file) => ({ ...file.record })).sort(newestFirst);
    },
    async read(id) {
      const file = files.get(id);
      return file ? { record: { ...file.record }, body: file.data.slice() } : null;
    },
    async delete(id) {
      files.delete(id);
    },
  };
}

export interface FileAssetStoreOptions {
  /** Folder for uploads. Created when missing. Keep it outside any folder a web server serves directly. */
  dir: string;
  /**
   * URL prefix under which files are reachable, normally the handler's file
   * route: `<mount path>/assets/file`. Records get `<publicUrl>/<id>/<name>`.
   */
  publicUrl: string;
}

/**
 * One folder per upload: `<dir>/<id>/data` and `<dir>/<id>/meta.json`. The id
 * is generated here and the bytes are always stored as `data`, so nothing the
 * uploader controls is ever part of a path on disk.
 */
export function createFileAssetStore(options: FileAssetStoreOptions): AssetStore {
  if (!options || typeof options.dir !== 'string' || options.dir.length === 0) {
    throw new TypeError('createFileAssetStore: `dir` is required.');
  }
  if (typeof options.publicUrl !== 'string' || options.publicUrl.length === 0) {
    throw new TypeError('createFileAssetStore: `publicUrl` is required.');
  }
  const root = resolve(options.dir);
  const publicUrl = options.publicUrl;

  const folder = (id: string): string | null => {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) return null;
    const dir = join(root, id);
    return dir.startsWith(root + sep) ? dir : null;
  };

  const readRecord = async (dir: string): Promise<AssetRecord | null> => {
    try {
      const record = JSON.parse(await readFile(join(dir, 'meta.json'), 'utf8')) as AssetRecord;
      // The URL is rebuilt on every read so a changed `publicUrl` applies to old uploads too.
      return { ...record, url: assetUrl(publicUrl, record.id, record.name) };
    } catch {
      return null;
    }
  };

  return {
    async put(input) {
      const record = buildRecord(publicUrl, input);
      const dir = join(root, record.id);
      const staging = join(root, `.upload-${record.id}`);
      await mkdir(staging, { recursive: true });
      try {
        await writeFileAtomic(join(staging, 'data'), input.data);
        await writeFileAtomic(join(staging, 'meta.json'), JSON.stringify(record));
        // The folder appears under its id only once both files are complete.
        await rename(staging, dir);
      } catch (error) {
        await rm(staging, { recursive: true, force: true }).catch(() => undefined);
        throw error;
      }
      return record;
    },

    async list() {
      let names: string[];
      try {
        names = await readdir(root);
      } catch {
        return [];
      }
      const records = await Promise.all(names.filter((name) => ID_PATTERN.test(name)).map((name) => readRecord(join(root, name))));
      return records.filter((record): record is AssetRecord => record !== null).sort(newestFirst);
    },

    async read(id) {
      const dir = folder(id);
      if (!dir) return null;
      const record = await readRecord(dir);
      if (!record) return null;
      const file = join(dir, 'data');
      try {
        if (!(await stat(file)).isFile()) return null;
      } catch {
        return null;
      }
      return { record, body: Readable.toWeb(createReadStream(file)) as unknown as ReadableStream<Uint8Array> };
    },

    async delete(id) {
      const dir = folder(id);
      if (!dir) return;
      await rm(dir, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}
