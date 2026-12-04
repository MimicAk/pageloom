import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_ASSET_TYPES,
  createFileAssetStore,
  createMemoryAssetStore,
  readImageSize,
  sanitizeAssetName,
  sniffAssetType,
} from '../src/index';
import type { AssetFile } from '../src/index';
import { samples } from './helpers';

// Disk and network tests share the machine with other work; the default 5 s is too tight.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const text = (value: string) => new TextEncoder().encode(value);

async function bodyBytes(file: AssetFile): Promise<Uint8Array> {
  return new Uint8Array(await new Response(file.body as BodyInit).arrayBuffer());
}

describe('sniffAssetType', () => {
  it('recognises each known format by its bytes', () => {
    expect(sniffAssetType(samples.png)?.mime).toBe('image/png');
    expect(sniffAssetType(samples.jpeg)?.mime).toBe('image/jpeg');
    expect(sniffAssetType(samples.gif)?.mime).toBe('image/gif');
    expect(sniffAssetType(samples.webp)?.mime).toBe('image/webp');
    expect(sniffAssetType(samples.avif)?.mime).toBe('image/avif');
    expect(sniffAssetType(samples.mp4)?.mime).toBe('video/mp4');
    expect(sniffAssetType(samples.webm)?.mime).toBe('video/webm');
    expect(sniffAssetType(samples.pdf)?.mime).toBe('application/pdf');
    expect(sniffAssetType(samples.svg)?.mime).toBe('image/svg+xml');
    expect(sniffAssetType(text('  <svg viewBox="0 0 1 1"/>'))?.mime).toBe('image/svg+xml');
    expect(sniffAssetType(text('<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x"><svg/>'))?.mime).toBe('image/svg+xml');
  });

  it('returns null for everything else', () => {
    for (const sample of [samples.html, samples.exe, samples.heic, samples.mkv]) expect(sniffAssetType(sample)).toBeNull();
    const others = [
      '',
      'plain text',
      '<html><svg></svg></html>',
      '<svgx>',
      '<?php echo 1; ?>',
      '#!/bin/sh\nrm -rf /',
      'GIF8',
      'RIFF1234WAVEfmt ',
      '{"json":true}',
      'PK\u0003\u0004 zip',
    ];
    for (const other of others) expect(sniffAssetType(text(other))).toBeNull();
    expect(sniffAssetType(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(sniffAssetType(new Uint8Array([0, 0, 0, 0x18, ...text('ftypqt  ')]))).toBeNull();
    expect(sniffAssetType(new Uint8Array([0, 0, 0, 0x18, ...text('ftypM4A \u0000\u0000\u0000\u0000isom')]))).toBeNull();
  });

  it('does not accept SVG, PDF or anything unknown by default', () => {
    expect([...DEFAULT_ASSET_TYPES].sort()).toEqual(
      ['image/avif', 'image/gif', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'],
    );
  });
});

describe('readImageSize', () => {
  it('reads sizes and tolerates truncated files', () => {
    expect(readImageSize(samples.png, 'image/png')).toEqual({ width: 3, height: 2 });
    expect(readImageSize(samples.jpeg, 'image/jpeg')).toEqual({ width: 4, height: 5 });
    expect(readImageSize(samples.gif, 'image/gif')).toEqual({ width: 7, height: 9 });
    expect(readImageSize(samples.webp, 'image/webp')).toEqual({ width: 10, height: 20 });
    expect(readImageSize(samples.mp4, 'video/mp4')).toBeNull();
    for (const [sample, mime] of [
      [samples.png, 'image/png'],
      [samples.jpeg, 'image/jpeg'],
      [samples.gif, 'image/gif'],
      [samples.webp, 'image/webp'],
    ] as const) {
      for (let length = 0; length < sample.length; length += 3) {
        expect(() => readImageSize(sample.subarray(0, length), mime)).not.toThrow();
      }
    }
    // A JPEG whose segment length points past the end, or is zero, must not loop.
    expect(readImageSize(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 'image/jpeg')).toBeNull();
  });
});

describe('sanitizeAssetName', () => {
  it('always gives a plain name with the given extension', () => {
    const inputs = ['', undefined, null, 42, '/', '\\', '..', '../..', 'C:\\x\\y.exe', 'a/b/c.tar.gz', '   ', '\u0000\u0001', '.', 'CON', 'x'.repeat(500)];
    for (const input of inputs) {
      const name = sanitizeAssetName(input, 'png');
      expect(name).toMatch(/^[A-Za-z0-9_-]{1,80}\.png$/);
    }
    expect(sanitizeAssetName('Summer Sale — Banner (final).JPEG', 'jpg')).toBe('Summer-Sale-Banner-final.jpg');
    expect(sanitizeAssetName('a/b/c.tar.gz', 'pdf')).toBe('c-tar.pdf');
  });
});

describe.each([
  ['memory', async () => ({ store: createMemoryAssetStore({ publicUrl: 'https://cdn.example.com/files/' }), dir: '' })],
  [
    'file',
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'loom-assets-'));
      return { store: createFileAssetStore({ dir: join(dir, 'uploads'), publicUrl: 'https://cdn.example.com/files/' }), dir };
    },
  ],
] as const)('%s asset store', (_name, create) => {
  let dir = '';
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = '';
  });
  const make = async () => {
    const made = await create();
    dir = made.dir;
    return made.store;
  };

  it('stores, lists, reads and deletes', async () => {
    const store = await make();
    expect(await store.list()).toEqual([]);

    const record = await store.put({ data: samples.png, name: 'photo.png', mime: 'image/png', width: 3, height: 2 });
    expect(record).toMatchObject({ name: 'photo.png', mime: 'image/png', size: samples.png.byteLength, width: 3, height: 2 });
    expect(record.id).toMatch(/^[a-f0-9]{32}$/);
    expect(record.url).toBe(`https://cdn.example.com/files/${record.id}/photo.png`);
    expect(Number.isNaN(Date.parse(record.createdAt))).toBe(false);

    const second = await store.put({ data: samples.mp4, name: 'clip.mp4', mime: 'video/mp4' });
    expect(second.id).not.toBe(record.id);
    expect(second.width).toBeUndefined();
    expect((await store.list()).map((r) => r.id).sort()).toEqual([record.id, second.id].sort());

    const file = await store.read(record.id);
    expect(file?.record).toEqual(record);
    expect(await bodyBytes(file!)).toEqual(samples.png);

    await store.delete(record.id);
    expect(await store.read(record.id)).toBeNull();
    expect((await store.list()).map((r) => r.id)).toEqual([second.id]);
    await store.delete(record.id);
  });

  it('sanitises names itself and only answers to ids it issued', async () => {
    const store = await make();
    const record = await store.put({ data: samples.gif, name: '../../../etc/cron.d/job.sh', mime: 'image/gif' });
    expect(record.name).toBe('job.gif');

    for (const id of ['', '.', '..', '../..', `../${record.id}`, `${record.id}/..`, `${record.id}/data`, record.id.toUpperCase(), `${record.id}0`, 'C:\\', '/etc/passwd', '%2e%2e', 'nul']) {
      expect(await store.read(id)).toBeNull();
      await store.delete(id);
    }
    expect(await store.list()).toHaveLength(1);
    expect(await store.read(record.id)).not.toBeNull();
  });
});

