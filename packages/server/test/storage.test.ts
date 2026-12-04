import { mkdtemp, readFile, readdir, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createFileStorage,
  createMemoryStorage,
  createSqlStorage,
  encodeKeyForPath,
  getKeyProblem,
  getSqlSchema,
} from '../src/index';
import { loadSqlite, makeDoc, sqliteQuery } from './helpers';
import { runStorageConformance } from './storage-conformance';

// Disk and network tests share the machine with other work; the default 5 s is too tight.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const hasSqlite = loadSqlite() !== null;

runStorageConformance('memory', async (limits) => ({ storage: createMemoryStorage(limits) }));

runStorageConformance('file', async (limits) => {
  const dir = await mkdtemp(join(tmpdir(), 'loom-storage-'));
  return {
    storage: createFileStorage({ dir: join(dir, 'pages'), ...limits }),
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
});

if (hasSqlite) {
  runStorageConformance('sql (sqlite dialect, node:sqlite)', async (limits) => {
    const db = sqliteQuery();
    const storage = createSqlStorage({ query: db.query, dialect: 'sqlite', ...limits });
    await storage.ensureSchema();
    await storage.ensureSchema();
    return { storage, cleanup: () => db.close() };
  });

  // The postgres statements run on SQLite once `$1` is rewritten to `?1`, which checks
  // the numbered placeholders and the postgres DDL without a server.
  runStorageConformance('sql (postgres dialect, run on node:sqlite)', async (limits) => {
    const db = sqliteQuery((sql) => sql.replace(/\$(\d+)/g, '?$1'));
    const storage = createSqlStorage({
      // Answer in the shape `pg` uses.
      query: async (sql, params) => ({ rows: await db.query(sql, params) }),
      dialect: 'postgres',
      tablePrefix: 'cms_',
      ...limits,
    });
    await storage.ensureSchema();
    expect(db.log.some((sql) => sql.includes('?'))).toBe(false);
    return { storage, cleanup: () => db.close() };
  });

  // MySQL DDL does not run on SQLite, so the tables come from the sqlite schema; the
  // statements the mysql dialect sends afterwards are the ones under test.
  runStorageConformance('sql (mysql dialect statements, run on node:sqlite)', async (limits) => {
    const db = sqliteQuery();
    for (const statement of getSqlSchema('sqlite')) await db.query(statement, []);
    return { storage: createSqlStorage({ query: db.query, dialect: 'mysql', ...limits }), cleanup: () => db.close() };
  });
}

describe('page keys', () => {
  it('accepts ordinary keys and explains what is wrong with the others', () => {
    for (const key of ['home', '/', '/about/team', 'blog/2024/post-1', 'a.b', '.well-known/x', 'ünï']) {
      expect(getKeyProblem(key)).toBeNull();
    }
    expect(getKeyProblem('')).toMatch(/missing/);
    expect(getKeyProblem(undefined)).toMatch(/missing/);
    expect(getKeyProblem(null)).toMatch(/missing/);
    expect(getKeyProblem(42)).toMatch(/missing/);
    expect(getKeyProblem('x'.repeat(201))).toMatch(/longer/);
    expect(getKeyProblem('a\tb')).toMatch(/control/);
    expect(getKeyProblem('a\u007fb')).toMatch(/control/);
    expect(getKeyProblem('a\\b')).toMatch(/backslash/);
    expect(getKeyProblem('..')).toMatch(/"\.\."/);
    expect(getKeyProblem('a/../b')).toMatch(/"\.\."/);
    expect(getKeyProblem('a/..')).toMatch(/"\.\."/);
    expect(getKeyProblem('a..b/c...')).toBeNull();
  });
});

describe('file storage on disk', () => {
  let dir = '';
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });
  const setup = async () => {
    dir = await mkdtemp(join(tmpdir(), 'loom-file-'));
    return createFileStorage({ dir });
  };

  it('encodes keys into single, portable folder names', () => {
    const names = ['/', 'home', 'Home', 'a/b', 'a\\b', 'con', 'x.', '..', 'ünï', 'a b', 'k'.repeat(200), '页'.repeat(200)].map(encodeKeyForPath);
    for (const name of names) {
      expect(name).toMatch(/^[kh]_[a-z0-9_~-]*$/);
      expect(name.length).toBeLessThanOrEqual(130);
    }
    expect(new Set(names).size).toBe(names.length);
    expect(encodeKeyForPath('Home')).not.toBe(encodeKeyForPath('home').toUpperCase());
    expect(encodeKeyForPath('Home').toLowerCase()).not.toBe(encodeKeyForPath('home').toLowerCase());
    expect(encodeKeyForPath('a/b')).toBe('k_a~2fb');
  });

  it('writes one folder per page with draft, published and revisions, and leaves no temp files', async () => {
    const storage = await setup();
    await storage.saveDraft('blog/first post', makeDoc('blog/first post'));
    await storage.saveDraft('blog/first post', makeDoc('blog/first post'));
    await storage.publish('blog/first post');

    expect(await readdir(dir)).toEqual(['k_blog~2ffirst~20post']);
    const page = join(dir, 'k_blog~2ffirst~20post');
    expect((await readdir(page)).sort()).toEqual(['draft.json', 'published.json', 'revisions']);
    expect(await readdir(join(page, 'revisions'))).toHaveLength(3);
    expect(JSON.parse(await readFile(join(page, 'draft.json'), 'utf8'))).toMatchObject({ key: 'blog/first post', version: 2 });

    const everything = await readdir(dir, { recursive: true });
    expect(everything.filter((name) => String(name).endsWith('.tmp'))).toEqual([]);
  });

  it('never writes outside its folder', async () => {
    const outer = await mkdtemp(join(tmpdir(), 'loom-outer-'));
    dir = outer;
    const storage = createFileStorage({ dir: join(outer, 'inner', 'pages') });
    const keys = ['....//....//x', 'C:/Windows/x', '/etc/passwd', '%2e%2e/%2e%2e/x', '~/x', 'a/./b', 'nul', 'aux.txt', 'x'.repeat(200)];
    for (const key of keys) await storage.saveDraft(key, makeDoc(key));
    expect(await readdir(outer)).toEqual(['inner']);
    expect(await readdir(join(outer, 'inner'))).toEqual(['pages']);
    expect(await readdir(join(outer, 'inner', 'pages'))).toHaveLength(keys.length);
    expect((await storage.listDocuments()).map((d) => d.key).sort()).toEqual([...keys].sort());
  });

  it('falls back to the published copy when there is no draft', async () => {
    const storage = await setup();
    await storage.saveDraft('p', makeDoc('p', 'Page', 'live'));
    const published = await storage.publish('p');
    await unlink(join(dir, encodeKeyForPath('p'), 'draft.json'));

    expect(await storage.getDocument('p', 'draft')).toEqual(published);
    expect(await storage.listDocuments()).toMatchObject([{ key: 'p', hasUnpublishedChanges: false }]);
    // The next save continues from the published version.
    expect((await storage.saveDraft('p', makeDoc('p'), { baseVersion: 1 })).version).toBe(2);
  });

  it('survives many overlapping writes to one page', async () => {
    const storage = await setup();
    const saves = await Promise.all(Array.from({ length: 25 }, (_, i) => storage.saveDraft('p', makeDoc('p', 'Page', `n${i}`))));
    expect(saves.map((s) => s.version).sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect((await storage.getDocument('p', 'draft'))?.version).toBe(25);
    expect(await storage.listRevisions('p')).toHaveLength(20);
  });

  it('requires a folder', () => {
    expect(() => createFileStorage({ dir: '' })).toThrow(/dir/);
  });
});

