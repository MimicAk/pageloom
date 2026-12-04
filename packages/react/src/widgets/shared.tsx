import { useEffect, useState, type ElementType } from 'react';
import { sanitizeUrl } from '@mimicak/pageloom-core';
import type { FormSubmission } from '../types';
import type { WidgetKit } from './kit';

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

/** Options of a "title tag" select: the six heading levels plus `extra` tags. */
export function tagOptions(extra: string[] = []): Array<{ label: string; value: string }> {
  return [...HEADING_TAGS, ...extra].map((tag) => ({
    label: /^h[1-6]$/.test(tag) ? tag.toUpperCase() : `<${tag}>`,
    value: tag,
  }));
}

/** A stored tag name, when it is a heading level or one of `extra`; otherwise `fallback`. */
export function safeTag(tag: unknown, fallback: string, extra: string[] = []): ElementType {
  return (typeof tag === 'string' && (HEADING_TAGS.includes(tag) || extra.includes(tag)) ? tag : fallback) as ElementType;
}

export const RATIO_OPTIONS = [
  { label: 'Natural', value: 'auto' },
  { label: '16:9', value: '16 / 9' },
  { label: '4:3', value: '4 / 3' },
  { label: '3:2', value: '3 / 2' },
  { label: '1:1', value: '1 / 1' },
  { label: '3:4', value: '3 / 4' },
  { label: '21:9', value: '21 / 9' },
];
const RATIOS = new Set(RATIO_OPTIONS.map((option) => option.value));

export function safeRatio(ratio: unknown, fallback = 'auto'): string {
  return typeof ratio === 'string' && RATIOS.has(ratio) ? ratio : fallback;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** A CSS colour that is safe inside an inline custom property (no `;`, braces or `url(`). */
export function safeColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text || text.length > 120 || /[;{}<>]|url\s*\(/i.test(text)) return undefined;
  return text;
}

/** A length such as `480px`, `70vh` or `30rem`; anything else is dropped. */
export function safeLength(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return `${value}px`;
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (/^\d+(\.\d+)?$/.test(text)) return `${text}px`;
  return /^\d+(\.\d+)?(px|rem|em|vh|svh|dvh|lvh|vw|%|ch)$/.test(text) ? text : undefined;
}

/** `About us!` -> `about-us`. Letters of any script are kept. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/** An HTML id made from user text: starts with a letter, no white space. '' when nothing usable remains. */
export function safeId(value: unknown): string {
  if (typeof value !== 'string') return '';
  const id = value.trim().replace(/^#/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '');
  if (!id) return '';
  return /^\p{L}/u.test(id) ? id : `a-${id}`;
}

const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);
const LINE_SEPARATORS = new RegExp('[' + LS + PS + ']', 'g');
const LS_ESCAPE = String.fromCharCode(92) + 'u2028';
const PS_ESCAPE = String.fromCharCode(92) + 'u2029';

/**
 * Structured data for search engines. `<`, `>` and `&` are written as escapes,
 * so the JSON can never end the script element it sits in.
 */
export function JsonLd({ data }: { data: unknown }) {
  const json = JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(LINE_SEPARATORS, (char) => (char === LS ? LS_ESCAPE : PS_ESCAPE));
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

/** True once the browser reports `prefers-reduced-motion: reduce`. False on the server and on first render. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return reduced;
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** True after the first client render: for output that must not differ between server and browser. */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

/** Copies text to the clipboard. Resolves to whether it worked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the selection-based copy.
  }
  if (typeof document === 'undefined') return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let done = false;
  try {
    done = document.execCommand('copy');
  } catch {
    done = false;
  }
  area.remove();
  return done;
}

/**
 * Delivers a submission the way the `form` widget does: to the provider's
 * `onFormSubmit` when there is one, otherwise as JSON to the action URL.
 * Throws when neither exists or the delivery fails.
 */
export async function deliverSubmission(k: WidgetKit, submission: FormSubmission): Promise<void> {
  const handler = k.options.onFormSubmit;
  if (handler) {
    if ((await handler(submission)) === false) throw new Error('The submission was rejected.');
    return;
  }
  const action = sanitizeUrl(submission.action);
  if (!action) throw new Error('This form has no action URL and the site has no onFormSubmit handler.');
  const response = await fetch(action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(submission),
  });
  if (!response.ok) throw new Error(`The server answered ${response.status}.`);
}

export const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),iframe,audio[controls],video[controls],[contenteditable="true"],[tabindex]:not([tabindex="-1"])';
