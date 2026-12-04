import { describe, expect, it, vi } from 'vitest';
import { createMemoryAssetStore, createMemoryStorage, createLoomHandler } from '../src/index';
import type { AuthorizeResult, StorageAdapter, LoomAction, LoomHandlerOptions } from '../src/index';
import { makeDoc, samples } from './helpers';

// Disk and network tests share the machine with other work; the default 5 s is too tight.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const ORIGIN = 'http://loom.test';

/** `x-role: admin` may do everything, `x-role: viewer` is signed in but not allowed, no header is not signed in. */
const byRole = (request: Request): AuthorizeResult => {
  const role = request.headers.get('x-role');
  if (role === 'admin') return true;
  return role ? false : 'unauthenticated';
};

function setup(overrides: Partial<LoomHandlerOptions> = {}) {
  const storage = overrides.storage ?? createMemoryStorage();
  const assets = createMemoryAssetStore({ publicUrl: '/assets/file' });
  const asked: Array<{ action: LoomAction; key?: string }> = [];
  const handler = createLoomHandler({
    storage,
    assets,
    authorize: (request, action, context) => {
      asked.push({ action, ...context });
      return byRole(request);
    },
    ...overrides,
  });

  const call = async (method: string, path: string, init: { role?: string; body?: unknown; headers?: Record<string, string>; raw?: BodyInit } = {}) => {
    const headers: Record<string, string> = { ...init.headers };
    if (init.role) headers['x-role'] = init.role;
    let body: BodyInit | undefined = init.raw;
    if (init.body !== undefined) {
      body = JSON.stringify(init.body);
      headers['content-type'] ??= 'application/json';
    }
    const response = await handler(new Request(`${ORIGIN}${path}`, { method, headers, body }));
    const text = await response.clone().text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { response, status: response.status, data, text };
  };

  const upload = (bytes: Uint8Array, name: string, type: string, init: { role?: string; field?: string; extra?: Record<string, string> } = {}) => {
    const form = new FormData();
    form.append(init.field ?? 'file', new Blob([bytes as BlobPart], { type }), name);
    for (const [field, value] of Object.entries(init.extra ?? {})) form.append(field, value);
    return call('POST', '/assets', { role: init.role ?? 'admin', raw: form });
  };

  const save = (key: string, text = 'Hello', baseVersion?: number) =>
    call('PUT', `/document?key=${encodeURIComponent(key)}`, { role: 'admin', body: { document: makeDoc(key, 'Page', text), baseVersion } });

  return { handler, storage, assets, asked, call, upload, save };
}

const expectError = (result: { status: number; data: any }, status: number, code: string) => {
  expect(result.status).toBe(status);
  expect(result.data).toEqual({ error: { code, message: expect.any(String) } });
  expect(result.data.error.message.length).toBeGreaterThan(0);
};