describe('SQL storage', () => {
  it('has a schema for each dialect', () => {
    for (const dialect of ['postgres', 'mysql', 'sqlite'] as const) {
      const schema = getSqlSchema(dialect);
      expect(schema.length).toBeGreaterThanOrEqual(2);
      expect(schema[0]).toContain('CREATE TABLE IF NOT EXISTS loom_documents');
      expect(schema[1]).toContain('CREATE TABLE IF NOT EXISTS loom_revisions');
      expect(schema.join('\n')).toContain('loom_revisions_doc');
    }
    const mysql = getSqlSchema('mysql', { tablePrefix: 'app_' }).join('\n');
    expect(mysql).toContain('app_documents');
    expect(mysql).toContain('utf8mb4_bin');
    expect(mysql).toContain('LONGTEXT');
    expect(mysql).not.toContain('CREATE INDEX');
  });

  it('refuses table prefixes and dialects that could change the statements', () => {
    const query = async () => [];
    expect(() => getSqlSchema('sqlite', { tablePrefix: 'x; DROP TABLE users; --' })).toThrow(/tablePrefix/);
    expect(() => createSqlStorage({ query, dialect: 'sqlite', tablePrefix: 'a b' })).toThrow(/tablePrefix/);
    expect(() => createSqlStorage({ query, dialect: 'oracle' as never })).toThrow(/dialect/);
    expect(() => createSqlStorage({ query: undefined as never, dialect: 'sqlite' })).toThrow(/query/);
  });

  it('sends values as parameters, never inside the statement', async () => {
    const seen: Array<{ sql: string; params: unknown[] }> = [];
    const storage = createSqlStorage({
      dialect: 'postgres',
      query: async (sql, params) => {
        seen.push({ sql, params });
        return [];
      },
    });
    const key = "x'; DROP TABLE loom_documents; --";
    await storage.getDocument(key, 'draft');
    await storage.listRevisions(key);
    await storage.deleteDocument(key);
    await expect(storage.restoreRevision(key, "' OR 1=1 --")).rejects.toMatchObject({ code: 'not_found' });
    expect(seen.length).toBeGreaterThanOrEqual(5);
    for (const { sql, params } of seen) {
      expect(sql).not.toContain('DROP');
      expect(sql).not.toContain('OR 1=1');
      expect(sql).toMatch(/\$1/);
      expect(params.length).toBe((sql.match(/\$\d+/g) ?? []).length);
    }
  });

  it.skipIf(!hasSqlite)('reports a conflict when another process wrote in between', async () => {
    const db = sqliteQuery();
    const first = createSqlStorage({ query: db.query, dialect: 'sqlite' });
    const second = createSqlStorage({ query: db.query, dialect: 'sqlite' });
    await first.ensureSchema();
    const created = await Promise.allSettled([
      first.saveDraft('p', makeDoc('p', 'Page', 'a'), { baseVersion: 0 }),
      second.saveDraft('p', makeDoc('p', 'Page', 'b'), { baseVersion: 0 }),
    ]);
    expect(created.filter((r) => r.status === 'fulfilled')).toHaveLength(1);

    // Without baseVersion both writes go through, one after the other.
    const both = await Promise.all([first.saveDraft('p', makeDoc('p')), second.saveDraft('p', makeDoc('p'))]);
    expect(both.map((s) => s.version).sort()).toEqual([2, 3]);
    expect((await first.getDocument('p', 'draft'))?.version).toBe(3);
    expect(await second.listRevisions('p')).toHaveLength(3);
    db.close();
  });

  it.skipIf(!hasSqlite)('surfaces database errors instead of hiding them', async () => {
    const db = sqliteQuery();
    const storage = createSqlStorage({ query: db.query, dialect: 'sqlite' });
    // No schema yet.
    await expect(storage.saveDraft('p', makeDoc('p'))).rejects.toThrow(/no such table/);
    db.close();
  });
});
