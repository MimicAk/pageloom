/**
 * Drop-position maths. Pure functions over rectangles so they can be tested
 * without a browser. All coordinates are in one space (the canvas viewport).
 */

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export type Axis = 'row' | 'column';

export interface DropPosition {
  /** Index among the given children at which the dragged node would be inserted. */
  index: number;
  axis: Axis;
  /** Where to draw the insertion line; `null` when there are no children (highlight the container instead). */
  line: Rect | null;
}

const right = (r: Rect) => r.left + r.width;
const bottom = (r: Rect) => r.top + r.height;

export function containsPoint(rect: Rect, point: Point): boolean {
  return point.x >= rect.left && point.x <= right(rect) && point.y >= rect.top && point.y <= bottom(rect);
}

/**
 * Decides whether children flow left-to-right (`row`) or top-to-bottom.
 * The measured rectangles win; the container's computed style is only the
 * tie-breaker for zero or one child.
 */
export function detectAxis(
  children: Rect[],
  hint?: { display?: string; flexDirection?: string; gridAutoFlow?: string },
): Axis {
  for (let i = 1; i < children.length; i++) {
    const a = children[i - 1]!;
    const b = children[i]!;
    if (a.width === 0 || a.height === 0 || b.width === 0 || b.height === 0) continue;
    const overlap = Math.min(bottom(a), bottom(b)) - Math.max(a.top, b.top);
    const sideBySide = overlap > Math.min(a.height, b.height) / 2 && Math.abs(b.left - a.left) > 1;
    return sideBySide ? 'row' : 'column';
  }
  const display = hint?.display ?? '';
  if (display.includes('flex')) return (hint?.flexDirection ?? 'row').startsWith('row') ? 'row' : 'column';
  if (display.includes('grid') && children.length <= 1) {
    return (hint?.gridAutoFlow ?? 'row').startsWith('column') ? 'row' : 'column';
  }
  return 'column';
}

interface Line {
  /** Indexes into the children array, in order. */
  items: number[];
  start: number;
  end: number;
}

/** Groups children into visual lines along the cross axis (rows of a wrapping row layout). */
function groupLines(children: Rect[], axis: Axis): Line[] {
  const lines: Line[] = [];
  children.forEach((rect, index) => {
    const start = axis === 'row' ? rect.top : rect.left;
    const end = axis === 'row' ? bottom(rect) : right(rect);
    const last = lines[lines.length - 1];
    if (last) {
      const overlap = Math.min(last.end, end) - Math.max(last.start, start);
      if (overlap > Math.min(last.end - last.start, end - start) / 2) {
        last.items.push(index);
        last.start = Math.min(last.start, start);
        last.end = Math.max(last.end, end);
        return;
      }
    }
    lines.push({ items: [index], start, end });
  });
  return lines;
}

const LINE = 2;

/**
 * Where a node dropped at `point` lands among `children` (in document order)
 * inside `container`.
 */
export function computeDropPosition(children: Rect[], point: Point, axis: Axis, container: Rect): DropPosition {
  if (children.length === 0) return { index: 0, axis, line: null };

  if (axis === 'column') {
    let index = children.length;
    for (let i = 0; i < children.length; i++) {
      const rect = children[i]!;
      if (point.y < rect.top + rect.height / 2) {
        index = i;
        break;
      }
    }
    const before = children[index - 1];
    const after = children[index];
    const y = before && after ? (bottom(before) + after.top) / 2 : after ? after.top : bottom(before!);
    const reference = after ?? before!;
    const left = Math.min(reference.left, container.left + container.width);
    return {
      index,
      axis,
      line: { left, top: y - LINE / 2, width: Math.max(reference.width, 8), height: LINE },
    };
  }

  const lines = groupLines(children, 'row');
  let line = lines[lines.length - 1]!;
  for (const candidate of lines) {
    if (point.y < candidate.end) {
      line = candidate;
      break;
    }
  }
  let position = line.items.length;
  for (let i = 0; i < line.items.length; i++) {
    const rect = children[line.items[i]!]!;
    if (point.x < rect.left + rect.width / 2) {
      position = i;
      break;
    }
  }
  const beforeIndex = line.items[position - 1];
  const afterIndex = line.items[position];
  const before = beforeIndex === undefined ? undefined : children[beforeIndex];
  const after = afterIndex === undefined ? undefined : children[afterIndex];
  const x = before && after ? (right(before) + after.left) / 2 : after ? after.left : right(before!);
  const index = afterIndex ?? beforeIndex! + 1;
  return {
    index,
    axis,
    line: { left: x - LINE / 2, top: line.start, width: LINE, height: Math.max(line.end - line.start, 8) },
  };
}

/**
 * How close to an edge of a container counts as "next to it" rather than
 * "inside it": a quarter of the size, at most `max` px.
 */
export function edgeZone(size: number, max = 12): number {
  return Math.min(max, size / 4);
}

/** Whether `point` is in the outer band of `rect` along `axis` (so the drop targets the parent list). */
export function isNearEdge(rect: Rect, point: Point, axis: Axis): 'start' | 'end' | null {
  if (axis === 'row') {
    const zone = edgeZone(rect.width);
    if (point.x < rect.left + zone) return 'start';
    if (point.x > right(rect) - zone) return 'end';
    return null;
  }
  const zone = edgeZone(rect.height);
  if (point.y < rect.top + zone) return 'start';
  if (point.y > bottom(rect) - zone) return 'end';
  return null;
}

/**
 * Scroll speed in px per frame for a pointer at `position` inside a viewport of
 * `size`: negative near the start, positive near the end, 0 in the middle.
 */
export function autoScrollSpeed(position: number, size: number, zone = 56, maxSpeed = 18): number {
  if (size <= 0) return 0;
  const band = Math.min(zone, size / 3);
  if (position < band) return -Math.ceil(((band - Math.max(position, 0)) / band) * maxSpeed);
  if (position > size - band) return Math.ceil(((Math.min(position, size) - (size - band)) / band) * maxSpeed);
  return 0;
}

/** Scale that fits a canvas of `previewWidth` into `available` px, never enlarging it. */
export function fitScale(previewWidth: number, available: number): number {
  if (previewWidth <= 0 || available <= 0) return 1;
  return Math.min(1, available / previewWidth);
}