describe('documents', () => {
  it('saves, reads, publishes, lists and deletes a page', async () => {
    const { call, save } = setup();

    const first = await save('blog/hello', 'one');
    expect(first.status).toBe(200);
    expect(first.response.headers.get('content-type')).toContain('application/json');
    expect(first.response.headers.get('cache-control')).toBe('no-store');
    expect(first.response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(first.data).toMatchObject({ stage: 'draft', version: 1, document: { key: 'blog/hello' } });

    expect((await save('blog/hello', 'two', 1)).data.version).toBe(2);

    // Not published yet: the public sees nothing, an editor sees the draft.
    expectError(await call('GET', '/document?key=blog%2Fhello'), 404, 'not_found');
    expectError(await call('GET', '/document?key=blog%2Fhello&stage=published'), 404, 'not_found');
    const draft = await call('GET', '/document?key=blog%2Fhello&stage=draft', { role: 'admin' });
    expect(draft.data).toMatchObject({ stage: 'draft', version: 2 });

    const published = await call('POST', '/document/publish?key=blog/hello', { role: 'admin' });
    expect(published.status).toBe(200);
    expect(published.data).toMatchObject({ stage: 'published', version: 2 });
    expect(published.data.document.root[0].props.text).toBe('two');

    const anonymous = await call('GET', '/document?key=blog/hello');
    expect(anonymous.status).toBe(200);
    expect(anonymous.data).toEqual(published.data);

    const list = await call('GET', '/documents', { role: 'admin' });
    expect(list.data).toEqual({
      items: [{ key: 'blog/hello', title: 'Page', updatedAt: expect.any(String), publishedAt: expect.any(String), hasUnpublishedChanges: false }],
    });

    const removed = await call('DELETE', '/document?key=blog/hello', { role: 'admin' });
    expect(removed.status).toBe(204);
    expect(removed.text).toBe('');
    expectError(await call('GET', '/document?key=blog/hello'), 404, 'not_found');
    expect((await call('DELETE', '/document?key=blog/hello', { role: 'admin' })).status).toBe(204);
  });

  it('answers 409 conflict for a stale baseVersion', async () => {
    const { save, call } = setup();
    await save('p', 'one');
    await save('p', 'two');
    expectError(await save('p', 'late', 1), 409, 'conflict');
    expect((await call('GET', '/document?key=p&stage=draft', { role: 'admin' })).data.document.root[0].props.text).toBe('two');
    expect((await save('p', 'three', 2)).data.version).toBe(3);
  });

  it('returns the published page for stage=draft when asked by an editor, and checks stage', async () => {
    const storage = createMemoryStorage();
    const published = { ...(await storage.saveDraft('p', makeDoc('p'))), stage: 'published' as const };
    const onlyPublished: StorageAdapter = { ...storage, getDocument: async () => published };
    const { call } = setup({ storage: onlyPublished });
    expect((await call('GET', '/document?key=p&stage=draft', { role: 'admin' })).data.stage).toBe('published');
    expectError(await call('GET', '/document?key=p&stage=draft'), 401, 'unauthorized');
    expectError(await call('GET', '/document?key=p&stage=everything', { role: 'admin' }), 400, 'invalid');
  });

  it('uses the key from the URL, not the one in the body', async () => {
    const { call } = setup();
    const saved = await call('PUT', '/document?key=mine', { role: 'admin', body: { document: makeDoc('someone-elses') } });
    expect(saved.data.document.key).toBe('mine');
    expectError(await call('GET', '/document?key=someone-elses&stage=draft', { role: 'admin' }), 404, 'not_found');
  });

  it('rejects bodies that are not a document', async () => {
    const { call } = setup();
    const put = (body: unknown) => call('PUT', '/document?key=p', { role: 'admin', body });
    expectError(await call('PUT', '/document?key=p', { role: 'admin', raw: '{not json', headers: { 'content-type': 'application/json' } }), 400, 'invalid');
    expectError(await call('PUT', '/document?key=p', { role: 'admin', raw: new Uint8Array([0xff, 0xfe, 0x22]) as BodyInit, headers: { 'content-type': 'application/json' } }), 400, 'invalid');
    expectError(await put([]), 400, 'invalid');
    expectError(await put({}), 400, 'invalid');
    expectError(await put({ document: 'nope' }), 400, 'invalid');
    expectError(await put({ document: [] }), 400, 'invalid');
    expectError(await put({ document: null }), 400, 'invalid');
    expectError(await put({ document: { ...makeDoc('p'), root: 'x' } }), 400, 'invalid');
    expectError(await put({ document: { ...makeDoc('p'), regions: [] } }), 400, 'invalid');
    expectError(await put({ document: { ...makeDoc('p'), regions: { main: 'x' } } }), 400, 'invalid');
    expectError(await put({ document: { ...makeDoc('p'), settings: 'x' } }), 400, 'invalid');
    expectError(await put({ document: makeDoc('p'), baseVersion: '1' }), 400, 'invalid');
    expectError(await put({ document: makeDoc('p'), baseVersion: -1 }), 400, 'invalid');
    expectError(await put({ document: makeDoc('p'), baseVersion: 1.5 }), 400, 'invalid');

    let nested: unknown = { id: 'leaf', type: 'box', props: {} };
    for (let i = 0; i < 400; i++) nested = { id: `n${i}`, type: 'box', props: {}, children: [nested] };
    expectError(await put({ document: { ...makeDoc('p'), root: [nested] } }), 400, 'invalid');

    expectError(await call('PUT', '/document?key=p', { role: 'admin', raw: JSON.stringify({ document: makeDoc('p') }), headers: { 'content-type': 'text/plain' } }), 415, 'unsupported');
    expectError(await call('PUT', '/document?key=p', { role: 'admin', raw: 'document=x', headers: { 'content-type': 'application/x-www-form-urlencoded' } }), 415, 'unsupported');
    expectError(await call('GET', '/document?key=p&stage=draft', { role: 'admin' }), 404, 'not_found');
  });

  it('enforces the document size limit, with and without a Content-Length', async () => {
    const { call, handler } = setup({ maxDocumentBytes: 2000 });
    const big = { document: makeDoc('p', 'Page', 'x'.repeat(5000)) };
    expectError(await call('PUT', '/document?key=p', { role: 'admin', body: big }), 413, 'too_large');
    expect((await call('PUT', '/document?key=p', { role: 'admin', body: { document: makeDoc('p') } })).status).toBe(200);

    // Declared small, actually large.
    expectError(
      await call('PUT', '/document?key=p', { role: 'admin', body: big, headers: { 'content-length': '10' } }),
      413,
      'too_large',
    );

    // Streamed without a length: reading stops once the limit is passed.
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new TextEncoder().encode('x'.repeat(500)));
      },
    });
    const response = await handler(
      new Request(`${ORIGIN}/document?key=p`, {
        method: 'PUT',
        headers: { 'x-role': 'admin', 'content-type': 'application/json' },
        body: endless,
        duplex: 'half',
      } as RequestInit),
    );
    expect(response.status).toBe(413);
    expect((await response.json()).error.code).toBe('too_large');
    expect(pulled).toBeLessThan(20);
  });

  it('rejects unacceptable keys on every route that takes one', async () => {
    const { call } = setup();
    const long = 'x'.repeat(201);
    const badKeys = ['', '..', '../secret', 'a/../b', 'a/..', 'a%5Cb', 'a%00b', 'a%0Ab', 'a%1Fb', '%7F', long, '%20padded'];
    const routes: Array<[string, string]> = [
      ['GET', '/document?stage=draft&key='],
      ['GET', '/document?key='],
      ['PUT', '/document?key='],
      ['DELETE', '/document?key='],
      ['POST', '/document/publish?key='],
      ['GET', '/revisions?key='],
      ['POST', '/revisions/restore?id=abc&key='],
    ];
    for (const [method, path] of routes) {
      for (const key of badKeys) {
        const result = await call(method, path + key, { role: 'admin', ...(method === 'PUT' ? { body: { document: makeDoc('x') } } : {}) });
        expectError(result, 400, 'invalid');
      }
      // No key parameter at all.
      expectError(await call(method, path.replace(/[?&]key=$/, ''), { role: 'admin' }), 400, 'invalid');
    }
    expect((await call('GET', '/documents', { role: 'admin' })).data.items).toEqual([]);
  });

  it('lists and restores revisions and records the author', async () => {
    const { call, save } = setup({
      getAuthor: (request) => {
        const user = request.headers.get('x-user');
        // Control characters and padding are cleaned up before the name is stored.
        return user === 'ada' ? `  ada${String.fromCharCode(7)} lovelace  ` : user;
      },
    });
    await call('PUT', '/document?key=p', { role: 'admin', headers: { 'x-user': 'ada' }, body: { document: makeDoc('p', 'Page', 'one') } });
    await save('p', 'two');
    await call('POST', '/document/publish?key=p', { role: 'admin', headers: { 'x-user': 'grace' } });

    const revisions = await call('GET', '/revisions?key=p', { role: 'admin' });
    expect(revisions.status).toBe(200);
    expect(revisions.data.items.map((r: any) => [r.kind, r.author])).toEqual([
      ['publish', 'grace'],
      ['draft', undefined],
      ['draft', 'ada  lovelace'],
    ]);

    const oldest = revisions.data.items[2].id;
    const restored = await call('POST', `/revisions/restore?key=p&id=${oldest}`, { role: 'admin' });
    expect(restored.status).toBe(200);
    expect(restored.data).toMatchObject({ stage: 'draft', version: 3 });
    expect(restored.data.document.root[0].props.text).toBe('one');

    expectError(await call('POST', '/revisions/restore?key=p&id=0000000009-d-0123456789abcdef', { role: 'admin' }), 404, 'not_found');
    expectError(await call('POST', `/revisions/restore?key=other&id=${oldest}`, { role: 'admin' }), 404, 'not_found');
    expectError(await call('POST', '/revisions/restore?key=p', { role: 'admin' }), 400, 'invalid');
    expectError(await call('POST', '/revisions/restore?key=p&id=..%2F..%2Fdraft', { role: 'admin' }), 400, 'invalid');
    expectError(await call('POST', `/revisions/restore?key=p&id=${'a'.repeat(129)}`, { role: 'admin' }), 400, 'invalid');
    expect((await call('GET', '/revisions?key=nothing-here', { role: 'admin' })).data).toEqual({ items: [] });
  });

  it('calls onPublish after publishing, and a failing hook does not fail the request', async () => {
    const onPublish = vi.fn();
    const first = setup({ onPublish });
    expectError(await first.call('POST', '/document/publish?key=p', { role: 'admin' }), 404, 'not_found');
    expect(onPublish).not.toHaveBeenCalled();
    await first.save('p', 'live');
    await first.call('POST', '/document/publish?key=p', { role: 'admin' });
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onPublish.mock.calls[0]![0]).toBe('p');
    expect(onPublish.mock.calls[0]![1].root[0].props.text).toBe('live');

    const onError = vi.fn();
    const second = setup({
      onPublish: async () => {
        throw new Error('cache server unreachable');
      },
      onError,
    });
    await second.save('p');
    expect((await second.call('POST', '/document/publish?key=p', { role: 'admin' })).status).toBe(200);
    expect(onError).toHaveBeenCalledTimes(1);
    expect((await second.call('GET', '/document?key=p')).status).toBe(200);
  });
});

