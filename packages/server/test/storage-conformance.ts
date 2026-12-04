import { afterEach, describe, expect, it } from 'vitest';
import type { RevisionLimits, StorageAdapter } from '../src/index';
import { makeDoc } from './helpers';

export interface StorageUnderTest {
  storage: StorageAdapter;
  cleanup?: () => void | Promise<void>;
}

/**
 * The behaviour every storage must have. Run it against a custom
 * `StorageAdapter` the same way the built-in ones are run in storage.test.ts.
 */
export function runStorageConformance(name: string, create: (limits?: RevisionLimits) => Promise<StorageUnderTest>): void {
  describe(`storage conformance: ${name}`, () => {
    const open: StorageUnderTest[] = [];
    const make = async (limits?: RevisionLimits) => {
      const under = await create(limits);
      open.push(under);
      return under.storage;
    };
    afterEach(async () => {
      for (const under of open.splice(0)) await under.cleanup?.();
    });

    it('has nothing to begin with', async () => {
      const storage = await make();
      expect(await storage.getDocument('home', 'draft')).toBeNull();
      expect(await storage.getDocument('home', 'published')).toBeNull();
      expect(await storage.listDocuments()).toEqual([]);
      expect(await storage.listRevisions('home')).toEqual([]);
    });

    it('saves a first draft as version 1 and does not publish it', async () => {
      const storage = await make();
      const saved = await storage.saveDraft('home', makeDoc('home', 'Home'));
      expect(saved.stage).toBe('draft');
      expect(saved.version).toBe(1);
      expect(saved.document.title).toBe('Home');
      expect(saved.publishedAt).toBeUndefined();
      expect(Number.isNaN(Date.parse(saved.updatedAt))).toBe(false);

      expect(await storage.getDocument('home', 'published')).toBeNull();
      expect(await storage.getDocument('home', 'draft')).toEqual(saved);
      expect(await storage.listDocuments()).toEqual([
        { key: 'home', title: 'Home', updatedAt: saved.updatedAt, hasUnpublishedChanges: true },
      ]);
    });

    it('stores the key it was asked to save under, whatever the document says', async () => {
      const storage = await make();
      const saved = await storage.saveDraft('real', makeDoc('other'));
      expect(saved.document.key).toBe('real');
      expect((await storage.getDocument('real', 'draft'))?.document.key).toBe('real');
      expect(await storage.getDocument('other', 'draft')).toBeNull();
    });

    it('increments the version on every save', async () => {
      const storage = await make();
      expect((await storage.saveDraft('p', makeDoc('p'))).version).toBe(1);
      expect((await storage.saveDraft('p', makeDoc('p'))).version).toBe(2);
      expect((await storage.saveDraft('p', makeDoc('p'), { baseVersion: 2 })).version).toBe(3);
      expect((await storage.getDocument('p', 'draft'))?.version).toBe(3);
    });

    it('rejects a save with a stale baseVersion and writes nothing', async () => {
      const storage = await make();
      await storage.saveDraft('p', makeDoc('p', 'Page', 'one'));
      await storage.saveDraft('p', makeDoc('p', 'Page', 'two'));
      await expect(storage.saveDraft('p', makeDoc('p', 'Page', 'late'), { baseVersion: 1 })).rejects.toMatchObject({
        name: 'LoomError',
        code: 'conflict',
        status: 409,
      });
      const current = await storage.getDocument('p', 'draft');
      expect(current?.version).toBe(2);
      expect(current?.document.root[0]?.props.text).toBe('two');
      expect(await storage.listRevisions('p')).toHaveLength(2);
    });

    it('treats a missing page as version 0 for baseVersion', async () => {
      const storage = await make();
      await expect(storage.saveDraft('new', makeDoc('new'), { baseVersion: 3 })).rejects.toMatchObject({ code: 'conflict' });
      expect(await storage.getDocument('new', 'draft')).toBeNull();
      expect((await storage.saveDraft('new', makeDoc('new'), { baseVersion: 0 })).version).toBe(1);
    });

    it('lets exactly one of several simultaneous saves from the same version through', async () => {
      const storage = await make();
      await storage.saveDraft('p', makeDoc('p'));
      const results = await Promise.allSettled(
        [1, 2, 3, 4].map((n) => storage.saveDraft('p', makeDoc('p', 'Page', `writer ${n}`), { baseVersion: 1 })),
      );
      const won = results.filter((r) => r.status === 'fulfilled');
      expect(won).toHaveLength(1);
      for (const result of results) {
        if (result.status === 'rejected') expect(result.reason).toMatchObject({ code: 'conflict' });
      }
      expect((await storage.getDocument('p', 'draft'))?.version).toBe(2);
    });

    it('publishes a copy of the draft and tracks unpublished changes', async () => {
      const storage = await make();
      await storage.saveDraft('p', makeDoc('p', 'Page', 'first'));
      const draft = await storage.saveDraft('p', makeDoc('p', 'Page', 'second'));

      const published = await storage.publish('p');
      expect(published.stage).toBe('published');
      expect(published.version).toBe(2);
      expect(published.document).toEqual(draft.document);
      expect(published.publishedAt).toBeTruthy();
      expect(await storage.getDocument('p', 'published')).toEqual(published);

      let [summary] = await storage.listDocuments();
      expect(summary).toMatchObject({ key: 'p', hasUnpublishedChanges: false, publishedAt: published.publishedAt });

      const afterPublish = await storage.getDocument('p', 'draft');
      expect(afterPublish).toMatchObject({ stage: 'draft', version: 2, publishedAt: published.publishedAt });

      await storage.saveDraft('p', makeDoc('p', 'Page', 'third'));
      [summary] = await storage.listDocuments();
      expect(summary?.hasUnpublishedChanges).toBe(true);
      expect((await storage.getDocument('p', 'published'))?.document.root[0]?.props.text).toBe('second');
      expect((await storage.getDocument('p', 'draft'))?.document.root[0]?.props.text).toBe('third');

      const again = await storage.publish('p');
      expect(again.version).toBe(3);
      [summary] = await storage.listDocuments();
      expect(summary?.hasUnpublishedChanges).toBe(false);
    });

    it('refuses to publish a page that does not exist', async () => {
      const storage = await make();
      await expect(storage.publish('nope')).rejects.toMatchObject({ code: 'not_found', status: 404 });
    });

    it('records revisions, newest first, with their author', async () => {
      const storage = await make();
      await storage.saveDraft('p', makeDoc('p'), { author: 'ada' });
      await storage.saveDraft('p', makeDoc('p'));
      await storage.publish('p', { author: 'grace' });

      const revisions = await storage.listRevisions('p');
      expect(revisions.map((r) => r.kind)).toEqual(['publish', 'draft', 'draft']);
      expect(revisions.map((r) => r.author)).toEqual(['grace', undefined, 'ada']);
      expect(new Set(revisions.map((r) => r.id)).size).toBe(3);
      for (const revision of revisions) {
        expect(revision.id).toMatch(/^[A-Za-z0-9_-]+$/);
        expect(Number.isNaN(Date.parse(revision.createdAt))).toBe(false);
      }
      expect(await storage.listRevisions('other')).toEqual([]);
    });

    it('keeps only the configured number of draft revisions', async () => {
      const storage = await make({ maxDraftRevisions: 3, maxPublishRevisions: 2 });
      for (let i = 1; i <= 4; i++) await storage.saveDraft('p', makeDoc('p', 'Page', `v${i}`));
      await storage.publish('p');
      for (let i = 5; i <= 6; i++) await storage.saveDraft('p', makeDoc('p', 'Page', `v${i}`));
      await storage.publish('p');
      await storage.publish('p');

      const revisions = await storage.listRevisions('p');
      expect(revisions.filter((r) => r.kind === 'draft')).toHaveLength(3);
      expect(revisions.filter((r) => r.kind === 'publish')).toHaveLength(2);

      // The oldest draft revision that is left is v4.
      const oldest = revisions.filter((r) => r.kind === 'draft').pop()!;
      const restored = await storage.restoreRevision('p', oldest.id);
      expect(restored.document.root[0]?.props.text).toBe('v4');
    });

    it('keeps no draft revisions when the limit is 0', async () => {
      const storage = await make({ maxDraftRevisions: 0 });
      await storage.saveDraft('p', makeDoc('p'));
      await storage.saveDraft('p', makeDoc('p'));
      await storage.publish('p');
      expect((await storage.listRevisions('p')).map((r) => r.kind)).toEqual(['publish']);
    });

    it('restores a revision as a new draft', async () => {
      const storage = await make();
      await storage.saveDraft('p', makeDoc('p', 'Page', 'one'));
      await storage.saveDraft('p', makeDoc('p', 'Page', 'two'));
      await storage.publish('p');
      const first = (await storage.listRevisions('p')).pop()!;

      const restored = await storage.restoreRevision('p', first.id, { author: 'ada' });
      expect(restored.stage).toBe('draft');
      expect(restored.version).toBe(3);
      expect(restored.document.root[0]?.props.text).toBe('one');
      expect((await storage.getDocument('p', 'draft'))?.document.root[0]?.props.text).toBe('one');
      // Published is untouched until the next publish.
      expect((await storage.getDocument('p', 'published'))?.document.root[0]?.props.text).toBe('two');
      expect((await storage.listDocuments())[0]?.hasUnpublishedChanges).toBe(true);
      expect((await storage.listRevisions('p'))[0]).toMatchObject({ kind: 'draft', author: 'ada' });
    });

    it('answers not_found for revisions that do not exist, belong to another page or are not ids', async () => {
      const storage = await make();
      await storage.saveDraft('a', makeDoc('a'));
      await storage.saveDraft('b', makeDoc('b'));
      const [ofA] = await storage.listRevisions('a');
      for (const id of ['0000000001-d-0000000000000000', '../draft', '..\\..\\draft', '', 'x'.repeat(500)]) {
        await expect(storage.restoreRevision('a', id)).rejects.toMatchObject({ code: 'not_found' });
      }
      await expect(storage.restoreRevision('b', ofA!.id)).rejects.toMatchObject({ code: 'not_found' });
      await expect(storage.restoreRevision('missing', ofA!.id)).rejects.toMatchObject({ code: 'not_found' });
    });

    it('deletes the draft, the published copy and the revisions', async () => {
      const storage = await make();
      await storage.saveDraft('p', makeDoc('p'));
      await storage.publish('p');
      await storage.saveDraft('keep', makeDoc('keep'));

      await storage.deleteDocument('p');
      expect(await storage.getDocument('p', 'draft')).toBeNull();
      expect(await storage.getDocument('p', 'published')).toBeNull();
      expect(await storage.listRevisions('p')).toEqual([]);
      expect((await storage.listDocuments()).map((d) => d.key)).toEqual(['keep']);

      // Deleting again is fine, and the page starts over afterwards.
      await storage.deleteDocument('p');
      await storage.deleteDocument('never-existed');
      expect((await storage.saveDraft('p', makeDoc('p'))).version).toBe(1);
      expect(await storage.listRevisions('p')).toHaveLength(1);
    });

    it('keeps pages with awkward keys apart', async () => {
      const storage = await make();
      const keys = [
        '/',
        'home',
        'Home',
        'blog/2024/hello world',
        'blog/2024',
        'con',
        'NUL',
        'a.b',
        'a b?c*d:e|f<g>h"i',
        'trailing.',
        '.hidden',
        'ünï/çödé/页面',
        'k'.repeat(200),
        `${'k'.repeat(199)}x`,
      ];
      for (const key of keys) await storage.saveDraft(key, makeDoc(key, `Title of ${key}`));
      for (const key of keys) {
        const stored = await storage.getDocument(key, 'draft');
        expect(stored?.document.key).toBe(key);
        expect(stored?.document.title).toBe(`Title of ${key}`);
        expect(stored?.version).toBe(1);
      }
      expect((await storage.listDocuments()).map((d) => d.key).sort()).toEqual([...keys].sort());

      await storage.deleteDocument('Home');
      expect(await storage.getDocument('Home', 'draft')).toBeNull();
      expect(await storage.getDocument('home', 'draft')).not.toBeNull();
    });

    it('rejects keys that are not acceptable', async () => {
      const storage = await make();
      const bad = ['', '..', '../outside', 'a/../../b', 'a\\b', 'a\u0000b', 'line\nbreak', 'x'.repeat(201), ' padded '];
      for (const key of bad) {
        await expect(storage.saveDraft(key, makeDoc('x'))).rejects.toMatchObject({ code: 'invalid', status: 400 });
        await expect(storage.getDocument(key, 'draft')).rejects.toMatchObject({ code: 'invalid' });
        await expect(storage.publish(key)).rejects.toMatchObject({ code: 'invalid' });
        await expect(storage.deleteDocument(key)).rejects.toMatchObject({ code: 'invalid' });
        await expect(storage.listRevisions(key)).rejects.toMatchObject({ code: 'invalid' });
        await expect(storage.restoreRevision(key, 'x')).rejects.toMatchObject({ code: 'invalid' });
      }
      expect(await storage.listDocuments()).toEqual([]);
    });

    it('hands out copies', async () => {
      const storage = await make();
      const input = makeDoc('p', 'Page', 'stored');
      const saved = await storage.saveDraft('p', input);
      input.root[0]!.props.text = 'changed input';
      saved.document.root[0]!.props.text = 'changed result';
      const read = await storage.getDocument('p', 'draft');
      expect(read?.document.root[0]?.props.text).toBe('stored');
      read!.document.root[0]!.props.text = 'changed read';
      expect((await storage.getDocument('p', 'draft'))?.document.root[0]?.props.text).toBe('stored');
    });

    it('keeps the document intact, including unusual values', async () => {
      const storage = await make();
      const document = makeDoc('p');
      document.root[0]!.props = { text: 'quote \' " ; -- \\   😀 <script>', n: 1.5, flag: false, nothing: null, list: [1, [2]] };
      document.regions = { main: [{ id: 'r1', type: 'text', props: {}, children: [] }] };
      document.settings = { title: 'From settings', customCss: 'a{b:c}' };
      delete document.title;
      await storage.saveDraft('p', document);
      expect((await storage.getDocument('p', 'draft'))?.document).toEqual(document);
      expect((await storage.listDocuments())[0]?.title).toBe('From settings');
    });
  });
}
