import { describe, expect, it } from 'vitest';
import { defineLoom } from '@pageloom/core';

describe('defineLoom', () => {
  it('applies defaults and registers widgets', () => {
    const config = defineLoom({ widgets: [{ type: 'x', title: 'X', component: null }] });
    expect(config.classPrefix).toBe('lm');
    expect(config.breakpoints[0]?.id).toBe('desktop');
    expect(config.registry.has('x')).toBe(true);
  });
});
