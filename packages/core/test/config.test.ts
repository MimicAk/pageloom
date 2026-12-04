import { describe, expect, it } from 'vitest';
import { defineLoom } from '@mimicak/pageloom-core';

describe('defineLoom', () => {
  it('applies defaults and registers widgets', () => {
    const config = defineLoom({ widgets: [{ type: 'x', title: 'X', component: null }] });
    expect(config.classPrefix).toBe('lm');
    expect(config.breakpoints[0]?.id).toBe('desktop');
    expect(config.registry.has('x')).toBe(true);
  });
});

describe('registry', () => {
  it('notifies subscribers and supports unregister', () => {
    const config = defineLoom();
    let calls = 0;
    const stop = config.registry.subscribe(() => calls++);
    const before = config.registry.getVersion();
    config.registry.register({ type: 'late', title: 'Late', component: null });
    expect(calls).toBe(1);
    expect(config.registry.getVersion()).toBeGreaterThan(before);
    expect(config.registry.unregister('late')).toBe(true);
    expect(config.registry.unregister('late')).toBe(false);
    expect(calls).toBe(2);
    stop();
    config.registry.register({ type: 'again', title: 'Again', component: null });
    expect(calls).toBe(2);
    expect(config.blocks).toEqual([]);
  });
});
