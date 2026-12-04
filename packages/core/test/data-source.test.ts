import { describe, expect, it, vi } from 'vitest';
import {
  LoomError,
  createEmptyDocument,
  createHttpDataSource,
  createMemoryDataSource,
  type LoomDocument,
} from '@mimicak/pageloom-core';
import { n } from './helpers';

const doc = (key: string, text = 'v1'): LoomDocument => ({
  ...createEmptyDocument(key, `Title ${key}`),
  root: [n('h', 'heading', { props: { text } })],
});

const failure = async (promise: Promise<unknown>): Promise<LoomError> => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(LoomError);
    return error as LoomError;
  }
  throw new Error('Expected the call to fail.');
};

describe('LoomError', () => {
  it('carries a code and a status', () => {
    const error = new LoomError('conflict', 'Stale', 409);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: 'LoomError', code: 'conflict', status: 409, message: 'Stale' });
    expect(new LoomError('internal', 'x').status).toBe(500);
  });
});

describe('createMemoryDataSource', () => {
  it('serves initial documents as published, version 1', async () => {
    const source = createMemoryDataSource([doc('home'), doc('about/team')]);
    const published = await source.getDocument('home');
    expect(published).toMatchObject({ stage: 'published', version: 1 });
    expect(published?.document.root[0]?.props.text).toBe('v1');
    expect(published?.publishedAt).toBe(published?.updatedAt);
    expect(await source.getDocument('home', 'draft')).toMatchObject({ stage: 'published', version: 1 });
    expect(await source.getDocument('about/team', 'published')).not.toBeNull();
    expect(await source.getDocument('missing')).toBeNull();
    expect(await source.getDocument('missing', 'draft')).toBeNull();
    expect(await source.listDocuments()).toEqual([
      expect.objectContaining({ key: 'home', title: 'Title home', hasUnpublishedChanges: false }),
      expect.objectContaining({ key: 'about/team', hasUnpublishedChanges: false }),
    ]);
  });

  it('keeps drafts apart from what is published until publish', async () => {
    const source = createMemoryDataSource([doc('home')]);
    const saved = await source.saveDraft('home', doc('home', 'v2'));
    expect(saved).toMatchObject({ stage: 'draft', version: 2 });
    expect((await source.getDocument('home'))?.document.root[0]?.props.text).toBe('v1');
    expect(await source.getDocument('home', 'draft')).toMatchObject({ stage: 'draft', version: 2 });
    expect((await source.listDocuments())[0]?.hasUnpublishedChanges).toBe(true);

    const published = await source.publish('home');
    expect(published).toMatchObject({ stage: 'published', version: 2 });
    expect(published.publishedAt).toBeDefined();
    expect((await source.getDocument('home'))?.document.root[0]?.props.text).toBe('v2');
    expect((await source.listDocuments())[0]?.hasUnpublishedChanges).toBe(false);
  });

  it('creates new documents as unpublished drafts', async () => {
    const source = createMemoryDataSource();
    const saved = await source.saveDraft('new', doc('ignored-key'));
    expect(saved).toMatchObject({ stage: 'draft', version: 1 });
    expect(saved.document.key).toBe('new');
    expect(saved.publishedAt).toBeUndefined();
    expect(await source.getDocument('new')).toBeNull();
    expect(await source.getDocument('new', 'draft')).toMatchObject({ stage: 'draft', version: 1 });
    expect(await source.listDocuments()).toEqual([expect.objectContaining({ key: 'new', hasUnpublishedChanges: true })]);
    expect((await source.listDocuments())[0]).not.toHaveProperty('publishedAt');
  });

  it('rejects a stale baseVersion with a conflict', async () => {
    const source = createMemoryDataSource([doc('home')]);
    await source.saveDraft('home', doc('home', 'v2'), { baseVersion: 1 });
    const error = await failure(source.saveDraft('home', doc('home', 'stale'), { baseVersion: 1 }));
    expect(error).toMatchObject({ code: 'conflict', status: 409 });
    expect((await source.getDocument('home', 'draft'))?.document.root[0]?.props.text).toBe('v2');

    expect(await source.saveDraft('home', doc('home', 'v3'), { baseVersion: 2 })).toMatchObject({ version: 3 });
    expect(await source.saveDraft('home', doc('home', 'v4'))).toMatchObject({ version: 4 });
    expect(await source.saveDraft('fresh', doc('fresh'), { baseVersion: 0 })).toMatchObject({ version: 1 });
    expect(await failure(source.saveDraft('other', doc('other'), { baseVersion: 3 }))).toMatchObject({ code: 'conflict' });
  });

  it('never shares objects with the caller', async () => {
    const source = createMemoryDataSource();
    const input = doc('home');
    const saved = await source.saveDraft('home', input);
    (input.root[0] as { props: Record<string, unknown> }).props.text = 'mutated input';
    saved.document.root[0]!.props.text = 'mutated output';
    expect((await source.getDocument('home', 'draft'))?.document.root[0]?.props.text).toBe('v1');
  });

  it('fails to publish or restore what does not exist', async () => {
    const source = createMemoryDataSource([doc('home')]);
    expect(await failure(source.publish('missing'))).toMatchObject({ code: 'not_found', status: 404 });
    expect(await failure(source.restoreRevision('missing', 'x'))).toMatchObject({ code: 'not_found', status: 404 });
    expect(await failure(source.restoreRevision('home', 'nope'))).toMatchObject({ code: 'not_found', status: 404 });
  });

  it('records revisions, newest first, and restores them as a new draft', async () => {
    const source = createMemoryDataSource();
    expect(await source.listRevisions('home')).toEqual([]);
    await source.saveDraft('home', doc('home', 'one'));
    await source.saveDraft('home', doc('home', 'two'));
    await source.publish('home');
    await source.saveDraft('home', doc('home', 'three'));

    const revisions = await source.listRevisions('home');
    expect(revisions.map((revision) => revision.kind)).toEqual(['draft', 'publish', 'draft', 'draft']);
    expect(new Set(revisions.map((revision) => revision.id)).size).toBe(4);
    const times = revisions.map((revision) => revision.createdAt);
    expect([...times].sort().reverse()).toEqual(times);
    expect(times.every((time) => !Number.isNaN(Date.parse(time)))).toBe(true);

    const restored = await source.restoreRevision('home', revisions[3]!.id);
    expect(restored).toMatchObject({ stage: 'draft', version: 4 });
    expect(restored.document.root[0]?.props.text).toBe('one');
    expect((await source.getDocument('home'))?.document.root[0]?.props.text).toBe('two');
    expect(await source.listRevisions('home')).toHaveLength(5);
  });

  it('deletes documents', async () => {
    const source = createMemoryDataSource([doc('home'), doc('other')]);
    await source.deleteDocument('home');
    await source.deleteDocument('never-existed');
    expect(await source.getDocument('home')).toBeNull();
    expect(await source.listRevisions('home')).toEqual([]);
    expect((await source.listDocuments()).map((summary) => summary.key)).toEqual(['other']);
    expect(await source.saveDraft('home', doc('home'))).toMatchObject({ version: 1 });
  });

  it('stores assets with a usable URL', async () => {
    const source = createMemoryDataSource();
    const first = await source.uploadAsset(new Blob(['hello'], { type: 'image/png' }), 'a.png');
    const second = await source.uploadAsset(new Blob(['<svg/>']), 'b.bin');
    expect(first).toMatchObject({ name: 'a.png', mime: 'image/png', size: 5 });
    expect(first.url).toMatch(/^(blob:|data:image\/png;base64,)/);
    expect(second.mime).toBe('application/octet-stream');
    expect(first.id).not.toBe(second.id);
    expect((await source.listAssets()).map((asset) => asset.name)).toEqual(['b.bin', 'a.png']);

    await source.deleteAsset(first.id);
    await source.deleteAsset('unknown');
    expect((await source.listAssets()).map((asset) => asset.name)).toEqual(['b.bin']);
  });

  it('falls back to data URLs when object URLs are not available', async () => {
    const original = URL.createObjectURL;
    (URL as { createObjectURL?: unknown }).createObjectURL = undefined;
    try {
      const source = createMemoryDataSource();
      expect((await source.uploadAsset(new Blob(['hello'], { type: 'text/plain' }), 'a.txt')).url).toBe('data:text/plain;base64,aGVsbG8=');
      expect((await source.uploadAsset(new Blob(['hi'], { type: 'text/plain' }), 'b.txt')).url).toBe('data:text/plain;base64,aGk=');
      expect((await source.uploadAsset(new Blob(['abc'], { type: 'text/plain' }), 'c.txt')).url).toBe('data:text/plain;base64,YWJj');
      const bytes = new Uint8Array([0, 255, 128, 63, 62]);
      expect((await source.uploadAsset(new Blob([bytes]), 'd.bin')).url).toBe('data:application/octet-stream;base64,AP+APz4=');
    } finally {
      URL.createObjectURL = original;
    }
  });
});