describe('authorisation', () => {
  const protectedRoutes: Array<{ name: string; method: string; path: string; action: LoomAction; key?: string; body?: unknown; ok: number }> = [
    { name: 'list documents', method: 'GET', path: '/documents', action: 'documents:list', ok: 200 },
    { name: 'read draft', method: 'GET', path: '/document?key=p&stage=draft', action: 'document:read:draft', key: 'p', ok: 200 },
    { name: 'save draft', method: 'PUT', path: '/document?key=p', action: 'document:write', key: 'p', body: { document: makeDoc('p') }, ok: 200 },
    { name: 'publish', method: 'POST', path: '/document/publish?key=p', action: 'document:publish', key: 'p', ok: 200 },
    { name: 'list revisions', method: 'GET', path: '/revisions?key=p', action: 'document:read:draft', key: 'p', ok: 200 },
    { name: 'restore revision', method: 'POST', path: '/revisions/restore?key=p&id=REV', action: 'document:write', key: 'p', ok: 200 },
    { name: 'list assets', method: 'GET', path: '/assets', action: 'assets:list', ok: 200 },
    { name: 'upload asset', method: 'POST', path: '/assets', action: 'assets:write', ok: 201 },
    { name: 'delete asset', method: 'DELETE', path: '/assets?id=ASSET', action: 'assets:write', ok: 204 },
    { name: 'delete document', method: 'DELETE', path: '/document?key=p', action: 'document:delete', key: 'p', ok: 204 },
  ];

  /** A page with one published version, a revision id and an uploaded asset to act on. */
  const seeded = async (overrides: Partial<LoomHandlerOptions> = {}) => {
    const storage = createMemoryStorage();
    await storage.saveDraft('p', makeDoc('p', 'Page', 'secret draft'));
    await storage.publish('p');
    const rev = (await storage.listRevisions('p'))[0]!.id;
    const context = setup({ storage, ...overrides });
    const asset = await context.assets.put({ data: samples.png, name: 'a.png', mime: 'image/png' });
    const run = (route: (typeof protectedRoutes)[number], role?: string) => {
      const path = route.path.replace('REV', rev).replace('ASSET', asset.id);
      if (route.name === 'upload asset') {
        const form = new FormData();
        form.append('file', new Blob([samples.png as BlobPart]), 'x.png');
        return context.call(route.method, path, { role, raw: form });
      }
      return context.call(route.method, path, { role, body: route.body });
    };
    return { ...context, run, asset };
  };

  for (const route of protectedRoutes) {
    it(`${route.name}: 401 when not signed in, 403 when not allowed, ${route.ok} when allowed`, async () => {
      const { run, asked, storage, assets } = await seeded();

      expectError(await run(route), 401, 'unauthorized');
      expectError(await run(route, 'viewer'), 403, 'forbidden');
      // Nothing happened while refused.
      expect((await storage.getDocument('p', 'draft'))?.version).toBe(1);
      expect(await storage.listRevisions('p')).toHaveLength(2);
      expect(await assets.list()).toHaveLength(1);

      const allowed = await run(route, 'admin');
      expect(allowed.status).toBe(route.ok);
      expect(asked.every((entry) => entry.action === route.action)).toBe(true);
      expect(asked).toHaveLength(3);
      expect(asked[0]!.key).toBe(route.key);
    });

    it(`${route.name}: refused when the host supplies no authorize`, async () => {
      const { run, storage, assets } = await seeded({ authorize: undefined });
      expectError(await run(route), 403, 'forbidden');
      expectError(await run(route, 'admin'), 403, 'forbidden');
      expect((await storage.getDocument('p', 'draft'))?.version).toBe(1);
      expect(await assets.list()).toHaveLength(1);
    });
  }

  it('serves published pages and asset files without asking authorize', async () => {
    const { call, asked, asset } = await seeded({ authorize: undefined });
    const page = await call('GET', '/document?key=p');
    expect(page.status).toBe(200);
    expect(page.data.stage).toBe('published');
    expect((await call('GET', `/assets/file/${asset.id}/${asset.name}`)).status).toBe(200);
    expect(asked).toEqual([]);
  });

  it('asks authorize for published pages too when publicRead is off', async () => {
    const { call, asked } = await seeded({ publicRead: false });
    expectError(await call('GET', '/document?key=p'), 401, 'unauthorized');
    expectError(await call('GET', '/document?key=p', { role: 'viewer' }), 403, 'forbidden');
    expect((await call('GET', '/document?key=p', { role: 'admin' })).status).toBe(200);
    expect(asked.map((entry) => entry.action)).toEqual(Array(3).fill('document:read:published'));
  });

  it('treats anything but true as a refusal', async () => {
    for (const answer of [undefined, null, 1, 'yes', {}, 'admin', false]) {
      const { call } = await seeded({ authorize: (() => answer) as never });
      expectError(await call('GET', '/documents'), 403, 'forbidden');
    }
    const { call } = await seeded({ authorize: async () => true });
    expect((await call('GET', '/documents')).status).toBe(200);
  });

  it('refuses and reveals nothing when authorize throws', async () => {
    const onError = vi.fn();
    const { call, storage } = await seeded({
      authorize: () => {
        throw new Error('session store down: redis://user:hunter2@10.0.0.5');
      },
      onError,
    });
    const result = await call('DELETE', '/document?key=p');
    expectError(result, 500, 'internal');
    expect(result.text).not.toMatch(/hunter2|redis|session|stack|\bat\b .*\.ts/i);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(await storage.getDocument('p', 'draft')).not.toBeNull();
  });

  it('checks authorisation before it reads the body', async () => {
    const { handler } = setup();
    let pulled = false;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulled = true;
          controller.enqueue(new Uint8Array(10));
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const response = await handler(
      new Request(`${ORIGIN}/document?key=p`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body, duplex: 'half' } as RequestInit),
    );
    expect(response.status).toBe(401);
    expect(pulled).toBe(false);
  });

  it('refuses cross-site changes when trustedOrigins is set', async () => {
    const { call } = await seeded({ trustedOrigins: ['https://app.example.com'] });
    const post = (origin?: string) =>
      call('POST', '/document/publish?key=p', { role: 'admin', headers: origin ? { origin } : {} });
    expectError(await post('https://evil.example'), 403, 'forbidden');
    expectError(await post('null'), 403, 'forbidden');
    expect((await post('https://app.example.com')).status).toBe(200);
    expect((await post()).status).toBe(200);
    // Reads are not affected.
    expect((await call('GET', '/document?key=p', { headers: { origin: 'https://evil.example' } })).status).toBe(200);
  });
});

