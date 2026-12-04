import { randomBytes } from 'node:crypto';
import type { DocumentSummary, RevisionSummary, StoredDocument, LoomDocument } from '@mimicak/pageloom-core';
import { loomError } from '../errors';
import { assertValidKey } from '../keys';
import { documentTitle, makeRevisionId, resolveLimits } from './types';
import type { RevisionLimits, StorageAdapter } from './types';

export type SqlDialect = 'postgres' | 'mysql' | 'sqlite';

/**
 * Runs one statement with positional parameters. The statement uses `$1, $2…`
 * for `postgres` and `?` for `mysql` and `sqlite`. For a SELECT it must resolve
 * to the rows as an array of plain objects keyed by column name (or an object
 * with such an array in `rows`, which is what `pg` returns). What it resolves
 * to for other statements is ignored.
 */
export type SqlQuery = (sql: string, params: unknown[]) => unknown | Promise<unknown>;

export interface SqlStorageOptions extends RevisionLimits {
  query: SqlQuery;
  dialect: SqlDialect;
  /** Default `loom_`. Letters, digits and `_` only. */
  tablePrefix?: string;
}

export interface SqlStorage extends StorageAdapter {
  /** Creates the tables when they do not exist. Safe to call on every start. */
  ensureSchema(): Promise<void>;
}

const DIALECTS: readonly SqlDialect[] = ['postgres', 'mysql', 'sqlite'];
const MAX_ATTEMPTS = 6;

function checkPrefix(prefix: string | undefined): string {
  const value = prefix ?? 'loom_';
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(value)) {
    throw new TypeError('@mimicak/pageloom-server: `tablePrefix` may only contain letters, digits and "_".');
  }
  return value;
}

function checkDialect(dialect: SqlDialect): SqlDialect {
  if (!DIALECTS.includes(dialect)) {
    throw new TypeError(`@mimicak/pageloom-server: unknown SQL dialect "${String(dialect)}".`);
  }
  return dialect;
}

/**
 * The CREATE statements for a dialect, one per array item, for hosts that run
 * their own migrations. `ensureSchema()` runs exactly these.
 */
