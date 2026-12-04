import { walkDocument } from './tree';
import type { BreakpointDef, NodeMeta, NodeStyle, LoomConfig, LoomDocument } from './types';

// --- class names -------------------------------------------------------------

const toClassPart = (value: string): string => String(value).replace(/[^A-Za-z0-9_-]+/g, '-');

/** `lm-n-<id>`: the class that carries a node's own styles. */
export function nodeClass(config: LoomConfig, nodeId: string): string {
  return `${config.classPrefix}-n-${toClassPart(nodeId)}`;
}

/** `lm-w-<type>` with `/` and other unsafe characters turned into `-`. */
export function widgetClass(config: LoomConfig, type: string): string {
  return `${config.classPrefix}-w-${toClassPart(type)}`;
}

/** `lm-e-<id>`: the class that carries the styles of an `<Editable>` override. */
export function editableClass(config: LoomConfig, editableId: string): string {
  return `${config.classPrefix}-e-${toClassPart(editableId)}`;
}

// --- declarations ------------------------------------------------------------

/** Properties whose numeric values are written without a unit. */
const UNITLESS = new Set([
  'animation-iteration-count',
  'aspect-ratio',
  'column-count',
  'columns',
  'fill-opacity',
  'flex',
  'flex-grow',
  'flex-shrink',
  'flood-opacity',
  'font-weight',
  'grid-area',
  'grid-column',
  'grid-column-end',
  'grid-column-start',
  'grid-row',
  'grid-row-end',
  'grid-row-start',
  'line-clamp',
  'line-height',
  'opacity',
  'order',
  'orphans',
  'scale',
  'stop-opacity',
  'stroke-opacity',
  'tab-size',
  'widows',
  'z-index',
  'zoom',
  '-webkit-line-clamp',
  '-webkit-box-flex',
  '-webkit-flex',
]);

function toPropertyName(property: string): string | null {
  if (property.startsWith('--')) return /^--[A-Za-z0-9_-]+$/.test(property) ? property : null;
  let name = property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  if (name.startsWith('ms-')) name = `-${name}`;
  return /^-?[a-z][a-z0-9-]*$/.test(name) ? name : null;
}

/**
 * Makes a declaration value safe to place inside a rule: comments and control characters are
 * removed, the value ends at the first `;` or `}` that is not inside a string or parentheses, and
 * values that open a block, leave a string open or carry script (`expression()`, `javascript:`)
 * are dropped altogether.
 */