describe('routing and errors', () => {
  it('answers 404 for unknown paths and 405 for unsupported methods', async () => {
    const { call } = setup();
    expectError(await call('GET', '/'), 404, 'not_found');
    expectError(await call('GET', '/nothing', { role: 'admin' }), 404, 'not_found');
    expectError(await call('GET', '/document/publish/extra?key=p', { role: 'admin' }), 404, 'not_found');
    expectError(await call('GET', '/documents/../../etc/passwd', { role: 'admin' }), 404, 'not_found');

    const cases: Array<[string, string, string]> = [
      ['POST', '/documents', 'GET'],
      ['PATCH', '/document?key=p', 'GET, PUT, DELETE'],
      ['GET', '/document/publish?key=p', 'POST'],
      ['DELETE', '/revisions?key=p', 'GET'],
      ['GET', '/revisions/restore?key=p&id=x', 'POST'],
      ['PUT', '/assets', 'GET, POST, DELETE'],
      ['DELETE', '/assets/file/abc/x.png', 'GET, HEAD'],
    ];
    for (const [method, path, allow] of cases) {
      const result = await call(method, path, { role: 'admin' });
      expectError(result, 405, 'unsupported');
      expect(result.response.headers.get('allow')).toBe(allow);
    }
  });

  it('accepts a trailing slash and answers HEAD without a body', async () => {
    const { call, save } = setup();
    await save('p');
    await call('POST', '/document/publish?key=p', { role: 'admin' });
    expect((await call('GET', '/documents/', { role: 'admin' })).status).toBe(200);
    const head = await call('HEAD', '/document?key=p');
    expect(head.status).toBe(200);
    expect(head.text).toBe('');
    expect(head.response.headers.get('content-type')).toContain('application/json');
    expect((await call('HEAD', '/document?key=missing')).status).toBe(404);
  });

  it('only answers under basePath when one is set', async () => {
    for (const basePath of ['/api/loom', 'api/loom/', '/api//loom']) {
      const { call } = setup({ basePath });
      expect((await call('GET', '/api/loom/documents', { role: 'admin' })).status).toBe(200);
      expect((await call('GET', '/api/loom/documents/', { role: 'admin' })).status).toBe(200);
      expectError(await call('GET', '/documents', { role: 'admin' }), 404, 'not_found');
      expectError(await call('GET', '/api/loomr/documents', { role: 'admin' }), 404, 'not_found');
      expectError(await call('GET', '/api/loom', { role: 'admin' }), 404, 'not_found');
    }
  });

  it('hides the details of unexpected failures', async () => {
    const onError = vi.fn();
    const broken = createMemoryStorage();
    const failure = new Error('connect ECONNREFUSED postgres://loom:s3cret@db.internal:5432');
    broken.listDocuments = async () => {
      throw failure;
    };
    broken.getDocument = async () => {
      throw Object.assign(new Error('disk C:\\data\\pages is full'), { name: 'LoomError', code: 'internal', status: 500 });
    };
    const { call } = setup({ storage: broken, onError });

    for (const result of [await call('GET', '/documents', { role: 'admin' }), await call('GET', '/document?key=p')]) {
      expectError(result, 500, 'internal');
      expect(result.data.error.message).toBe('Something went wrong.');
      expect(result.text).not.toMatch(/s3cret|postgres|ECONNREFUSED|data\\|stack/);
    }
    expect(onError).toHaveBeenCalledTimes(2);
    expect(onError.mock.calls[0]![0]).toBe(failure);
    expect(onError.mock.calls[0]![1]).toBeInstanceOf(Request);
  });

  it('keeps answering when the error logger itself throws', async () => {
    const broken = createMemoryStorage();
    broken.listDocuments = async () => {
      throw new Error('boom');
    };
    const { call } = setup({
      storage: broken,
      onError: () => {
        throw new Error('logger down');
      },
    });
    expectError(await call('GET', '/documents', { role: 'admin' }), 500, 'internal');
  });

  it('requires a storage', () => {
    expect(() => createLoomHandler({} as never)).toThrow(/storage/);
  });
});