describe('file asset store on disk', () => {
  let dir = '';
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('keeps uploads under generated ids and ignores stray entries', async () => {
    dir = await mkdtemp(join(tmpdir(), 'loom-assets-disk-'));
    const uploads = join(dir, 'uploads');
    const store = createFileAssetStore({ dir: uploads, publicUrl: '/files' });
    const record = await store.put({ data: samples.webm, name: 'evil.php', mime: 'video/webm' });

    expect(await readdir(dir)).toEqual(['uploads']);
    expect(await readdir(uploads)).toEqual([record.id]);
    expect((await readdir(join(uploads, record.id))).sort()).toEqual(['data', 'meta.json']);

    await writeFile(join(uploads, 'notes.txt'), 'not an upload');
    await writeFile(join(dir, 'outside.txt'), 'outside');
    expect(await store.list()).toEqual([record]);
    await store.delete('../outside.txt');
    await store.delete('notes.txt');
    expect((await readdir(dir)).sort()).toEqual(['outside.txt', 'uploads']);
    expect((await readdir(uploads)).sort()).toEqual([record.id, 'notes.txt'].sort());
  });

  it('applies a changed publicUrl to existing uploads', async () => {
    dir = await mkdtemp(join(tmpdir(), 'loom-assets-url-'));
    const record = await createFileAssetStore({ dir, publicUrl: '/old' }).put({ data: samples.png, name: 'a.png', mime: 'image/png' });
    const moved = createFileAssetStore({ dir, publicUrl: 'https://cdn.example.com/loom' });
    expect((await moved.list())[0]?.url).toBe(`https://cdn.example.com/loom/${record.id}/a.png`);
  });

  it('requires dir and publicUrl', () => {
    expect(() => createFileAssetStore({ dir: '', publicUrl: '/x' })).toThrow(/dir/);
    expect(() => createFileAssetStore({ dir: 'x', publicUrl: '' })).toThrow(/publicUrl/);
  });
});
