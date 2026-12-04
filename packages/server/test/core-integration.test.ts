import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHttpDataSource, normalizeDocument } from '@mimicak/pageloom-core';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryAssetStore, createMemoryStorage, createLoomHandler, toExpress } from '../src/index';
import { makeDoc, samples } from './helpers';

// Disk and network tests share the machine with other work; the default 5 s is too tight.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

/** These tests need the real core; while it was still a set of placeholders they were skipped. */
const coreReady = (() => {
  try {
    normalizeDocument({}, 'probe');
    return true;
  } catch (error) {
    return !(error instanceof Error && /not implemented/i.test(error.message));
  }
})();

const servers: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});

async function start() {
  const handler = createLoomHandler({
    storage: createMemoryStorage(),
    assets: createMemoryAssetStore({ publicUrl: '/api/loom/assets/file' }),
    authorize: (request) => (request.headers.get('authorization') === 'Bearer t' ? true : 'unauthenticated'),
    getAuthor: () => 'ada',
  });
  const app = express();
  app.use('/api/loom', toExpress(handler));
  const server = createServer(app);
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { origin, handler };
}

describe.skipIf(!coreReady)('with the real @mimicak/pageloom-core', () => {
  it('normalises what it stores and rejects documents core calls invalid', async () => {
    const { handler } = await start();
    const put = async (document: unknown) => {
      const response = await handler(
        new Request('http://x/document?key=p', {
          method: 'PUT',
          headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
          body: JSON.stringify({ document }),
        }),
      );
      return { status: response.status, body: (await response.json()) as any };
    };

    // Missing fields are filled in rather than refused.
    const sparse = await put({ root: [{ id: 'a', type: 'heading', props: {} }] });
    expect(sparse.status).toBe(200);
    expect(sparse.body.document).toMatchObject({ key: 'p', schemaVersion: expect.any(Number), regions: {}, overrides: {}, settings: {} });

    // Unknown widget types are the host's business, not an error.
    expect((await put({ ...makeDoc('p'), root: [{ id: 'a', type: 'app/whatever', props: {} }] })).status).toBe(200);

    // Whatever core does with malformed nodes (repair or report), nothing malformed is stored.
    const malformed = [
      [{ id: 'a', type: 'text', props: {} }, { id: 'a', type: 'text', props: {} }],
      [{ id: 'a', props: {} }],
      [42],
      [{ id: 'a', type: 'text', props: {}, children: 'x' }],
    ];
    for (const root of malformed) {
      const result = await put({ ...makeDoc('p'), root });
      expect([200, 400]).toContain(result.status);
      if (result.status === 400) {
        expect(result.body.error.code).toBe('invalid');
        continue;
      }
      const nodes = result.body.document.root as Array<{ id: string }>;
      for (const node of nodes) {
        expect(node).toMatchObject({ id: expect.any(String), type: expect.any(String), props: expect.any(Object) });
      }
      expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);
    }
  });

  it('serves createHttpDataSource end to end', async () => {
    const { origin } = await start();
    const editor = createHttpDataSource({ baseUrl: `${origin}/api/loom`, headers: () => ({ authorization: 'Bearer t' }) });
    const visitor = createHttpDataSource(`${origin}/api/loom/`);

    expect(await editor.getDocument('blog/post 1', 'draft')).toBeNull();
    const saved = await editor.saveDraft('blog/post 1', makeDoc('blog/post 1', 'Post', 'one'));
    expect(saved).toMatchObject({ stage: 'draft', version: 1 });
    const second = await editor.saveDraft('blog/post 1', makeDoc('blog/post 1', 'Post', 'two'), { baseVersion: 1 });
    expect(second.version).toBe(2);
    await expect(editor.saveDraft('blog/post 1', makeDoc('blog/post 1'), { baseVersion: 1 })).rejects.toMatchObject({
      code: 'conflict',
      status: 409,
    });

    expect(await visitor.getDocument('blog/post 1')).toBeNull();
    await expect(visitor.getDocument('blog/post 1', 'draft')).rejects.toMatchObject({ code: 'unauthorized', status: 401 });
    await expect(visitor.saveDraft('blog/post 1', makeDoc('blog/post 1'))).rejects.toMatchObject({ code: 'unauthorized' });
    await expect(visitor.listDocuments()).rejects.toMatchObject({ code: 'unauthorized' });

    const published = await editor.publish('blog/post 1');
    expect(published).toMatchObject({ stage: 'published', version: 2 });
    expect((await visitor.getDocument('blog/post 1'))?.document.root[0]?.props.text).toBe('two');
    expect(await editor.listDocuments()).toMatchObject([{ key: 'blog/post 1', title: 'Post', hasUnpublishedChanges: false }]);

    const revisions = await editor.listRevisions('blog/post 1');
    expect(revisions.map((r) => [r.kind, r.author])).toEqual([
      ['publish', 'ada'],
      ['draft', 'ada'],
      ['draft', 'ada'],
    ]);
    const restored = await editor.restoreRevision('blog/post 1', revisions[2]!.id);
    expect(restored.version).toBe(3);
    expect(restored.document.root[0]?.props.text).toBe('one');
    await expect(editor.restoreRevision('blog/post 1', 'nope')).rejects.toMatchObject({ code: 'not_found' });
    await expect(editor.getDocument('../etc')).rejects.toMatchObject({ code: 'invalid', status: 400 });

    const asset = await editor.uploadAsset(new Blob([samples.jpeg as BlobPart], { type: 'image/jpeg' }), 'Team Photo.jpeg');
    expect(asset).toMatchObject({ name: 'Team-Photo.jpg', mime: 'image/jpeg', width: 4, height: 5 });
    expect(await editor.listAssets()).toEqual([asset]);
    const file = await fetch(`${origin}${asset.url}`);
    expect(file.headers.get('content-type')).toBe('image/jpeg');
    await expect(editor.uploadAsset(new Blob([samples.html as BlobPart], { type: 'image/png' }), 'x.png')).rejects.toMatchObject({
      code: 'unsupported',
      status: 415,
    });
    await expect(visitor.uploadAsset(new Blob([samples.png as BlobPart]), 'x.png')).rejects.toMatchObject({ code: 'unauthorized' });
    await editor.deleteAsset(asset.id);
    expect(await editor.listAssets()).toEqual([]);

    await editor.deleteDocument('blog/post 1');
    expect(await visitor.getDocument('blog/post 1')).toBeNull();
    expect(await editor.listDocuments()).toEqual([]);
  });
});
