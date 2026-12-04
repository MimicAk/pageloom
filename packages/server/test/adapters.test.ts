import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createFileAssetStore,
  createFileStorage,
  createMemoryAssetStore,
  createMemoryStorage,
  createLoomHandler,
  toExpress,
  toNodeListener,
} from '../src/index';
import type { LoomHandlerOptions } from '../src/index';
import { makeDoc, samples } from './helpers';

// Disk and network tests share the machine with other work; the default 5 s is too tight.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const servers: Server[] = [];
const folders: string[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true });
});

async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const authorize: LoomHandlerOptions['authorize'] = (request) =>
  request.headers.get('authorization') === 'Bearer editor-token' ? true : 'unauthenticated';

const admin = { authorization: 'Bearer editor-token' };
const jsonHeaders = { ...admin, 'content-type': 'application/json' };

describe.each([
  { name: 'no body parser', withParser: false },
  { name: 'express.json() in front', withParser: true },
])('Express over real HTTP ($name)', ({ withParser }) => {
  async function start(overrides: Partial<LoomHandlerOptions> = {}) {
    const dir = await mkdtemp(join(tmpdir(), 'loom-express-'));
    folders.push(dir);
    const handler = createLoomHandler({
      storage: createFileStorage({ dir: join(dir, 'pages') }),
      assets: createFileAssetStore({ dir: join(dir, 'uploads'), publicUrl: '/api/loom/assets/file' }),
      authorize,
      ...overrides,
    });
    const app = express();
    app.disable('x-powered-by');
    if (withParser) app.use(express.json({ limit: '5mb' }));
    app.use('/api/loom', toExpress(handler));
    app.get('/other', (_req, res) => {
      res.send('host route');
    });
    const origin = await listen(createServer(app));
    return { api: `${origin}/api/loom`, origin, dir };
  }

  it('runs a page through save, conflict, publish, revisions and delete', async () => {
    const { api, origin } = await start();
    const url = `${api}/document?key=${encodeURIComponent('blog/first post')}`;

    const saved = await fetch(url, { method: 'PUT', headers: jsonHeaders, body: JSON.stringify({ document: makeDoc('blog/first post', 'First', 'one') }) });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ stage: 'draft', version: 1, document: { key: 'blog/first post', title: 'First' } });

    const second = await fetch(url, { method: 'PUT', headers: jsonHeaders, body: JSON.stringify({ document: makeDoc('blog/first post', 'First', 'two'), baseVersion: 1 }) });
    expect((await second.json()).version).toBe(2);

    const stale = await fetch(url, { method: 'PUT', headers: jsonHeaders, body: JSON.stringify({ document: makeDoc('blog/first post'), baseVersion: 1 }) });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: { code: 'conflict', message: expect.any(String) } });

    expect((await fetch(url)).status).toBe(404);
    expect((await fetch(`${url}&stage=draft`)).status).toBe(401);
    expect((await fetch(`${url}&stage=draft`, { headers: admin })).status).toBe(200);

    const published = await fetch(`${api}/document/publish?key=blog/first%20post`, { method: 'POST', headers: admin });
    expect(published.status).toBe(200);

    const live = await fetch(url);
    expect(live.status).toBe(200);
    expect(live.headers.get('content-type')).toContain('application/json');
    expect(live.headers.get('x-powered-by')).toBeNull();
    const liveBody = await live.json();
    expect(liveBody).toMatchObject({ stage: 'published', version: 2 });
    expect(liveBody.document.root[0].props.text).toBe('two');

    const list = await (await fetch(`${api}/documents`, { headers: admin })).json();
    expect(list.items).toMatchObject([{ key: 'blog/first post', hasUnpublishedChanges: false }]);

    const revisions = await (await fetch(`${api}/revisions?key=blog/first%20post`, { headers: admin })).json();
    expect(revisions.items.map((r: { kind: string }) => r.kind)).toEqual(['publish', 'draft', 'draft']);
    const restored = await fetch(`${api}/revisions/restore?key=blog/first%20post&id=${revisions.items[2].id}`, { method: 'POST', headers: admin });
    expect(await restored.json()).toMatchObject({ stage: 'draft', version: 3 });

    expect((await fetch(url, { method: 'DELETE' })).status).toBe(401);
    const removed = await fetch(url, { method: 'DELETE', headers: admin });
    expect(removed.status).toBe(204);
    expect(await removed.text()).toBe('');
    expect((await fetch(url)).status).toBe(404);

    // The rest of the host app is untouched.
    expect(await (await fetch(`${origin}/other`)).text()).toBe('host route');
  });

  it('uploads, serves and deletes a file', async () => {
    const { api, origin, dir } = await start();
    const form = new FormData();
    form.append('file', new Blob([samples.png as BlobPart], { type: 'text/html' }), '../../Hero Image.html');

    expect((await fetch(`${api}/assets`, { method: 'POST', body: form })).status).toBe(401);

    const created = await fetch(`${api}/assets`, { method: 'POST', headers: admin, body: form });
    expect(created.status).toBe(201);
    const record = await created.json();
    expect(record).toMatchObject({ name: 'Hero-Image.png', mime: 'image/png', size: samples.png.byteLength, width: 3, height: 2 });
    expect(record.url).toBe(`/api/loom/assets/file/${record.id}/Hero-Image.png`);

    // On disk the upload lives under its generated id, never under the name it came with.
    expect(await readdir(join(dir, 'uploads'))).toEqual([record.id]);
    expect((await readdir(join(dir, 'uploads', record.id))).sort()).toEqual(['data', 'meta.json']);
    expect(await readdir(dir)).toEqual(expect.arrayContaining(['uploads']));
    expect((await readdir(dir)).every((name) => name === 'uploads' || name === 'pages')).toBe(true);

    const file = await fetch(`${origin}${record.url}`);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('image/png');
    expect(file.headers.get('x-content-type-options')).toBe('nosniff');
    expect(file.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(file.headers.get('content-length')).toBe(String(samples.png.byteLength));
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(samples.png);

    const listed = await (await fetch(`${api}/assets`, { headers: admin })).json();
    expect(listed.items).toEqual([record]);

    const script = new FormData();
    script.append('file', new Blob([samples.html as BlobPart], { type: 'image/png' }), 'innocent.png');
    const refused = await fetch(`${api}/assets`, { method: 'POST', headers: admin, body: script });
    expect(refused.status).toBe(415);
    expect((await refused.json()).error.code).toBe('unsupported');

    expect((await fetch(`${api}/assets?id=${record.id}`, { method: 'DELETE', headers: admin })).status).toBe(204);
    expect((await fetch(`${origin}${record.url}`)).status).toBe(404);
    expect(await readdir(join(dir, 'uploads'))).toEqual([]);
  });

  it('cannot be talked into reading files outside the upload folder', async () => {
    const { api, dir } = await start();
    await writeFile(join(dir, 'secret.txt'), 'TOP SECRET');
    await writeFile(join(dir, 'uploads-meta.json'), '{}');
    const form = new FormData();
    form.append('file', new Blob([samples.gif as BlobPart]), 'a.gif');
    const record = await (await fetch(`${api}/assets`, { method: 'POST', headers: admin, body: form })).json();

    const paths = [
      '/assets/file/../secret.txt',
      '/assets/file/..%2Fsecret.txt/a.gif',
      '/assets/file/..%5Csecret.txt/a.gif',
      '/assets/file/%2e%2e%2f%2e%2e%2fsecret.txt/x',
      `/assets/file/${record.id}/..%2F..%2Fsecret.txt`,
      `/assets/file/${record.id}/meta.json`,
      `/assets/file/${record.id}/data`,
      `/assets/file/${record.id}%2F..%2F..%2Fsecret.txt/a.gif`,
      '/assets/file/..%2F..%2Fpages/a.gif',
    ];
    for (const path of paths) {
      const response = await fetch(`${api}${path}`);
      const text = await response.text();
      expect(response.status).toBe(404);
      expect(text).not.toContain('TOP SECRET');
      expect(text).not.toContain(dir);
    }
    expect((await fetch(`${api}/assets/file/${record.id}/a.gif`)).status).toBe(200);
  });

  it('refuses oversize bodies and still answers', async () => {
    const { api } = await start({ maxDocumentBytes: 4000, maxAssetBytes: 2000 });
    const big = JSON.stringify({ document: makeDoc('p', 'Page', 'x'.repeat(20_000)) });
    const tooBig = await fetch(`${api}/document?key=p`, { method: 'PUT', headers: jsonHeaders, body: big });
    expect(tooBig.status).toBe(413);
    expect((await tooBig.json()).error.code).toBe('too_large');

    // Chunked, so the server only finds out while reading.
    const encoder = new TextEncoder();
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 40) controller.enqueue(encoder.encode(sent === 1 ? `{"document":{"pad":"${'x'.repeat(1000)}` : 'x'.repeat(1000)));
        else {
          controller.enqueue(encoder.encode('"}}'));
          controller.close();
        }
      },
    });
    const chunked = await fetch(`${api}/document?key=p`, { method: 'PUT', headers: jsonHeaders, body: stream, duplex: 'half' } as RequestInit);
    expect(chunked.status).toBe(413);

    const file = new Uint8Array(300_000);
    file.set(samples.png);
    const form = new FormData();
    form.append('file', new Blob([file as BlobPart]), 'big.png');
    const upload = await fetch(`${api}/assets`, { method: 'POST', headers: admin, body: form });
    expect(upload.status).toBe(413);

    // The server is still healthy afterwards.
    const ok = await fetch(`${api}/document?key=p`, { method: 'PUT', headers: jsonHeaders, body: JSON.stringify({ document: makeDoc('p') }) });
    expect(ok.status).toBe(200);
    expect((await fetch(`${api}/document?key=p&stage=draft`, { headers: admin })).status).toBe(200);
  });

  it('answers malformed requests with the error shape', async () => {
    const { api } = await start();
    const badKey = await fetch(`${api}/document?key=..%2F..%2Fetc`, { headers: admin });
    expect(badKey.status).toBe(400);
    expect((await badKey.json()).error.code).toBe('invalid');

    const unknown = await fetch(`${api}/nope`);
    expect(unknown.status).toBe(404);
    expect((await unknown.json()).error.code).toBe('not_found');

    if (!withParser) {
      const badJson = await fetch(`${api}/document?key=p`, { method: 'PUT', headers: jsonHeaders, body: '{"document":' });
      expect(badJson.status).toBe(400);
      expect((await badJson.json()).error.code).toBe('invalid');
    }
  });
});

