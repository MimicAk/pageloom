import type { LoomDocument } from '@mimicak/pageloom-core';
import type { SqlQuery } from '../src/index';

export function makeDoc(key: string, title = 'Page', text = 'Hello'): LoomDocument {
  return {
    schemaVersion: 1,
    key,
    title,
    root: [{ id: 'n1', type: 'heading', props: { text } }],
    regions: {},
    overrides: {},
    settings: {},
  };
}

const bytes = (...parts: Array<string | number[]>) =>
  new Uint8Array(parts.flatMap((part) => (typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part)));

/** Smallest byte sequences that carry each format's signature (and a size where the format has one). */
export const samples = {
  // 3 x 2 pixels
  png: bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13], 'IHDR', [0, 0, 0, 3, 0, 0, 0, 2, 8, 6, 0, 0, 0, 0, 0, 0, 0]),
  // 4 x 5 pixels
  jpeg: bytes([0xff, 0xd8, 0xff, 0xe0, 0, 16], 'JFIF', [0, 1, 1, 0, 0, 1, 0, 1, 0, 0], [0xff, 0xc0, 0, 17, 8, 0, 5, 0, 4, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]),
  gif: bytes('GIF89a', [7, 0, 9, 0, 0, 0, 0]),
  webp: bytes('RIFF', [22, 0, 0, 0], 'WEBP', 'VP8X', [10, 0, 0, 0, 0, 0, 0, 0], [9, 0, 0], [19, 0, 0]),
  avif: bytes([0, 0, 0, 0x1c], 'ftyp', 'avif', [0, 0, 0, 0], 'avif', 'mif1', 'miaf'),
  heic: bytes([0, 0, 0, 0x18], 'ftyp', 'heic', [0, 0, 0, 0], 'mif1', 'heic'),
  mp4: bytes([0, 0, 0, 0x18], 'ftyp', 'isom', [0, 0, 2, 0], 'isom', 'mp41', [0, 0, 0, 8], 'free'),
  webm: bytes([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 1, 0x42, 0x82, 0x84], 'webm', [0x42, 0x87, 0x81, 2]),
  mkv: bytes([0x1a, 0x45, 0xdf, 0xa3, 0xa3, 0x42, 0x86, 0x81, 1, 0x42, 0x82, 0x88], 'matroska'),
  pdf: bytes('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n'),
  svg: bytes('<?xml version="1.0"?>\n<!-- drawn by hand -->\n<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
  html: bytes('<!doctype html><html><body><script>alert(1)</script><svg></svg></body></html>'),
  exe: bytes('MZ', [0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 0xff, 0xff]),
};

interface SqliteModule {
  DatabaseSync: new (path: string) => {
    prepare(sql: string): { all(...params: unknown[]): unknown[]; run(...params: unknown[]): unknown };
    close(): void;
  };
}

/** `node:sqlite` when this Node has it (22.5+), loaded without going through the bundler. */
export function loadSqlite(): SqliteModule | null {
  try {
    const get = (process as unknown as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
    return (get?.('node:sqlite') as SqliteModule | undefined) ?? null;
  } catch {
    return null;
  }
}

/** An in-memory SQLite database behind the `query(sql, params)` shape the SQL storage expects. */
export function sqliteQuery(translate: (sql: string) => string = (sql) => sql): { query: SqlQuery; close(): void; log: string[] } {
  const sqlite = loadSqlite();
  if (!sqlite) throw new Error('node:sqlite is not available');
  const db = new sqlite.DatabaseSync(':memory:');
  const log: string[] = [];
  return {
    log,
    close: () => db.close(),
    query: async (sql, params) => {
      log.push(sql);
      const statement = db.prepare(translate(sql));
      if (/^\s*select/i.test(sql)) return statement.all(...params);
      statement.run(...params);
      return [];
    },
  };
}