export function getSqlSchema(dialect: SqlDialect, options: { tablePrefix?: string } = {}): string[] {
  checkDialect(dialect);
  const p = checkPrefix(options.tablePrefix);
  if (dialect === 'mysql') {
    // utf8mb4_bin: page keys are case sensitive, the default MySQL collation is not.
    const keyType = 'VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL';
    return [
      `CREATE TABLE IF NOT EXISTS ${p}documents (
  doc_key ${keyType},
  title VARCHAR(512) NULL,
  draft LONGTEXT NOT NULL,
  draft_version INT NOT NULL,
  draft_updated_at VARCHAR(40) NOT NULL,
  published LONGTEXT NULL,
  published_version INT NULL,
  published_at VARCHAR(40) NULL,
  revision_seq INT NOT NULL,
  write_token VARCHAR(64) NOT NULL,
  prev_token VARCHAR(64) NOT NULL,
  PRIMARY KEY (doc_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      `CREATE TABLE IF NOT EXISTS ${p}revisions (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  doc_key ${keyType},
  seq INT NOT NULL,
  kind VARCHAR(16) NOT NULL,
  author VARCHAR(255) NULL,
  created_at VARCHAR(40) NOT NULL,
  version INT NOT NULL,
  document LONGTEXT NOT NULL,
  PRIMARY KEY (id),
  KEY ${p}revisions_doc (doc_key, seq)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    ];
  }
  return [
    `CREATE TABLE IF NOT EXISTS ${p}documents (
  doc_key VARCHAR(255) NOT NULL PRIMARY KEY,
  title TEXT,
  draft TEXT NOT NULL,
  draft_version INTEGER NOT NULL,
  draft_updated_at VARCHAR(40) NOT NULL,
  published TEXT,
  published_version INTEGER,
  published_at VARCHAR(40),
  revision_seq INTEGER NOT NULL,
  write_token VARCHAR(64) NOT NULL,
  prev_token VARCHAR(64) NOT NULL
)`,
    `CREATE TABLE IF NOT EXISTS ${p}revisions (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  doc_key VARCHAR(255) NOT NULL,
  seq INTEGER NOT NULL,
  kind VARCHAR(16) NOT NULL,
  author VARCHAR(255),
  created_at VARCHAR(40) NOT NULL,
  version INTEGER NOT NULL,
  document TEXT NOT NULL
)`,
    `CREATE INDEX IF NOT EXISTS ${p}revisions_doc ON ${p}revisions (doc_key, seq)`,
  ];
}

interface DocumentRow {
  doc_key: string;
  title: string | null;
  draft: string;
  draft_version: number;
  draft_updated_at: string;
  published: string | null;
  published_version: number | null;
  published_at: string | null;
  revision_seq: number;
  write_token: string;
  prev_token: string;
}

/**
 * Stores pages through a `query(sql, params)` function the host supplies, so
 * this package needs no database driver. Every statement is plain
 * INSERT / SELECT / UPDATE / DELETE with bound parameters.
 *
 * Concurrent writers are handled without transactions: each write replaces the
 * row's `write_token` only if it still holds the token that was read, then
 * reads the row back to see who won (`prev_token` covers the case where a later
 * write has already replaced ours). A lost race is retried, so a stale
 * `baseVersion` is reported as a conflict even across processes.
 */
export function createSqlStorage(options: SqlStorageOptions): SqlStorage {
  if (!options || typeof options.query !== 'function') {
    throw new TypeError('createSqlStorage: `query` must be a function.');
  }
  const dialect = checkDialect(options.dialect);
  const prefix = checkPrefix(options.tablePrefix);
  const limits = resolveLimits(options);
  const documents = `${prefix}documents`;
  const revisions = `${prefix}revisions`;

  const run = async (sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> => {
    let index = 0;
    const text = dialect === 'postgres' ? sql.replace(/\?/g, () => `$${++index}`) : sql;
    const result = await options.query(text, params);
    if (Array.isArray(result)) return result as Record<string, unknown>[];
    if (result && typeof result === 'object' && Array.isArray((result as { rows?: unknown }).rows)) {
      return (result as { rows: Record<string, unknown>[] }).rows;
    }
    return [];
  };

  const readRow = async (key: string): Promise<DocumentRow | null> => {
    const rows = await run(
      `SELECT doc_key, title, draft, draft_version, draft_updated_at, published, published_version, published_at, revision_seq, write_token, prev_token FROM ${documents} WHERE doc_key = ?`,
      [key],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      doc_key: String(row.doc_key),
      title: row.title == null ? null : String(row.title),
      draft: String(row.draft),
      draft_version: Number(row.draft_version),
      draft_updated_at: String(row.draft_updated_at),
      published: row.published == null ? null : String(row.published),
      published_version: row.published_version == null ? null : Number(row.published_version),
      published_at: row.published_at == null ? null : String(row.published_at),
      revision_seq: Number(row.revision_seq),
      write_token: String(row.write_token),
      prev_token: String(row.prev_token),
    };
  };

  const addRevision = async (
    key: string,
    seq: number,
    kind: RevisionSummary['kind'],
    version: number,
    json: string,
    createdAt: string,
    author: string | undefined,
  ) => {
    if (limits[kind] === 0) return;
    await run(
      `INSERT INTO ${revisions} (id, doc_key, seq, kind, author, created_at, version, document) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [makeRevisionId(seq, kind), key, seq, kind, author ? author.slice(0, 255) : null, createdAt, version, json],
    );
    const kept = await run(`SELECT seq FROM ${revisions} WHERE doc_key = ? AND kind = ? ORDER BY seq DESC`, [key, kind]);
    const firstExtra = kept[limits[kind]];
    if (firstExtra) {
      await run(`DELETE FROM ${revisions} WHERE doc_key = ? AND kind = ? AND seq <= ?`, [
        key,
        kind,
        Number(firstExtra.seq),
      ]);
    }
  };

  const draftOf = (row: DocumentRow): StoredDocument => ({
    document: JSON.parse(row.draft) as LoomDocument,
    stage: 'draft',
    version: row.draft_version,
    updatedAt: row.draft_updated_at,
    ...(row.published_at ? { publishedAt: row.published_at } : {}),
  });

  const publishedOf = (row: DocumentRow): StoredDocument | null =>
    row.published !== null && row.published_at !== null
      ? {
          document: JSON.parse(row.published) as LoomDocument,
          stage: 'published',
          version: row.published_version ?? row.draft_version,
          updatedAt: row.published_at,
          publishedAt: row.published_at,
        }
      : null;

  /**
   * Our write went through when the row holds our token, or when the write that
   * replaced it says it replaced ours.
   */
  const wrote = (row: DocumentRow, token: string) => row.write_token === token || row.prev_token === token;

  const busy = () => loomError('conflict', 'The page is being changed by someone else. Try again.');

  const writeDraft = async (
    key: string,
    input: LoomDocument,
    baseVersion: number | undefined,
    author: string | undefined,
  ): Promise<StoredDocument> => {
    const document: LoomDocument = { ...input, key };
    const json = JSON.stringify(document);
    const title = documentTitle(document) ?? null;

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const row = await readRow(key);
      const current = row?.draft_version ?? 0;
      if (baseVersion !== undefined && baseVersion !== current) {
        throw loomError('conflict', 'The page was changed by someone else since it was loaded.');
      }
      const token = randomBytes(16).toString('hex');
      const now = new Date().toISOString();
      const seq = (row?.revision_seq ?? 0) + 1;

      if (!row) {
        try {
          await run(
            `INSERT INTO ${documents} (doc_key, title, draft, draft_version, draft_updated_at, revision_seq, write_token, prev_token) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [key, title, json, 1, now, seq, token, ''],
          );
        } catch (error) {
          // Most likely another writer created the row first; if not, the error is real.
          if (!(await readRow(key))) throw error;
          continue;
        }
      } else {
        await run(
          `UPDATE ${documents} SET title = ?, draft = ?, draft_version = ?, draft_updated_at = ?, revision_seq = ?, write_token = ?, prev_token = ? WHERE doc_key = ? AND write_token = ?`,
          [title, json, current + 1, now, seq, token, row.write_token, key, row.write_token],
        );
      }

      const after = await readRow(key);
      // Lost the race: someone else's write landed between our read and our update.
      if (!after || !wrote(after, token)) continue;
      await addRevision(key, seq, 'draft', current + 1, json, now, author);
      return {
        document,
        stage: 'draft',
        version: current + 1,
        updatedAt: now,
        ...(after.published_at ? { publishedAt: after.published_at } : {}),
      };
    }
    throw busy();
  };

  return {
    async ensureSchema() {
      for (const statement of getSqlSchema(dialect, { tablePrefix: prefix })) {
        await run(statement);
      }
    },

    async getDocument(key, stage) {
      assertValidKey(key);
      const row = await readRow(key);
      if (!row) return null;
      return stage === 'draft' ? draftOf(row) : publishedOf(row);
    },

    async listDocuments() {
      const rows = await run(
        `SELECT doc_key, title, draft_version, draft_updated_at, published_version, published_at FROM ${documents} ORDER BY doc_key`,
      );
      return rows.map((row): DocumentSummary => {
        const publishedVersion = row.published_version == null ? null : Number(row.published_version);
        return {
          key: String(row.doc_key),
          ...(row.title ? { title: String(row.title) } : {}),
          updatedAt: String(row.draft_updated_at),
          ...(row.published_at ? { publishedAt: String(row.published_at) } : {}),
          hasUnpublishedChanges: publishedVersion === null || publishedVersion !== Number(row.draft_version),
        };
      });
    },

    async saveDraft(key, document, saveOptions = {}) {
      assertValidKey(key);
      return writeDraft(key, document, saveOptions.baseVersion, saveOptions.author);
    },

    async publish(key, meta = {}) {
      assertValidKey(key);
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const row = await readRow(key);
        if (!row) throw loomError('not_found', 'There is no draft to publish.');
        const token = randomBytes(16).toString('hex');
        const now = new Date().toISOString();
        const seq = row.revision_seq + 1;
        await run(
          `UPDATE ${documents} SET published = ?, published_version = ?, published_at = ?, revision_seq = ?, write_token = ?, prev_token = ? WHERE doc_key = ? AND write_token = ?`,
          [row.draft, row.draft_version, now, seq, token, row.write_token, key, row.write_token],
        );
        const after = await readRow(key);
        if (!after) throw loomError('not_found', 'There is no draft to publish.');
        if (!wrote(after, token)) continue;
        await addRevision(key, seq, 'publish', row.draft_version, row.draft, now, meta.author);
        return publishedOf(after)!;
      }
      throw busy();
    },

    async deleteDocument(key) {
      assertValidKey(key);
      await run(`DELETE FROM ${documents} WHERE doc_key = ?`, [key]);
      await run(`DELETE FROM ${revisions} WHERE doc_key = ?`, [key]);
    },

    async listRevisions(key) {
      assertValidKey(key);
      const rows = await run(
        `SELECT id, kind, author, created_at FROM ${revisions} WHERE doc_key = ? ORDER BY seq DESC, id DESC`,
        [key],
      );
      return rows.map(
        (row): RevisionSummary => ({
          id: String(row.id),
          createdAt: String(row.created_at),
          ...(row.author ? { author: String(row.author) } : {}),
          kind: row.kind === 'publish' ? 'publish' : 'draft',
        }),
      );
    },

    async restoreRevision(key, revisionId, meta = {}) {
      assertValidKey(key);
      const rows =
        typeof revisionId === 'string' && revisionId.length <= 64
          ? await run(`SELECT document FROM ${revisions} WHERE doc_key = ? AND id = ?`, [key, revisionId])
          : [];
      const row = rows[0];
      if (!row) throw loomError('not_found', 'The revision does not exist.');
      return writeDraft(key, JSON.parse(String(row.document)) as LoomDocument, undefined, meta.author);
    },
  };
}