describe('plain node:http', () => {
  it('serves the API under basePath', async () => {
    const handler = createLoomHandler({
      storage: createMemoryStorage(),
      assets: createMemoryAssetStore({ publicUrl: '/cms/assets/file' }),
      authorize,
      basePath: '/cms',
    });
    const origin = await listen(createServer(toNodeListener(handler)));

    const saved = await fetch(`${origin}/cms/document?key=%2F`, { method: 'PUT', headers: jsonHeaders, body: JSON.stringify({ document: makeDoc('/') }) });
    expect(saved.status).toBe(200);
    expect((await saved.json()).document.key).toBe('/');
    expect((await fetch(`${origin}/cms/document/publish?key=%2F`, { method: 'POST', headers: admin })).status).toBe(200);
    expect((await (await fetch(`${origin}/cms/document?key=%2F`)).json()).stage).toBe('published');

    const head = await fetch(`${origin}/cms/document?key=%2F`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');

    const form = new FormData();
    form.append('file', new Blob([samples.webp as BlobPart]), 'pic.webp');
    const record = await (await fetch(`${origin}/cms/assets`, { method: 'POST', headers: admin, body: form })).json();
    const file = await fetch(`${origin}${record.url}`);
    expect(file.headers.get('content-type')).toBe('image/webp');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(samples.webp);

    expect((await fetch(`${origin}/document?key=%2F`)).status).toBe(404);
    expect((await fetch(`${origin}//evil.example/cms/document?key=%2F`)).status).toBe(404);
    expect((await fetch(`${origin}/cms/documents`)).status).toBe(401);
  });

  it('answers 500 without details when the handler itself fails', async () => {
    const origin = await listen(
      createServer(
        toNodeListener(async () => {
          throw new Error('secret internals');
        }),
      ),
    );
    const response = await fetch(`${origin}/anything`);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: { code: 'internal', message: 'Something went wrong.' } });
  });
});
