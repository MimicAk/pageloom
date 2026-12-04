/**
 * HTML and URL sanitisers. Security code: read the notes before changing anything.
 *
 * `sanitizeHtml` never passes input through. It tokenises the input and writes a new string that
 * consists only of (a) tags from an allow-list with attributes from an allow-list, values checked
 * and re-escaped, always double-quoted, and (b) text with `<`, `>` and stray `&` escaped. A
 * tokenising mistake can therefore lose content but cannot produce markup that was not allowed.
 * No element that switches the parser to another mode (script, style, svg, math, textarea, title,
 * iframe, noscript, template, select, ...) is ever written, which rules out mutation XSS.
 */

// --- entities ----------------------------------------------------------------

/** Named references that matter when checking a URL or a style value; lower-cased keys. */
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  colon: ':',
  tab: '\t',
  newline: '\n',
  sol: '/',
  bsol: '\\',
  lpar: '(',
  rpar: ')',
  period: '.',
  comma: ',',
  semi: ';',
  equals: '=',
  quest: '?',
  num: '#',
  excl: '!',
  percnt: '%',
  lowbar: '_',
  hyphen: '\u2010',
  dash: '\u2010',
  lbrace: '{',
  lcub: '{',
  rbrace: '}',
  rcub: '}',
  lbrack: '[',
  lsqb: '[',
  rbrack: ']',
  rsqb: ']',
  ast: '*',
  midast: '*',
  commat: '@',
  dollar: '$',
  plus: '+',
  grave: '`',
  verbar: '|',
  vert: '|',
  hat: '^',
};

function fromCodePoint(code: number): string {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '\ufffd';
  return String.fromCodePoint(code);
}

/** Decodes numeric references (with or without `;`) and the named references above. */
function decodeEntities(value: string): string {
  if (!value.includes('&')) return value;
  return value.replace(/&(?:#[xX]([0-9a-fA-F]+)|#([0-9]+)|([a-zA-Z][a-zA-Z0-9]*));?/g, (match, hex, dec, name) => {
    if (hex !== undefined) return fromCodePoint(parseInt(hex, 16));
    if (dec !== undefined) return fromCodePoint(parseInt(dec, 10));
    const decoded = NAMED_ENTITIES[(name as string).toLowerCase()];
    return decoded ?? match;
  });
}

const escapeText = (text: string): string =>
  text
    .replace(/&(?!(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** Escapes everything, for values that were entity-decoded before they were checked. */
const escapeAttribute = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Keeps well-formed character references, for plain text attributes such as `alt` and `title`. */
const escapeTextAttribute = (value: string): string => escapeText(value).replace(/"/g, '&quot;');

// --- URLs --------------------------------------------------------------------

const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'tel', 'sms']);
const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)(?:;[a-z0-9=._-]+)*,/i;
/** Control characters, every kind of space, and invisible format characters. */
const INVISIBLE = /[\u0000- \u007f-\u00a0\u00ad\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u3000\ufeff]/g;

/**
 * Returns the URL when it is safe to use as a link or image source, otherwise `''`.
 *
 * Safe: relative URLs, `#fragment`, `?query`, protocol-relative URLs, and the schemes `http`,
 * `https`, `mailto`, `tel` and `sms`. With `allowDataImages`, `data:` URLs of raster image types are
 * also accepted (never `data:image/svg+xml`, which can carry script). Everything else is rejected,
 * including `javascript:`, `vbscript:`, `data:`, `blob:` and `file:`.
 *
 * The scheme is looked for after removing whitespace, control and invisible characters and after
 * decoding character references (repeatedly), so `java\tscript:`, ` javascript:`,
 * `&#106;avascript:` and `javascript&colon;` are all rejected.
 */
export function sanitizeUrl(url: string, options: { allowDataImages?: boolean } = {}): string {
  if (typeof url !== 'string') return '';
  // What a browser does before parsing: trim C0 controls and spaces, drop tabs and newlines.
  const cleaned = url.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '').replace(/[\u0000-\u001f\u007f]/g, '');
  if (cleaned === '') return '';

  let probe = cleaned;
  for (let round = 0; round < 5; round++) {
    const next = decodeEntities(probe).replace(INVISIBLE, '');
    if (next === probe) break;
    probe = next;
  }
  probe = probe.replace(INVISIBLE, '');

  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(probe);
  if (!scheme) {
    // No scheme. A colon before any `/`, `?` or `#` would still be read as one by some parsers.
    const head = probe.split(/[/?#]/, 1)[0] ?? '';
    return head.includes(':') ? '' : cleaned;
  }
  const name = (scheme[1] as string).toLowerCase();
  if (SAFE_SCHEMES.has(name)) {
    // Keep the URL as written when the scheme is plainly there; otherwise it only showed up after
    // decoding, and the decoded form is what was checked.
    return cleaned.slice(0, name.length + 1).toLowerCase() === `${name}:` ? cleaned : probe;
  }
  if (name === 'data' && options.allowDataImages && DATA_IMAGE.test(probe)) return probe;
  return '';
}

// --- HTML --------------------------------------------------------------------

const ALLOWED_TAGS = new Set([
  'a', 'abbr', 'address', 'b', 'blockquote', 'br', 'caption', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'div',
  'dl', 'dt', 'em', 'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li',
  'mark', 'ol', 'p', 'pre', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td',
  'tfoot', 'th', 'thead', 'time', 'tr', 'u', 'ul', 'var', 'wbr',
]);

const VOID_TAGS = new Set(['br', 'hr', 'img', 'wbr', 'col']);

/** Elements whose whole content is removed along with the tag. */
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'noscript', 'noembed', 'noframes',
  'template', 'svg', 'math', 'textarea', 'select', 'option', 'optgroup', 'datalist', 'title', 'head', 'xmp',
  'plaintext', 'listing', 'audio', 'video', 'canvas', 'map', 'button', 'portal', 'slot', 'dialog',
]);

