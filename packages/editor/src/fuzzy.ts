/**
 * Search used by the palette, the block library, quick insert and the command
 * palette. Words of the query must all match; a title may match loosely
 * (letters in order, "hdng" finds "Heading"), keywords and descriptions match
 * by substring only, so long texts do not match everything.
 */

export type Range = [start: number, end: number];

export interface TextMatch {
  score: number;
  /** Matched stretches of the text, `[start, end)`, in order and not overlapping. */
  ranges: Range[];
}

const isBoundary = (text: string, index: number): boolean =>
  index === 0 || /[\s\-_/.,:(]/.test(text.charAt(index - 1)) || (/[A-Z]/.test(text.charAt(index)) && /[a-z]/.test(text.charAt(index - 1)));

export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const range of sorted) {
    const last = out[out.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else out.push([range[0], range[1]]);
  }
  return out;
}

/** One query word against one text. `null` when it does not match. */
export function fuzzyMatch(word: string, text: string, loose = true): TextMatch | null {
  const needle = word.toLowerCase();
  const hay = text.toLowerCase();
  if (!needle) return { score: 0, ranges: [] };
  if (!hay) return null;

  // A plain substring is the best kind of match; earlier and at a word start is better.
  let at = -1;
  let best = -1;
  let bestScore = -1;
  while ((at = hay.indexOf(needle, at + 1)) !== -1) {
    const score = 100 + (at === 0 ? 40 : isBoundary(text, at) ? 25 : 0) - Math.min(at, 20) + (needle.length === hay.length ? 30 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = at;
    }
  }
  if (best >= 0) return { score: bestScore, ranges: [[best, best + needle.length]] };
  if (!loose || needle.length < 2) return null;

  // Letters in order. Must start at a word start and stay compact, or everything matches everything.
  let result: TextMatch | null = null;
  for (let start = hay.indexOf(needle.charAt(0)); start !== -1; start = hay.indexOf(needle.charAt(0), start + 1)) {
    if (!isBoundary(text, start)) continue;
    const ranges: Range[] = [[start, start + 1]];
    let cursor = start + 1;
    let score = 44;
    let complete = true;
    for (let i = 1; i < needle.length; i++) {
      const found = hay.indexOf(needle.charAt(i), cursor);
      if (found === -1) {
        complete = false;
        break;
      }
      const last = ranges[ranges.length - 1]!;
      if (last[1] === found) {
        last[1] = found + 1;
        score += 6;
      } else {
        ranges.push([found, found + 1]);
        score += isBoundary(text, found) ? 4 : -3;
      }
      cursor = found + 1;
    }
    if (!complete) break;
    const span = cursor - start;
    if (span > needle.length * 2 + 1) continue;
    const total = Math.max(1, score - (span - needle.length) * 2 - Math.min(start, 10));
    if (!result || total > result.score) result = { score: total, ranges };
  }
  return result;
}

export interface Searchable {
  title: string;
  keywords?: string[];
  description?: string;
  /** Extra exact-ish text, e.g. the widget type or a category name. */
  extra?: string;
}

export interface SearchHit {
  score: number;
  /** Stretches of the title to highlight. */
  ranges: Range[];
}

/** Scores an item against a whole query. `null` when a word of the query matches nothing. */
export function searchItem(query: string, item: Searchable): SearchHit | null {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { score: 0, ranges: [] };
  let total = 0;
  const ranges: Range[] = [];
  for (const word of words) {
    let best = 0;
    let matched = false;
    const title = fuzzyMatch(word, item.title);
    if (title) {
      matched = true;
      best = title.score * 2;
      ranges.push(...title.ranges);
    }
    for (const keyword of item.keywords ?? []) {
      const hit = fuzzyMatch(word, keyword, false);
      if (hit) {
        matched = true;
        best = Math.max(best, hit.score * 1.2);
      }
    }
    if (item.extra) {
      const hit = fuzzyMatch(word, item.extra, false);
      if (hit) {
        matched = true;
        best = Math.max(best, hit.score);
      }
    }
    if (item.description) {
      const hit = fuzzyMatch(word, item.description, false);
      if (hit) {
        matched = true;
        best = Math.max(best, hit.score * 0.5);
      }
    }
    if (!matched) return null;
    total += best;
  }
  return { score: total, ranges: mergeRanges(ranges) };
}

/** Filters and ranks `items` for a query; without a query the order is kept. */
export function searchList<T>(query: string, items: T[], describe: (item: T) => Searchable): Array<{ item: T; hit: SearchHit }> {
  const out: Array<{ item: T; hit: SearchHit; order: number }> = [];
  items.forEach((item, order) => {
    const hit = searchItem(query, describe(item));
    if (hit) out.push({ item, hit, order });
  });
  if (query.trim()) out.sort((a, b) => b.hit.score - a.hit.score || a.order - b.order);
  return out;
}

/** Splits a text into plain and matched parts for rendering. */
export function highlightParts(text: string, ranges: Range[] | undefined): Array<{ text: string; match: boolean }> {
  if (!ranges || ranges.length === 0) return [{ text, match: false }];
  const parts: Array<{ text: string; match: boolean }> = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) parts.push({ text: text.slice(cursor, start), match: false });
    parts.push({ text: text.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false });
  return parts;
}