function cleanValue(raw: string): string | null {
  let value = raw.replace(/\/\*[\s\S]*?(\*\/|$)/g, ' ').replace(/[\u0000-\u001f\u007f]+/g, ' ');
  let out = '';
  let quote = '';
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const char = value[i] as string;
    if (char === '\\') {
      if (i === value.length - 1) break;
      out += char + (value[i + 1] as string);
      i++;
      continue;
    }
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '(') {
      depth++;
    } else if (char === ')') {
      if (depth === 0) continue;
      depth--;
    } else if (char === '{') {
      return null;
    } else if ((char === ';' || char === '}') && depth === 0) {
      break;
    } else if (char === '}') {
      return null;
    }
    out += char;
  }
  if (quote) return null;
  out += ')'.repeat(depth);
  value = out.trim();
  if (value === '') return null;
  const unescaped = value.replace(/\\([0-9a-fA-F]{1,6}\s?|.)/g, (_, body: string) => {
    const hex = /^[0-9a-fA-F]+/.exec(body);
    if (!hex) return body;
    const code = parseInt(hex[0], 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
  if (/expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding/i.test(unescaped)) return null;
  return value.replace(/<\//g, '<\\/').replace(/<!--|-->/g, '');
}

/**
 * camelCase declarations to a CSS declaration block body, e.g. `font-size:16px;color:red`.
 * Numbers get `px` except on unitless properties (`opacity`, `lineHeight`, `zIndex`, ...) and custom
 * properties. Empty values, invalid property names and unsafe values are left out.
 */
export function declarationsToCss(declarations: Record<string, string | number>): string {
  const parts: string[] = [];
  for (const [property, raw] of Object.entries(declarations ?? {})) {
    const name = toPropertyName(property);
    if (!name) continue;
    let value: string | null;
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) continue;
      value = raw === 0 || name.startsWith('--') || UNITLESS.has(name) ? String(raw) : `${raw}px`;
    } else if (typeof raw === 'string') {
      value = cleanValue(raw);
    } else {
      continue;
    }
    if (value === null) continue;
    parts.push(`${name}:${value}`);
  }
  return parts.join(';');
}

// --- rules -------------------------------------------------------------------

/** Breakpoints that have a `maxWidth`, widest first. */
function responsiveBreakpoints(config: LoomConfig): Array<BreakpointDef & { maxWidth: number }> {
  return config.breakpoints
    .filter((bp): bp is BreakpointDef & { maxWidth: number } => typeof bp.maxWidth === 'number')
    .sort((a, b) => b.maxWidth - a.maxWidth);
}

const rule = (selector: string, body: string): string => (body ? `${selector}{${body}}` : '');

/**
 * CSS for one style object under a selector: the base rule, a `:hover` rule, then one
 * `@media (max-width:<n>px)` block per breakpoint, widest first, so narrower breakpoints win.
 * Declarations stored under the base breakpoint's id in `responsive` are merged into the base rule.
 */
export function compileStyle(config: LoomConfig, selector: string, style: NodeStyle | undefined): string {
  if (!style) return '';
  const out: string[] = [];
  const baseId = config.breakpoints[0]?.id;
  const base = baseId && style.responsive?.[baseId] ? { ...style.base, ...style.responsive[baseId] } : style.base;
  if (base) out.push(rule(selector, declarationsToCss(base)));
  if (style.hover) out.push(rule(`${selector}:hover`, declarationsToCss(style.hover)));
  if (style.responsive) {
    for (const bp of responsiveBreakpoints(config)) {
      const declarations = style.responsive[bp.id];
      if (!declarations || bp.id === baseId) continue;
      const body = rule(selector, declarationsToCss(declarations));
      if (body) out.push(`@media (max-width:${bp.maxWidth}px){${body}}`);
    }
  }
  return out.filter(Boolean).join('\n');
}

/**
 * Rules that hide a selector on the given breakpoints only. Each breakpoint covers the widths
 * from just above the next narrower breakpoint up to its own `maxWidth` (no upper limit on the base).
 */
function compileHidden(config: LoomConfig, selector: string, hiddenOn: string[] | undefined): string {
  if (!Array.isArray(hiddenOn) || hiddenOn.length === 0) return '';
  const ordered = responsiveBreakpoints(config);
  const baseId = config.breakpoints[0]?.id;
  const out: string[] = [];
  const body = `${selector}{display:none !important}`;
  if (baseId !== undefined && hiddenOn.includes(baseId)) {
    const widest = ordered[0];
    out.push(widest ? `@media (min-width:${widest.maxWidth + 1}px){${body}}` : body);
  }
  ordered.forEach((bp, index) => {
    if (!hiddenOn.includes(bp.id)) return;
    const narrower = ordered[index + 1];
    const min = narrower ? `(min-width:${narrower.maxWidth + 1}px) and ` : '';
    out.push(`@media ${min}(max-width:${bp.maxWidth}px){${body}}`);
  });
  return out.join('\n');
}

// --- user CSS ----------------------------------------------------------------

/** Reads a CSS identifier at `start`, decoding escapes. */
function readIdent(css: string, start: number): { name: string; end: number } {
  let name = '';
  let i = start;
  while (i < css.length) {
    const char = css[i] as string;
    if (char === '\\') {
      const hex = /^[0-9a-fA-F]{1,6}/.exec(css.slice(i + 1, i + 7));
      if (hex) {
        name += String.fromCodePoint(Math.min(parseInt(hex[0], 16), 0x10ffff) || 0xfffd);
        i += 1 + hex[0].length;
        if (/\s/.test(css[i] ?? '')) i++;
      } else {
        name += css[i + 1] ?? '';
        i += 2;
      }
    } else if (/[A-Za-z0-9_-]/.test(char) || char.charCodeAt(0) > 0x7f) {
      name += char;
      i++;
    } else {
      break;
    }
  }
  return { name, end: i };
}

/**
 * Makes author-written CSS safe to embed in a `<style>` element and keeps it from swallowing the
 * rules that follow it:
 * - `</` can no longer end the style element (written as `<\/`), `<!--` and `-->` are removed;
 * - every `@import` is removed (it could pull a remote stylesheet into the page, and it is not
 *   valid in the middle of a stylesheet anyway), including escaped spellings such as `@\69mport`;
 * - unclosed comments, strings and blocks are closed, stray `}` are dropped.
 */
export function sanitizeCss(css: unknown): string {
  if (typeof css !== 'string' || css.trim() === '') return '';
  const input = css.replace(/\u0000/g, '');
  let out = '';
  let depth = 0;
  let i = 0;
  while (i < input.length) {
    const char = input[i] as string;
    if (char === '/' && input[i + 1] === '*') {
      const end = input.indexOf('*/', i + 2);
      i = end < 0 ? input.length : end + 2;
      continue;
    }
    if (char === '"' || char === "'") {
      let j = i + 1;
      let closed = false;
      while (j < input.length) {
        const c = input[j] as string;
        if (c === '\\') {
          j += 2;
          continue;
        }
        if (c === '\n') break;
        j++;
        if (c === char) {
          closed = true;
          break;
        }
      }
      out += closed ? input.slice(i, j) : `${input.slice(i, Math.min(j, input.length)).replace(/\\$/, '')}${char}`;
      i = j;
      continue;
    }
    if (char === '\\') {
      if (i + 1 >= input.length) break;
      out += char + (input[i + 1] as string);
      i += 2;
      continue;
    }
    if (char === '@') {
      const ident = readIdent(input, i + 1);
      if (ident.name.toLowerCase() === 'import') {
        i = skipStatement(input, ident.end);
        continue;
      }
      out += input.slice(i, ident.end);
      i = Math.max(ident.end, i + 1);
      continue;
    }
    if (char === '{') depth++;
    if (char === '}') {
      if (depth === 0) {
        i++;
        continue;
      }
      depth--;
    }
    out += char;
    i++;
  }
  out += '}'.repeat(depth);
  return out.replace(/<\//g, '<\\/').replace(/<!--|-->/g, '').trim();
}

/** Index just after the `;` that ends the statement starting at `start` (strings and url() skipped). */
function skipStatement(input: string, start: number): number {
  let quote = '';
  let depth = 0;
  for (let i = start; i < input.length; i++) {
    const char = input[i] as string;
    if (char === '\\') {
      i++;
    } else if (quote) {
      if (char === quote || char === '\n') quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '(') {
      depth++;
    } else if (char === ')') {
      depth = Math.max(0, depth - 1);
    } else if (char === ';' && depth === 0) {
      return i + 1;
    } else if ((char === '{' || char === '}') && depth === 0) {
      return i;
    }
  }
  return input.length;
}

function compileCustomCss(selector: string, css: string | undefined): string {
  const clean = sanitizeCss(css);
  if (!clean) return '';
  return clean.replace(/(^|[^\w-])selector(?![\w-])/g, (_, before: string) => `${before}${selector}`);
}

function compileStyled(config: LoomConfig, selector: string, style: NodeStyle | undefined, meta: NodeMeta | undefined) {
  return [
    compileStyle(config, selector, style),
    compileHidden(config, selector, meta?.hiddenOn),
    compileCustomCss(selector, meta?.customCss),
  ];
}

/**
 * All CSS a document needs: every node's style, hidden-on rules, custom CSS,
 * editable overrides and page custom CSS, in that order. Does not include the widgets' own
 * base stylesheet, which ships with @mimicak/pageloom-react.
 */
export function compileDocumentCss(document: LoomDocument, config: LoomConfig): string {
  const out: string[] = [];
  walkDocument(document, (node) => {
    out.push(...compileStyled(config, `.${nodeClass(config, node.id)}`, node.style, node.meta));
  });
  for (const [editableId, override] of Object.entries(document.overrides ?? {})) {
    if (!override) continue;
    out.push(...compileStyled(config, `.${editableClass(config, editableId)}`, override.style, override.meta));
  }
  out.push(sanitizeCss(document.settings?.customCss));
  return out.filter(Boolean).join('\n');
}
