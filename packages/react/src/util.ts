import { sanitizeUrl, type MediaValue, type NodeMeta, type LoomConfig } from '@mimicak/pageloom-core';

export function joinClass(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/** `data-<prefix>-<name>` */
export function dataAttr(config: LoomConfig, name: string): string {
  return `data-${config.classPrefix}-${name}`;
}

/** Makes CSS safe to place inside a `<style>` element (it cannot close the element). */
export function safeCss(css: string): string {
  return css.replace(/<\/(?=style)/gi, '<\\/').replace(/<!--/g, '<\\!--');
}

export interface LinkAttrs {
  href: string;
  target?: '_blank';
  rel?: string;
}

/** Anchor attributes for a stored link value (or plain URL string); null when there is no safe URL. */
export function linkAttrs(link: unknown): LinkAttrs | null {
  if (!link) return null;
  const value = (typeof link === 'string' ? { href: link } : link) as {
    href?: unknown;
    target?: unknown;
    rel?: unknown;
  };
  if (typeof value.href !== 'string' || !value.href.trim()) return null;
  const href = sanitizeUrl(value.href.trim());
  if (!href) return null;
  const blank = value.target === '_blank';
  const tokens = new Set<string>();
  if (typeof value.rel === 'string') {
    for (const token of value.rel.split(/\s+/)) if (/^[a-z-]+$/i.test(token)) tokens.add(token.toLowerCase());
  }
  if (blank) {
    tokens.add('noopener');
    tokens.add('noreferrer');
  }
  const attrs: LinkAttrs = { href };
  if (blank) attrs.target = '_blank';
  if (tokens.size) attrs.rel = [...tokens].join(' ');
  return attrs;
}

/** Safe URL of a stored media value (or plain URL string); '' when missing or unsafe. */
export function mediaUrl(media: unknown): string {
  const url = typeof media === 'string' ? media : (media as Partial<MediaValue> | null | undefined)?.url;
  if (typeof url !== 'string' || !url.trim()) return '';
  return sanitizeUrl(url.trim(), { allowDataImages: true });
}

export function mediaAlt(media: unknown, fallback = ''): string {
  const alt = (media as Partial<MediaValue> | null | undefined)?.alt;
  return typeof alt === 'string' && alt ? alt : fallback;
}

/**
 * For `mapProps`: the safe URL of a stored `media` value (or of a plain URL
 * string). Returns '' when there is none or when the URL is not safe to use.
 */
export function mediaSrc(media: unknown): string {
  return mediaUrl(media);
}

export interface MediaProps {
  src: string;
  alt: string;
  width?: number;
  height?: number;
}

/**
 * For `mapProps`: `<img>` props from a stored `media` value, or null when it
 * holds no usable URL. `width` and `height` are included when they are stored.
 */
export function mediaProps(media: unknown, fallbackAlt = ''): MediaProps | null {
  const src = mediaUrl(media);
  if (!src) return null;
  const props: MediaProps = { src, alt: mediaAlt(media, fallbackAlt) };
  const value = media as Partial<MediaValue> | null | undefined;
  if (typeof value?.width === 'number' && value.width > 0) props.width = value.width;
  if (typeof value?.height === 'number' && value.height > 0) props.height = value.height;
  return props;
}

/**
 * For `mapProps`: anchor props from a stored `link` value (or a plain URL
 * string). Always an object, so it can be spread: `{ href, target?, rel? }`
 * for a usable link and `{}` otherwise. Unsafe URLs (`javascript:` and the
 * like) are dropped and `target="_blank"` gets `rel="noopener noreferrer"`.
 */
export function linkProps(link: unknown): Partial<LinkAttrs> {
  return linkAttrs(link) ?? {};
}

/** Stored repeater value as an array of objects (anything else is dropped). */
export function toArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value.filter((item) => item !== null && typeof item === 'object') as T[]) : [];
}

export function toText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return '';
}

export function toNumber(value: unknown, fallback: number): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

/** Numbers (and numeric strings) become px lengths; other strings pass through. */
export function px(value: unknown, fallback?: string): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return `${value}px`;
  if (typeof value === 'string' && value.trim()) {
    const text = value.trim();
    return /^-?[\d.]+$/.test(text) ? `${text}px` : text;
  }
  return fallback;
}

const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'poster', 'cite', 'data', 'ping']);
const BLOCKED_ATTRIBUTES = new Set(['style', 'class', 'classname', 'id', 'srcdoc', 'srcset', 'ref', 'key']);

/** Extra HTML attributes from `meta.attributes`, with unsafe names and URLs dropped. */
export function metaAttributes(config: LoomConfig, meta: NodeMeta | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const attributes = meta?.attributes;
  if (!attributes || typeof attributes !== 'object') return out;
  const reserved = `data-${config.classPrefix}-`;
  for (const [rawName, rawValue] of Object.entries(attributes)) {
    const name = rawName.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_.-]*$/.test(name)) continue;
    if (name.startsWith('on') || BLOCKED_ATTRIBUTES.has(name) || name.startsWith(reserved)) continue;
    let value = typeof rawValue === 'string' ? rawValue : String(rawValue ?? '');
    if (URL_ATTRIBUTES.has(name)) {
      value = sanitizeUrl(value);
      if (!value) continue;
    }
    out[name] = value;
  }
  return out;
}
