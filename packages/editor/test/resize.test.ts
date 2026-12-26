import { describe, expect, it } from 'vitest';
import { resizeBox, resizeDeclarations, sizeLabel, sizeProperties } from '../src/canvas/resize';

const start = { width: 400, height: 300, parentWidth: 1000 };

describe('resize maths', () => {
  it('changes only the width on a side edge', () => {
    const r = resizeBox({ ...start, edge: 'e' }, -100, 50, { noSnap: true });
    expect(r).toMatchObject({ width: 300, height: 300, percent: 30 });
  });

  it('grows from the left edge when dragged outwards', () => {
    expect(resizeBox({ ...start, edge: 'w' }, -100, 0, { noSnap: true }).width).toBe(500);
  });

  it('changes only the height on the top and bottom edges', () => {
    expect(resizeBox({ ...start, edge: 's' }, 30, 60, { noSnap: true })).toMatchObject({ width: 400, height: 360 });
    expect(resizeBox({ ...start, edge: 'n' }, 0, 60, { noSnap: true }).height).toBe(240);
  });

  it('keeps the proportions on a corner unless freed', () => {
    const locked = resizeBox({ ...start, edge: 'se' }, 200, 10, { noSnap: true });
    expect(locked.width).toBe(600);
    expect(locked.height).toBeCloseTo(450);
    const free = resizeBox({ ...start, edge: 'se' }, 200, 10, { free: true, noSnap: true });
    expect(free).toMatchObject({ width: 600, height: 310 });
  });

  it('never grows wider than the parent or below the minimum', () => {
    expect(resizeBox({ ...start, edge: 'e' }, 5000, 0).width).toBe(1000);
    expect(resizeBox({ ...start, edge: 'e' }, -5000, 0).width).toBe(24);
  });

  it('snaps the width to common fractions and pictures to their original shape', () => {
    const r = resizeBox({ ...start, edge: 'e' }, 95, 0);
    expect(r.percent).toBe(50);
    expect(r.snapped).toBe('50%');
    const shape = resizeBox({ ...start, edge: 's', naturalRatio: 4 / 3 }, 0, 2);
    expect(shape.height).toBe(300);
    expect(shape.snapped).toBe('original shape');
    expect(resizeBox({ ...start, edge: 'e' }, 95, 0, { noSnap: true }).percent).toBe(49.5);
  });

  it('writes responsive declarations', () => {
    expect(resizeDeclarations({ width: 300, height: 200, percent: 30 }, { picture: true, heightChanged: true, prefix: 'lm' })).toEqual({
      width: '30%',
      maxWidth: '100%',
      '--lm-img-ratio': '300 / 200',
      '--lm-img-w': '100%',
      '--lm-img-h': 'auto',
      '--lm-img-fit': 'cover',
    });
    expect(resizeDeclarations({ width: 300, height: 200, percent: 30 }, { picture: false, heightChanged: true, prefix: 'lm' })).toEqual({
      width: '30%',
      maxWidth: '100%',
      minHeight: '200px',
    });
    expect(resizeDeclarations({ width: 300, height: 200, percent: 30 }, { picture: false, heightChanged: false, prefix: 'lm' })).toEqual({
      width: '30%',
      maxWidth: '100%',
    });
    expect(sizeProperties('lm')).toContain('--lm-img-ratio');
    expect(sizeLabel({ width: 300, height: 200, percent: 30, snapped: null })).toBe('300 × 200 px · 30% wide');
  });
});