describe('createHttpDataSource', () => {
  const stored = { document: doc('home'), stage: 'published', version: 3, updatedAt: '2026-01-01T00:00:00.000Z' };
  const reply = (body: unknown, status = 200) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  function setup(response: Response | (() => Response | Promise<Response>) = () => reply(stored), options: Partial<Parameters<typeof createHttpDataSource>[0] & object> = {}) {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => (typeof response === 'function' ? response() : response));
    const source = createHttpDataSource({ baseUrl: '/api/loom', fetch: fetchMock as unknown as typeof fetch, ...options });
    const call = (index = 0) => {
      const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit];
      return { url, init, headers: init.headers as Record<string, string> };
    };
    return { source, fetchMock, call };
  }

  it('reads a document, defaulting to the published stage', async () => {
    const { source, call } = setup();
    expect(await source.getDocument('home')).toEqual(stored);
    expect(call().url).toBe('/api/loom/document?key=home&stage=published');
    expect(call().init.method).toBe('GET');
    expect(call().headers.Accept).toBe('application/json');
    expect(call().init.body).toBeUndefined();

    await source.getDocument('blog/2026/hello world?&=', 'draft');
    expect(call(1).url).toBe('/api/loom/document?key=blog%2F2026%2Fhello%20world%3F%26%3D&stage=draft');
  });

  it('returns null for a missing document but throws other errors', async () => {
    expect(await setup(reply({ error: { code: 'not_found', message: 'No such page' } }, 404)).source.getDocument('x')).toBeNull();
    const error = await failure(setup(reply({ error: { code: 'forbidden', message: 'Not yours' } }, 403)).source.getDocument('x', 'draft'));
    expect(error).toMatchObject({ code: 'forbidden', status: 403, message: 'Not yours' });
  });

  it('lists documents, revisions and assets from `items`', async () => {
    const items = [{ key: 'home', updatedAt: 'x', hasUnpublishedChanges: false }];
    const documents = setup(reply({ items }));
    expect(await documents.source.listDocuments()).toEqual(items);
    expect(documents.call().url).toBe('/api/loom/documents');
    expect(documents.call().init.method).toBe('GET');

    const revisions = setup(reply({ items: [{ id: 'r1', createdAt: 'x', kind: 'draft' }] }));
    expect(await revisions.source.listRevisions('a/b')).toEqual([{ id: 'r1', createdAt: 'x', kind: 'draft' }]);
    expect(revisions.call().url).toBe('/api/loom/revisions?key=a%2Fb');

    const assets = setup(reply({ items: [] }));
    expect(await assets.source.listAssets()).toEqual([]);
    expect(assets.call().url).toBe('/api/loom/assets');
    expect(await setup(reply({})).source.listAssets()).toEqual([]);
  });

  it('saves a draft with PUT and an optional baseVersion', async () => {
    const { source, call } = setup(() => reply({ ...stored, stage: 'draft', version: 4 }));
    const document = doc('home', 'new');
    expect(await source.saveDraft('home', document, { baseVersion: 3 })).toMatchObject({ stage: 'draft', version: 4 });
    expect(call().url).toBe('/api/loom/document?key=home');
    expect(call().init.method).toBe('PUT');
    expect(call().headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(call().init.body as string)).toEqual({ document, baseVersion: 3 });

    await source.saveDraft('home', document);
    expect(JSON.parse(call(1).init.body as string)).toEqual({ document });
    await source.saveDraft('home', document, { baseVersion: 0 });
    expect(JSON.parse(call(2).init.body as string)).toEqual({ document, baseVersion: 0 });
  });

  it('throws a conflict when the server answers 409', async () => {
    const { source } = setup(reply({ error: { code: 'conflict', message: 'Someone else saved first' } }, 409));
    const error = await failure(source.saveDraft('home', doc('home'), { baseVersion: 1 }));
    expect(error).toMatchObject({ name: 'LoomError', code: 'conflict', status: 409, message: 'Someone else saved first' });
  });

  it('publishes, restores and deletes with the documented methods and paths', async () => {
    const publish = setup();
    expect(await publish.source.publish('a/b')).toEqual(stored);
    expect(publish.call().url).toBe('/api/loom/document/publish?key=a%2Fb');
    expect(publish.call().init.method).toBe('POST');

    const restore = setup();
    expect(await restore.source.restoreRevision('a/b', 'rev 1')).toEqual(stored);
    expect(restore.call().url).toBe('/api/loom/revisions/restore?key=a%2Fb&id=rev%201');
    expect(restore.call().init.method).toBe('POST');

    const remove = setup(new Response(null, { status: 204 }));
    expect(await remove.source.deleteDocument('a/b')).toBeUndefined();
    expect(remove.call().url).toBe('/api/loom/document?key=a%2Fb');
    expect(remove.call().init.method).toBe('DELETE');

    const removeAsset = setup(new Response(null, { status: 204 }));
    expect(await removeAsset.source.deleteAsset('as1')).toBeUndefined();
    expect(removeAsset.call().url).toBe('/api/loom/assets?id=as1');
    expect(removeAsset.call().init.method).toBe('DELETE');
  });

  it('uploads assets as multipart form data in the `file` field', async () => {
    const record = { id: 'as1', url: '/api/loom/assets/file/as1/a.png', name: 'a.png', mime: 'image/png', size: 5, createdAt: 'x' };
    const { source, call } = setup(reply(record));
    expect(await source.uploadAsset(new Blob(['hello'], { type: 'image/png' }), 'a.png')).toEqual(record);
    expect(call().url).toBe('/api/loom/assets');
    expect(call().init.method).toBe('POST');
    expect(call().headers['Content-Type']).toBeUndefined();
    const form = call().init.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    const file = form.get('file') as File;
    expect(file.name).toBe('a.png');
    expect(file.type).toBe('image/png');
    expect(await file.text()).toBe('hello');
  });

  it('maps error bodies and bare statuses to LoomError', async () => {
    const cases: Array<[Response, string, number, string?]> = [
      [reply({ error: { code: 'unauthorized', message: 'Sign in' } }, 401), 'unauthorized', 401, 'Sign in'],
      [reply({ error: { code: 'too_large', message: 'Too big' } }, 413), 'too_large', 413, 'Too big'],
      [reply({ error: { code: 'invalid', message: 'Bad document' } }, 400), 'invalid', 400, 'Bad document'],
      [reply({ error: { code: 'made_up', message: 'Odd' } }, 403), 'forbidden', 403, 'Odd'],
      [reply({ nothing: true }, 401), 'unauthorized', 401],
      [new Response('<html>Bad gateway</html>', { status: 502 }), 'internal', 502],
      [new Response('nope', { status: 404 }), 'not_found', 404],
      [new Response(null, { status: 409 }), 'conflict', 409],
      [new Response('', { status: 413 }), 'too_large', 413],
      [new Response('', { status: 422 }), 'invalid', 422],
      [new Response('', { status: 415 }), 'unsupported', 415],
      [new Response('', { status: 500 }), 'internal', 500],
    ];
    for (const [response, code, status, message] of cases) {
      const error = await failure(setup(response).source.publish('home'));
      expect(error).toMatchObject({ code, status });
      if (message) expect(error.message).toBe(message);
      else expect(error.message).toContain(String(status));
    }
    expect(await failure(setup(new Response('', { status: 404 })).source.deleteDocument('x'))).toMatchObject({ code: 'not_found' });
    expect(await failure(setup(new Response('', { status: 403 })).source.listDocuments())).toMatchObject({ code: 'forbidden' });
  });

  it('wraps network failures', async () => {
    const { source } = setup(() => {
      throw new TypeError('Failed to fetch');
    });
    expect(await failure(source.listDocuments())).toMatchObject({ code: 'internal', status: 0, message: 'Failed to fetch' });
  });

  it('sends extra headers (sync or async) and credentials', async () => {
    const sync = setup(undefined, { headers: () => ({ Authorization: 'Bearer t1' }), credentials: 'include' });
    await sync.source.saveDraft('home', doc('home'));
    expect(sync.call().headers).toMatchObject({ Authorization: 'Bearer t1', 'Content-Type': 'application/json', Accept: 'application/json' });
    expect(sync.call().init.credentials).toBe('include');

    const headers = vi.fn(async () => ({ 'X-Token': 't2' }));
    const asynchronous = setup(undefined, { headers });
    await asynchronous.source.getDocument('home');
    await asynchronous.source.getDocument('home');
    expect(asynchronous.call(1).headers['X-Token']).toBe('t2');
    expect(headers).toHaveBeenCalledTimes(2);
    expect('credentials' in asynchronous.call().init).toBe(false);
  });

  it('accepts a bare base URL, trims trailing slashes and uses the global fetch', async () => {
    const globalFetch = vi.fn(async () => reply({ items: [] }));
    vi.stubGlobal('fetch', globalFetch);
    try {
      await createHttpDataSource('https://cms.example.com/loom///').listDocuments();
      expect(globalFetch.mock.calls[0]?.[0 as never]).toBe('https://cms.example.com/loom/documents');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reports a missing fetch implementation', async () => {
    vi.stubGlobal('fetch', undefined);
    try {
      expect(await failure(createHttpDataSource('/api').listDocuments())).toMatchObject({ code: 'unsupported' });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
