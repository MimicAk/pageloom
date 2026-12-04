import type { Axis, Rect } from '../drop';

/**
 * Where the overlay furniture goes: the selection toolbar, the hover label
 * and the "+" insert points. Pure functions over rectangles in one coordinate
 * space (the overlay layer that covers the canvas), so they can be tested
 * without a browser.
 */

export interface Size {
  width: number;
  height: number;
}

export type BarSide = 'above' | 'below' | 'inside';

export interface BarPlacement {
  side: BarSide;
  left: number;
  top: number;
  /** `false` when the element is scrolled out of the viewport: draw nothing. */
  visible: boolean;
}

/** Distance between the selection frame and its toolbar. Leaves room for the "+" on the frame's edge. */
export const BAR_GAP = 10;

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(value, Math.max(min, max)));

/**
 * Places a bar (toolbar or label) next to an element's box:
 *
 * 1. above the box, when there is room above it in the viewport;
 * 2. else below it (an element at the very top of the page);
 * 3. else inside it, in the top right corner and pinned to the viewport, for
 *    an element that fills the viewport from top to bottom. Text starts at the
 *    left, so the right corner covers the least.
 *
 * The bar never covers the first line of the element in cases 1 and 2, and it
 * always stays inside the viewport horizontally and vertically.
 */
export function placeToolbar(box: Rect, bar: Size, viewport: Size, gap = BAR_GAP): BarPlacement {
  const right = box.left + box.width;
  const bottom = box.top + box.height;
  const visible = bottom > 0 && box.top < viewport.height && right > 0 && box.left < viewport.width;
  const x = clamp(box.left, 0, viewport.width - bar.width);
  if (box.top - gap - bar.height >= 0) {
    return { side: 'above', left: x, top: Math.min(box.top - gap - bar.height, viewport.height - bar.height), visible };
  }
  if (bottom + gap + bar.height <= viewport.height) {
    return { side: 'below', left: x, top: Math.max(0, bottom + gap), visible };
  }
  const inset = Math.min(gap, 6);
  return {
    side: 'inside',
    left: clamp(Math.min(right, viewport.width) - bar.width - inset, 0, viewport.width - bar.width),
    top: clamp(box.top + inset, inset, viewport.height - bar.height - inset),
    visible,
  };
}

export interface InsertPoint {
  /** Centre of the "+" button. */
  x: number;
  y: number;
  axis: Axis;
  /** The line the new element would be inserted on. */
  line: Rect;
}

/**
 * The point between two siblings (or before the first, or after the last) of a
 * list that flows along `axis`. Pass `null` for the side that has no sibling.
 */
export function gapPoint(before: Rect | null, after: Rect | null, axis: Axis): InsertPoint | null {
  const reference = after ?? before;
  if (!reference) return null;
  if (axis === 'column') {
    const y =
      before && after
        ? (before.top + before.height + after.top) / 2
        : after
          ? after.top
          : before!.top + before!.height;
    const left = before && after ? Math.min(before.left, after.left) : reference.left;
    const rightEdge =
      before && after
        ? Math.max(before.left + before.width, after.left + after.width)
        : reference.left + reference.width;
    const width = Math.max(rightEdge - left, 8);
    return { x: left + width / 2, y, axis, line: { left, top: y - 1, width, height: 2 } };
  }
  const x =
    before && after ? (before.left + before.width + after.left) / 2 : after ? after.left : before!.left + before!.width;
  const top = before && after ? Math.min(before.top, after.top) : reference.top;
  const bottomEdge =
    before && after ? Math.max(before.top + before.height, after.top + after.height) : reference.top + reference.height;
  const height = Math.max(bottomEdge - top, 8);
  return { x, y: top + height / 2, axis, line: { left: x - 1, top, width: 2, height } };
}

/** Whether an insert point's button is inside the viewport (with a margin for the button itself). */
export function pointInView(point: { x: number; y: number }, viewport: Size, margin = 10): boolean {
  return point.x >= margin && point.y >= margin && point.x <= viewport.width - margin && point.y <= viewport.height - margin;
}

/** Keeps a point inside the viewport, for points that sit on its very edge (the first element of a page). */
export function nudgeIntoView(point: InsertPoint, viewport: Size, margin = 11): InsertPoint {
  return {
    ...point,
    x: clamp(point.x, margin, viewport.width - margin),
    y: clamp(point.y, margin, viewport.height - margin),
  };
}

export function scaleRect(rect: Rect, scale: number): Rect {
  return { left: rect.left * scale, top: rect.top * scale, width: rect.width * scale, height: rect.height * scale };
}