describe('assets', () => {
  it('uploads, lists, serves and deletes a file', async () => {
    const { upload, call } = setup();
    const created = await upload(samples.png, 'My Photo (1).PNG', 'image/png');
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({ name: 'My-Photo-1.png', mime: 'image/png', size: samples.png.byteLength, width: 3, height: 2 });
    expect(created.data.id).toMatch(/^[a-f0-9]{32}$/);
    expect(created.data.url).toBe(`/assets/file/${created.data.id}/My-Photo-1.png`);

    expect((await call('GET', '/assets', { role: 'admin' })).data).toEqual({ items: [created.data] });

    const file = await call('GET', created.data.url);
    expect(file.status).toBe(200);
    expect(new Uint8Array(await file.response.arrayBuffer())).toEqual(samples.png);
    expect(file.response.headers.get('content-type')).toBe('image/png');
    expect(file.response.headers.get('content-length')).toBe(String(samples.png.byteLength));
    expect(file.response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(file.response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(file.response.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(file.response.headers.get('content-security-policy')).toContain('sandbox');
    expect(file.response.headers.get('content-disposition')).toBe('inline; filename="My-Photo-1.png"');

    const head = await call('HEAD', created.data.url);
    expect(head.status).toBe(200);
    expect(head.text).toBe('');
    expect(head.response.headers.get('content-type')).toBe('image/png');

    expect((await call('DELETE', `/assets?id=${created.data.id}`, { role: 'admin' })).status).toBe(204);
    expectError(await call('GET', created.data.url), 404, 'not_found');
    expect((await call('GET', '/assets', { role: 'admin' })).data).toEqual({ items: [] });
    expect((await call('DELETE', `/assets?id=${created.data.id}`, { role: 'admin' })).status).toBe(204);
  });

  it('accepts each default type by its bytes and reads image sizes', async () => {
    const { upload } = setup();
    const expected: Array<[keyof typeof samples, string, string, number?, number?]> = [
      ['png', 'image/png', 'f.png', 3, 2],
      ['jpeg', 'image/jpeg', 'f.jpg', 4, 5],
      ['gif', 'image/gif', 'f.gif', 7, 9],
      ['webp', 'image/webp', 'f.webp', 10, 20],
      ['avif', 'image/avif', 'f.avif'],
      ['mp4', 'video/mp4', 'f.mp4'],
      ['webm', 'video/webm', 'f.webm'],
    ];
    for (const [sample, mime, name, width, height] of expected) {
      const result = await upload(samples[sample], 'f.bin', 'application/octet-stream');
      expect(result.status).toBe(201);
      expect(result.data).toMatchObject({ mime, name });
      expect(result.data.width).toBe(width);
      expect(result.data.height).toBe(height);
    }
  });

  it('goes by the bytes, not by what the uploader claims', async () => {
    const { upload, call } = setup();

    // Script dressed up as an image.
    expectError(await upload(samples.html, 'photo.png', 'image/png'), 415, 'unsupported');
    expectError(await upload(samples.exe, 'photo.jpg', 'image/jpeg'), 415, 'unsupported');
    expectError(await upload(samples.heic, 'clip.mp4', 'video/mp4'), 415, 'unsupported');
    expectError(await upload(samples.mkv, 'clip.webm', 'video/webm'), 415, 'unsupported');
    expectError(await upload(new TextEncoder().encode('just text'), 'notes.gif', 'image/gif'), 415, 'unsupported');

    // Image dressed up as a page: stored and served as the image it is.
    const disguised = await upload(samples.png, 'index.html', 'text/html');
    expect(disguised.status).toBe(201);
    expect(disguised.data).toMatchObject({ name: 'index.png', mime: 'image/png' });
    const served = await call('GET', disguised.data.url);
    expect(served.response.headers.get('content-type')).toBe('image/png');

    expect((await call('GET', '/assets', { role: 'admin' })).data.items).toHaveLength(1);
  });

  it('refuses SVG and PDF unless the host opts in, and then serves them as downloads', async () => {
    const closed = setup();
    expectError(await closed.upload(samples.svg, 'logo.svg', 'image/svg+xml'), 415, 'unsupported');
    expectError(await closed.upload(samples.svg, 'logo.png', 'image/png'), 415, 'unsupported');
    expectError(await closed.upload(samples.pdf, 'doc.pdf', 'application/pdf'), 415, 'unsupported');

    // Listing SVG as a type is not enough.
    const listed = setup({ allowedAssetTypes: ['image/png', 'image/svg+xml'] });
    expectError(await listed.upload(samples.svg, 'logo.svg', 'image/svg+xml'), 415, 'unsupported');

    const open = setup({ allowSvg: true, allowedAssetTypes: ['image/png', 'application/pdf'] });
    expectError(await open.upload(samples.gif, 'a.gif', 'image/gif'), 415, 'unsupported');
    for (const [bytes, name, mime] of [
      [samples.svg, 'logo.svg', 'image/svg+xml'],
      [samples.pdf, 'doc.pdf', 'application/pdf'],
    ] as const) {
      const created = await open.upload(bytes, name, mime);
      expect(created.status).toBe(201);
      expect(created.data.mime).toBe(mime);
      const file = await open.call('GET', created.data.url);
      expect(file.response.headers.get('content-type')).toBe(mime);
      expect(file.response.headers.get('content-disposition')).toBe(`attachment; filename="${name}"`);
      expect(file.response.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
      expect(file.response.headers.get('x-content-type-options')).toBe('nosniff');
    }
  });

  it('enforces the upload size limit', async () => {
    const { upload, handler, call } = setup({ maxAssetBytes: 1000 });
    const big = new Uint8Array(1500);
    big.set(samples.png);
    expectError(await upload(big, 'big.png', 'image/png'), 413, 'too_large');

    // Larger than the limit plus the multipart allowance, sent without a length.
    const huge = new Uint8Array(200_000);
    huge.set(samples.png);
    const form = new FormData();
    form.append('file', new Blob([huge as BlobPart]), 'huge.png');
    const encoded = new Request(`${ORIGIN}/assets`, { method: 'POST', body: form });
    const streamed = await handler(
      new Request(`${ORIGIN}/assets`, {
        method: 'POST',
        headers: { 'x-role': 'admin', 'content-type': encoded.headers.get('content-type')! },
        body: encoded.body,
        duplex: 'half',
      } as RequestInit),
    );
    expect(streamed.status).toBe(413);

    const ok = new Uint8Array(900);
    ok.set(samples.png);
    expect((await upload(ok, 'ok.png', 'image/png')).status).toBe(201);
    expect((await call('GET', '/assets', { role: 'admin' })).data.items).toHaveLength(1);
  });

  it('rejects uploads that are not a multipart form with a file', async () => {
    const { call, upload } = setup();
    expectError(await call('POST', '/assets', { role: 'admin', raw: samples.png as BodyInit, headers: { 'content-type': 'image/png' } }), 415, 'unsupported');
    expectError(await call('POST', '/assets', { role: 'admin', body: { file: 'x' } }), 415, 'unsupported');
    expectError(await call('POST', '/assets', { role: 'admin', raw: 'garbage', headers: { 'content-type': 'multipart/form-data; boundary=x' } }), 400, 'invalid');
    expectError(await upload(samples.png, 'a.png', 'image/png', { field: 'upload' }), 400, 'invalid');
    expectError(await upload(new Uint8Array(0), 'a.png', 'image/png'), 400, 'invalid');
    const form = new FormData();
    form.append('file', 'a string, not a file');
    expectError(await call('POST', '/assets', { role: 'admin', raw: form }), 400, 'invalid');
  });

  it('sanitises file names', async () => {
    const { upload } = setup();
    const names: Array<[string, string]> = [
      ['../../etc/passwd.png', 'passwd.png'],
      ['..\\..\\windows\\system32\\evil.png', 'evil.png'],
      ['.htaccess', 'file.png'],
      ['a b<c>d;Set-Cookie: x=1.png', 'a-b-c-d-Set-Cookie-x-1.png'],
      ['....', 'file.png'],
      ['%2e%2e%2f', '2e-2e-2f.png'],
      ['shell.php.png', 'shell-php.png'],
      ['shell.png.php', 'shell-png.png'],
      [`${'long'.repeat(100)}.png`, `${'long'.repeat(20)}.png`],
      ['ünïcödé 文件.png', 'unicode.png'],
    ];
    for (const [given, stored] of names) {
      const result = await upload(samples.png, given, 'image/png');
      expect(result.status).toBe(201);
      expect(result.data.name).toBe(stored);
      expect(result.data.url.endsWith(`/${stored}`)).toBe(true);
    }
    const renamed = await upload(samples.png, 'a.png', 'image/png', { extra: { name: '../Team Photo.jpeg' } });
    expect(renamed.data.name).toBe('Team-Photo.png');
  });

  it('does not let the file route reach anything but uploads', async () => {
    const { upload, call } = setup();
    const created = await upload(samples.png, 'a.png', 'image/png');
    const { id } = created.data;

    const attempts = [
      `/assets/file/${id}`,
      `/assets/file/${id}/`,
      `/assets/file/${id}/other.png`,
      `/assets/file/${id}/a.png/extra`,
      `/assets/file/${id}/..%2F${id}%2Fa.png`,
      `/assets/file/..%2F..%2F..%2Fetc%2Fpasswd/a.png`,
      `/assets/file/..%5C..%5Cwindows%5Cwin.ini/a.png`,
      `/assets/file/%2e%2e/%2e%2e/etc/passwd`,
      `/assets/file/../../etc/passwd`,
      `/assets/file/${id}%00/a.png`,
      `/assets/file/%ZZ/a.png`,
      `/assets/file/${id.toUpperCase()}x/a.png`,
      `/assets/file/C:%5Cwindows/a.png`,
      `/assets/file//a.png`,
      '/assets/file/',
    ];
    for (const path of attempts) {
      const result = await call('GET', path);
      expect([404, 405]).toContain(result.status);
      expect(result.data.error.code).toMatch(/not_found|unsupported/);
      expect(result.text).not.toContain('PNG');
    }
    expect((await call('GET', `/assets/file/${id}/a.png`)).status).toBe(200);

    expectError(await call('DELETE', '/assets?id=..%2F..%2Fpages', { role: 'admin' }), 400, 'invalid');
    expectError(await call('DELETE', '/assets', { role: 'admin' }), 400, 'invalid');
  });

  it('answers 501 on the asset routes when no asset store is configured', async () => {
    const { call, upload } = setup({ assets: undefined });
    expectError(await call('GET', '/assets', { role: 'admin' }), 501, 'unsupported');
    expectError(await upload(samples.png, 'a.png', 'image/png'), 501, 'unsupported');
    expectError(await call('DELETE', '/assets?id=abc', { role: 'admin' }), 501, 'unsupported');
    expectError(await call('GET', '/assets/file/abc/a.png'), 501, 'unsupported');
    // Still nothing for people who are not allowed.
    expectError(await call('GET', '/assets'), 401, 'unauthorized');
  });
});
