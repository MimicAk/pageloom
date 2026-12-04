import { describe, expect, it } from 'vitest';
import {
  autoScrollSpeed,
  computeDropPosition,
  containsPoint,
  detectAxis,
  edgeZone,
  fitScale,
  isNearEdge,
  type Rect,
} from '../src/drop';

const rect = (left: number, top: number, width: number, height: number): Rect => ({ left, top, width, height });
const container = rect(0, 0, 400, 400);

describe('detectAxis', () => {
  it('reads stacked children as a column', () => {
    expect(detectAxis([rect(0, 0, 400, 50), rect(0, 60, 400, 50)])).toBe('column');
  });

  it('reads side-by-side children as a row', () => {
    expect(detectAxis([rect(0, 0, 100, 50), rect(110, 0, 100, 50)])).toBe('row');
  });

  it('reads a row whose items differ in height as a row', () => {
    expect(detectAxis([rect(0, 0, 100, 200), rect(110, 40, 100, 60)])).toBe('row');
  });

  it('lets the measured layout win over the style hint', () => {
    expect(detectAxis([rect(0, 0, 400, 50), rect(0, 60, 400, 50)], { display: 'flex', flexDirection: 'row' })).toBe('column');
  });

  it('falls back to the container style for zero or one child', () => {
    expect(detectAxis([], { display: 'flex', flexDirection: 'row' })).toBe('row');
    expect(detectAxis([rect(0, 0, 10, 10)], { display: 'flex' })).toBe('row');
    expect(detectAxis([], { display: 'inline-flex', flexDirection: 'column-reverse' })).toBe('column');
    expect(detectAxis([], { display: 'block' })).toBe('column');
    expect(detectAxis([])).toBe('column');
  });

  it('skips hidden (zero-size) children when measuring', () => {
    expect(detectAxis([rect(0, 0, 0, 0), rect(0, 0, 100, 50), rect(110, 0, 100, 50)])).toBe('row');
  });
});

describe('computeDropPosition: column', () => {
  const children = [rect(0, 0, 400, 100), rect(0, 110, 400, 100), rect(0, 220, 400, 100)];

  it('inserts before the first child above its middle', () => {
    const drop = computeDropPosition(children, { x: 50, y: 20 }, 'column', container);
    expect(drop.index).toBe(0);
    expect(drop.line).toMatchObject({ top: -1, height: 2, width: 400, left: 0 });
  });

  it('inserts between two children, drawing the line in the gap', () => {
    const drop = computeDropPosition(children, { x: 50, y: 80 }, 'column', container);
    expect(drop.index).toBe(1);
    expect(drop.line?.top).toBe(104);
    expect(computeDropPosition(children, { x: 50, y: 140 }, 'column', container).index).toBe(1);
    expect(computeDropPosition(children, { x: 50, y: 170 }, 'column', container).index).toBe(2);
  });

  it('appends below the last child', () => {
    const drop = computeDropPosition(children, { x: 50, y: 390 }, 'column', container);
    expect(drop.index).toBe(3);
    expect(drop.line?.top).toBe(319);
  });

  it('returns index 0 and no line for an empty container', () => {
    expect(computeDropPosition([], { x: 5, y: 5 }, 'column', container)).toEqual({ index: 0, axis: 'column', line: null });
  });
});

