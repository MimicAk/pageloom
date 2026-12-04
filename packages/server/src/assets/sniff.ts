/**
 * File type detection from the bytes themselves. The type a browser sends with
 * an upload is whatever the uploader wants it to be, so it is never used.
 */

export interface SniffedType {
  mime: string;
  /** Canonical extension, without the dot. */
  ext: string;
}

/** Every type this package can recognise. What is accepted is a separate allow-list. */
export const KNOWN_ASSET_TYPES: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
};

/** Accepted when the host sets nothing. SVG and PDF are opt-in. */
export const DEFAULT_ASSET_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'video/mp4',
  'video/webm',
];

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, Math.min(end, bytes.length)));

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((value, i) => bytes[offset + i] === value);

const BOM = new RegExp(`^${String.fromCharCode(0xfeff)}`);

const MP4_BRANDS = new Set([
  'isom', 'iso2', 'iso3', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'dash', 'mmp4', 'msnv', 'MSNV',
]);

function sniffIsoMedia(bytes: Uint8Array): SniffedType | null {
  if (bytes.length < 16 || ascii(bytes, 4, 8) !== 'ftyp') return null;
  const boxSize = ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0;
  const end = Math.min(bytes.length, Math.max(16, Math.min(boxSize, 256)));
  const brands = [ascii(bytes, 8, 12)];
  for (let i = 16; i + 4 <= end; i += 4) brands.push(ascii(bytes, i, i + 4));
  if (brands.includes('avif') || brands.includes('avis')) return { mime: 'image/avif', ext: 'avif' };
  // Decide by the major brand only, so HEIC, QuickTime and audio files are not taken for MP4.
  if (MP4_BRANDS.has(brands[0]!)) return { mime: 'video/mp4', ext: 'mp4' };
  return null;
}

function sniffSvg(bytes: Uint8Array): SniffedType | null {
  const head = Buffer.from(bytes.subarray(0, 4096)).toString('utf8').replace(BOM, '');
  // Skip the XML declaration, comments and the doctype, then the root element must be <svg>.
  const body = head.replace(/^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*/i, '');
  return /^<svg[\s/>]/i.test(body) ? { mime: 'image/svg+xml', ext: 'svg' } : null;
}

/** Returns the detected type, or `null` when the bytes are none of the known types. */
export function sniffAssetType(bytes: Uint8Array): SniffedType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: 'image/png', ext: 'png' };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', ext: 'jpg' };
  const head6 = ascii(bytes, 0, 6);
  if (head6 === 'GIF87a' || head6 === 'GIF89a') return { mime: 'image/gif', ext: 'gif' };
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }
  if (head6.startsWith('%PDF-')) return { mime: 'application/pdf', ext: 'pdf' };
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    // EBML container: WebM only when the doctype says so (plain Matroska is not accepted).
    return ascii(bytes, 0, 64).includes('webm') ? { mime: 'video/webm', ext: 'webm' } : null;
  }
  return sniffIsoMedia(bytes) ?? sniffSvg(bytes);
}

const u16be = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const u16le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u24le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);

/** Pixel size for PNG, GIF, JPEG and WebP. Other types, and files it cannot read, give `null`. */
export function readImageSize(bytes: Uint8Array, mime: string): { width: number; height: number } | null {
  let size: { width: number; height: number } | null = null;
  if (mime === 'image/png' && bytes.length >= 24 && ascii(bytes, 12, 16) === 'IHDR') {
    size = { width: (u16be(bytes, 16) << 16) | u16be(bytes, 18), height: (u16be(bytes, 20) << 16) | u16be(bytes, 22) };
  } else if (mime === 'image/gif' && bytes.length >= 10) {
    size = { width: u16le(bytes, 6), height: u16le(bytes, 8) };
  } else if (mime === 'image/webp' && bytes.length >= 30) {
    const chunk = ascii(bytes, 12, 16);
    if (chunk === 'VP8 ') size = { width: u16le(bytes, 26) & 0x3fff, height: u16le(bytes, 28) & 0x3fff };
    else if (chunk === 'VP8L') {
      const bits = (bytes[21]! | (bytes[22]! << 8) | (bytes[23]! << 16) | (bytes[24]! << 24)) >>> 0;
      size = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    } else if (chunk === 'VP8X') size = { width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1 };
  } else if (mime === 'image/jpeg') {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) break;
      const marker = bytes[i + 1]!;
      if (marker === 0xff) {
        i += 1;
        continue;
      }
      const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) {
        size = { width: u16be(bytes, i + 7), height: u16be(bytes, i + 5) };
        break;
      }
      i += 2 + u16be(bytes, i + 2);
    }
  }
  return size && size.width > 0 && size.height > 0 ? size : null;
}

/**
 * A display name that is safe in a URL path, a header and a file listing:
 * letters, digits, `_` and `-` only, never a path, with exactly one dot: the one
 * before the extension of the detected type whatever the uploader called the file.
 */
export function sanitizeAssetName(name: unknown, ext: string): string {
  const raw = typeof name === 'string' ? name : '';
  const base = raw.split(/[/\\]/).pop() ?? '';
  const stem = base
    .replace(/[.][A-Za-z0-9]{1,8}$/, '')
    .normalize('NFKD')
    // Drop the accents NFKD split off, so "é" becomes "e" rather than "e-".
    .replace(/\p{M}+/gu, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 80);
  return `${stem || 'file'}.${ext}`;
}