const GLOBAL_ATTRIBUTES = new Set(['class', 'title', 'lang', 'dir', 'style', 'role', 'aria-label', 'aria-hidden']);

const TAG_ATTRIBUTES: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel']),
  img: new Set(['src', 'alt', 'width', 'height', 'loading', 'srcset', 'sizes']),
  td: new Set(['colspan', 'rowspan']),
  th: new Set(['colspan', 'rowspan', 'scope']),
  col: new Set(['span']),
  colgroup: new Set(['span']),
  ol: new Set(['start', 'type', 'reversed']),
  li: new Set(['value']),
  time: new Set(['datetime']),
  blockquote: new Set(['cite']),
  q: new Set(['cite']),
  del: new Set(['cite', 'datetime']),
  ins: new Set(['cite', 'datetime']),
};

const STYLE_PROPERTIES = new Set([
  'color', 'background-color', 'font-size', 'font-weight', 'font-style', 'font-family', 'text-align',
  'text-decoration', 'text-transform', 'text-indent', 'line-height', 'letter-spacing', 'word-spacing',
  'white-space', 'vertical-align', 'list-style-type', 'margin', 'margin-top', 'margin-right', 'margin-bottom',
  'margin-left', 'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'width', 'height',
  'max-width', 'min-width', 'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-color',
  'border-style', 'border-width', 'border-radius', 'border-collapse', 'float', 'clear',
]);

const STYLE_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'calc', 'min', 'max', 'clamp']);