describe('computeDropPosition: row', () => {
  const children = [rect(0, 0, 100, 80), rect(110, 0, 100, 80), rect(220, 0, 100, 80)];

  it('uses the horizontal middle of each child', () => {
    expect(computeDropPosition(children, { x: 10, y: 40 }, 'row', container).index).toBe(0);
    expect(computeDropPosition(children, { x: 60, y: 40 }, 'row', container).index).toBe(1);
    expect(computeDropPosition(children, { x: 200, y: 40 }, 'row', container).index).toBe(2);
    expect(computeDropPosition(children, { x: 390, y: 40 }, 'row', container).index).toBe(3);
  });

  it('draws a vertical line as tall as the row', () => {
    const drop = computeDropPosition(children, { x: 60, y: 40 }, 'row', container);
    expect(drop.line).toEqual({ left: 104, top: 0, width: 2, height: 80 });
    const end = computeDropPosition(children, { x: 390, y: 40 }, 'row', container);
    expect(end.line?.left).toBe(319);
  });

  it('handles a wrapping row: picks the visual line under the pointer', () => {
    const wrapped = [rect(0, 0, 190, 80), rect(200, 0, 190, 80), rect(0, 90, 190, 80), rect(200, 90, 190, 80)];
    // End of the first line.
    expect(computeDropPosition(wrapped, { x: 395, y: 40 }, 'row', container).index).toBe(2);
    // Start of the second line.
    const start = computeDropPosition(wrapped, { x: 5, y: 130 }, 'row', container);
    expect(start.index).toBe(2);
    expect(start.line).toMatchObject({ top: 90, height: 80 });
    // Middle and end of the second line.
    expect(computeDropPosition(wrapped, { x: 195, y: 130 }, 'row', container).index).toBe(3);
    expect(computeDropPosition(wrapped, { x: 395, y: 130 }, 'row', container).index).toBe(4);
    // Below everything: the last line.
    expect(computeDropPosition(wrapped, { x: 395, y: 390 }, 'row', container).index).toBe(4);
  });
});

describe('edges', () => {
  it('uses a quarter of the size, capped', () => {
    expect(edgeZone(20)).toBe(5);
    expect(edgeZone(400)).toBe(12);
    expect(edgeZone(400, 30)).toBe(30);
  });

  it('tells the outer band of a container from its middle, along the parent axis', () => {
    const box = rect(100, 100, 200, 100);
    expect(isNearEdge(box, { x: 150, y: 104 }, 'column')).toBe('start');
    expect(isNearEdge(box, { x: 150, y: 196 }, 'column')).toBe('end');
    expect(isNearEdge(box, { x: 150, y: 150 }, 'column')).toBeNull();
    expect(isNearEdge(box, { x: 104, y: 150 }, 'row')).toBe('start');
    expect(isNearEdge(box, { x: 296, y: 150 }, 'row')).toBe('end');
    expect(isNearEdge(box, { x: 104, y: 150 }, 'column')).toBeNull();
  });

  it('tests points against rectangles', () => {
    expect(containsPoint(rect(0, 0, 10, 10), { x: 10, y: 10 })).toBe(true);
    expect(containsPoint(rect(0, 0, 10, 10), { x: 11, y: 5 })).toBe(false);
  });
});

describe('autoScrollSpeed', () => {
  it('is zero in the middle', () => {
    expect(autoScrollSpeed(300, 600)).toBe(0);
  });

  it('scrolls up near the top and down near the bottom, faster closer to the edge', () => {
    expect(autoScrollSpeed(0, 600)).toBe(-18);
    expect(autoScrollSpeed(28, 600)).toBe(-9);
    expect(autoScrollSpeed(600, 600)).toBe(18);
    expect(autoScrollSpeed(572, 600)).toBe(9);
    expect(Math.abs(autoScrollSpeed(5, 600))).toBeGreaterThan(Math.abs(autoScrollSpeed(40, 600)));
  });

  it('clamps outside the viewport and copes with tiny viewports', () => {
    expect(autoScrollSpeed(-50, 600)).toBe(-18);
    expect(autoScrollSpeed(900, 600)).toBe(18);
    expect(autoScrollSpeed(45, 90)).toBe(0);
    expect(autoScrollSpeed(10, 0)).toBe(0);
  });
});

describe('fitScale', () => {
  it('shrinks a canvas that is wider than the room and never enlarges', () => {
    expect(fitScale(1280, 640)).toBe(0.5);
    expect(fitScale(390, 900)).toBe(1);
    expect(fitScale(0, 900)).toBe(1);
    expect(fitScale(390, 0)).toBe(1);
  });
});