/** Keeps allow-listed properties whose values are plain (no functions that load, no escapes). */
function sanitizeStyleAttribute(value: string): string {
  const out: string[] = [];
  for (const part of value.split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const property = part.slice(0, colon).trim().toLowerCase();
    const declaration = part.slice(colon + 1).trim();
    if (!STYLE_PROPERTIES.has(property) || declaration === '') continue;
    if (!/^[a-zA-Z0-9\s.,#%()'"!+\-/]*$/.test(declaration)) continue;
    if (/javascript|\/\*/i.test(declaration)) continue;
    const functions = declaration.match(/[a-zA-Z-]+\s*\(/g) ?? [];
    if (functions.some((fn) => !STYLE_FUNCTIONS.has(fn.replace(/\s*\($/, '').toLowerCase()))) continue;
    out.push(`${property}:${declaration.replace(/\s+/g, ' ')}`);
  }
  return out.join(';');
}

function sanitizeSrcset(value: string): string {
  const out: string[] = [];
  for (const candidate of value.split(',')) {
    const [rawUrl, descriptor, ...rest] = candidate.trim().split(/\s+/);
    if (!rawUrl || rest.length > 0) continue;
    const url = sanitizeUrl(rawUrl);
    if (!url || url.includes(',')) continue;
    if (descriptor !== undefined && !/^\d+(\.\d+)?[wx]$/.test(descriptor)) continue;
    out.push(descriptor ? `${url} ${descriptor}` : url);
  }
  return out.join(', ');
}

/** Returns the attribute ready to write (` name="value"`), or '' when it must be dropped. */
function sanitizeAttribute(tag: string, name: string, raw: string): string {
  if (!GLOBAL_ATTRIBUTES.has(name) && !TAG_ATTRIBUTES[tag]?.has(name)) return '';
  const write = (value: string) => ` ${name}="${escapeAttribute(value)}"`;
  switch (name) {
    case 'href':
    case 'cite': {
      const url = sanitizeUrl(decodeEntities(raw));
      return url ? write(url) : '';
    }
    case 'src': {
      const url = sanitizeUrl(decodeEntities(raw), { allowDataImages: true });
      return url ? write(url) : '';
    }
    case 'srcset': {
      const srcset = sanitizeSrcset(decodeEntities(raw));
      return srcset ? write(srcset) : '';
    }
    case 'style': {
      const style = sanitizeStyleAttribute(decodeEntities(raw));
      return style ? write(style) : '';
    }
    case 'target': {
      const target = raw.trim().toLowerCase();
      return target === '_blank' || target === '_self' ? write(target) : '';
    }
    case 'rel': {
      const rel = raw.toLowerCase().split(/\s+/).filter((token) => /^[a-z-]+$/.test(token));
      return rel.length > 0 ? write(rel.join(' ')) : '';
    }
    case 'width':
    case 'height':
      return /^\d{1,5}%?$/.test(raw.trim()) ? write(raw.trim()) : '';
    case 'colspan':
    case 'rowspan':
    case 'span':
    case 'start':
    case 'value':
      return /^-?\d{1,6}$/.test(raw.trim()) ? write(raw.trim()) : '';
    case 'reversed':
      return ' reversed=""';
    case 'type':
      return /^[1aAiI]$/.test(raw.trim()) ? write(raw.trim()) : '';
    case 'loading':
      return /^(lazy|eager)$/i.test(raw.trim()) ? write(raw.trim().toLowerCase()) : '';
    case 'scope':
      return /^(row|col|rowgroup|colgroup)$/i.test(raw.trim()) ? write(raw.trim().toLowerCase()) : '';
    case 'dir':
      return /^(ltr|rtl|auto)$/i.test(raw.trim()) ? write(raw.trim().toLowerCase()) : '';
    case 'aria-hidden':
      return /^(true|false)$/i.test(raw.trim()) ? write(raw.trim().toLowerCase()) : '';
    case 'role':
    case 'lang':
    case 'datetime':
    case 'sizes':
      return /^[a-zA-Z0-9\s.,:()+\-_%]*$/.test(raw) && raw.trim() !== '' ? write(raw.trim()) : '';
    default:
      // class, title, alt, aria-label: free text.
      return ` ${name}="${escapeTextAttribute(raw)}"`;
  }
}

interface ParsedTag {
  name: string;
  attributes: Array<[name: string, value: string]>;
  /** Index just after the closing `>`. */
  end: number;
}

const isSpace = (char: string | undefined): boolean =>
  char === ' ' || char === '\t' || char === '\n' || char === '\r' || char === '\f';

/** Parses a start or end tag whose name begins at `start`. Returns null when the tag never closes. */
function parseTag(html: string, start: number): ParsedTag | null {
  let i = start;
  while (i < html.length && !isSpace(html[i]) && html[i] !== '/' && html[i] !== '>') i++;
  const name = html.slice(start, i).toLowerCase();
  const attributes: Array<[string, string]> = [];
  for (;;) {
    while (i < html.length && (isSpace(html[i]) || html[i] === '/')) i++;
    if (i >= html.length) return null;
    if (html[i] === '>') return { name, attributes, end: i + 1 };
    const nameStart = i;
    // A leading `=` is part of the name, as in the HTML parser.
    i++;
    while (i < html.length && !isSpace(html[i]) && html[i] !== '/' && html[i] !== '>' && html[i] !== '=') i++;
    const attributeName = html.slice(nameStart, i).toLowerCase();
    while (i < html.length && isSpace(html[i])) i++;
    let value = '';
    if (html[i] === '=') {
      i++;
      while (i < html.length && isSpace(html[i])) i++;
      if (i >= html.length) return null;
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1);
        if (close < 0) return null;
        value = html.slice(i + 1, close);
        i = close + 1;
      } else {
        const valueStart = i;
        while (i < html.length && !isSpace(html[i]) && html[i] !== '>') i++;
        value = html.slice(valueStart, i);
      }
    }
    attributes.push([attributeName, value]);
  }
}

const MAX_DEPTH = 128;

/**
 * Allow-list HTML sanitiser for richtext values, safe to run in Node and the browser without a DOM.
 *
 * - Only formatting, list, table, link and image tags survive; other tags are removed and their
 *   text kept, except elements such as `script`, `style`, `iframe`, `svg`, `math` and form
 *   controls, which are removed with their content. Comments, doctypes and processing
 *   instructions are removed. An unterminated tag or comment removes the rest of the input.
 * - Only allow-listed attributes survive. Event handlers, `id`, `name` and `data-*` are never
 *   kept; URLs go through `sanitizeUrl`; `style` keeps a small set of text and box properties;
 *   links that open a new tab get `rel="noopener noreferrer"`.
 * - The output is well formed: unclosed tags are closed, stray end tags are dropped.
 */
export function sanitizeHtml(html: string): string {
  if (typeof html !== 'string' || html === '') return '';
  const input = html.replace(/\u0000/g, '');
  let out = '';
  const open: string[] = [];
  let i = 0;

  while (i < input.length) {
    const lt = input.indexOf('<', i);
    if (lt < 0) {
      out += escapeText(input.slice(i));
      break;
    }
    if (lt > i) out += escapeText(input.slice(i, lt));
    const next = input[lt + 1];

    if (next === '!' || next === '?') {
      if (input.startsWith('<!--', lt)) {
        const close = input.indexOf('-->', lt + 4);
        i = close < 0 ? input.length : close + 3;
      } else {
        const close = input.indexOf('>', lt + 2);
        i = close < 0 ? input.length : close + 1;
      }
      continue;
    }

    if (next === '/') {
      if (!/[a-zA-Z]/.test(input[lt + 2] ?? '')) {
        // `</>` is ignored by the HTML parser; `</` followed by anything else is a bogus comment.
        const close = input.indexOf('>', lt + 2);
        i = close < 0 ? input.length : close + 1;
        continue;
      }
      const tag = parseTag(input, lt + 2);
      if (!tag) break;
      i = tag.end;
      const at = open.lastIndexOf(tag.name);
      if (at >= 0) {
        while (open.length > at) out += `</${open.pop()}>`;
      }
      continue;
    }

    if (next === undefined || !/[a-zA-Z]/.test(next)) {
      out += '&lt;';
      i = lt + 1;
      continue;
    }

    const tag = parseTag(input, lt + 1);
    if (!tag) break;
    i = tag.end;

    if (DROP_WITH_CONTENT.has(tag.name)) {
      // Skip to the matching end tag; without one, the rest of the input goes.
      const closer = new RegExp(`</${tag.name}(?=[\\s/>])`, 'gi');
      closer.lastIndex = i;
      const match = closer.exec(input);
      if (!match) break;
      const end = input.indexOf('>', match.index);
      if (end < 0) break;
      i = end + 1;
      continue;
    }
    if (!ALLOWED_TAGS.has(tag.name)) continue;
    if (!VOID_TAGS.has(tag.name) && open.length >= MAX_DEPTH) continue;

    let attributes = '';
    const seen = new Set<string>();
    let target = '';
    let rel = '';
    for (const [name, value] of tag.attributes) {
      if (seen.has(name) || !/^[a-z][a-z0-9-]*$/.test(name)) continue;
      seen.add(name);
      const written = sanitizeAttribute(tag.name, name, value);
      if (!written) continue;
      if (name === 'target') target = written;
      else if (name === 'rel') rel = value.toLowerCase();
      else attributes += written;
    }
    if (tag.name === 'a') {
      const tokens = new Set(rel.split(/\s+/).filter((token) => /^[a-z-]+$/.test(token)));
      if (target.includes('_blank')) {
        tokens.add('noopener');
        tokens.add('noreferrer');
      }
      attributes += target;
      if (tokens.size > 0) attributes += ` rel="${[...tokens].join(' ')}"`;
    }
    out += `<${tag.name}${attributes}>`;
    if (!VOID_TAGS.has(tag.name)) open.push(tag.name);
  }

  while (open.length > 0) out += `</${open.pop()}>`;
  return out;
}
