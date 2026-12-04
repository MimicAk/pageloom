import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  collectDefaults,
  createHistory,
  evaluateCondition,
  isFieldVisible,
  normalizeControls,
  type ControlSection,
} from '@mimicak/pageloom-core';

describe('controls', () => {
  it('normalises schemas to sections', () => {
    expect(normalizeControls(undefined)).toEqual([]);
    const flat = { text: { type: 'text' } };
    expect(normalizeControls(flat)).toEqual([{ id: 'content', title: 'Content', fields: flat }]);
    const sections: ControlSection[] = [{ title: 'A', fields: {} }];
    expect(normalizeControls(sections)).toBe(sections);
  });

  it('collects defaults from flat maps, sections and groups', () => {
    const items = [{ title: 'One' }];
    const defaults = collectDefaults([
      { title: 'Content', fields: { text: { type: 'text', default: 'Hi' }, plain: { type: 'text' }, off: { type: 'toggle', default: false }, zero: { type: 'number', default: 0 } } },
      {
        title: 'More',
        fields: {
          items: { type: 'repeater', default: items, fields: { title: { type: 'text', default: 'ignored' } } },
          empty: { type: 'repeater', fields: { title: { type: 'text', default: 'ignored' } } },
          box: { type: 'group', fields: { width: { type: 'number', default: 3 }, note: { type: 'text' } } },
          bare: { type: 'group', fields: { note: { type: 'text' } } },
          set: { type: 'group', default: { width: 9 }, fields: { width: { type: 'number', default: 3 } } },
        },
      },
    ]);
    expect(defaults).toEqual({ text: 'Hi', off: false, zero: 0, items: [{ title: 'One' }], box: { width: 3 }, set: { width: 9 } });
    expect(defaults.items).not.toBe(items);
    expect(collectDefaults(undefined)).toEqual({});
    expect(collectDefaults({ a: { type: 'text', default: 'x' } })).toEqual({ a: 'x' });
  });

  it('evaluates single rules', () => {
    const values = { kind: 'video', count: 0, on: true, name: '', list: [1, 2], media: { url: '/a.png' } };
    expect(evaluateCondition(undefined, values)).toBe(true);
    expect(evaluateCondition({ field: 'kind', eq: 'video' }, values)).toBe(true);
    expect(evaluateCondition({ field: 'kind', eq: 'image' }, values)).toBe(false);
    expect(evaluateCondition({ field: 'kind', neq: 'image' }, values)).toBe(true);
    expect(evaluateCondition({ field: 'kind', neq: 'video' }, values)).toBe(false);
    expect(evaluateCondition({ field: 'kind', in: ['image', 'video'] }, values)).toBe(true);
    expect(evaluateCondition({ field: 'kind', in: [] }, values)).toBe(false);
    expect(evaluateCondition({ field: 'on', truthy: true }, values)).toBe(true);
    expect(evaluateCondition({ field: 'name', truthy: true }, values)).toBe(false);
    expect(evaluateCondition({ field: 'count', truthy: false }, values)).toBe(true);
    expect(evaluateCondition({ field: 'missing', truthy: false }, values)).toBe(true);
    expect(evaluateCondition({ field: 'missing', eq: undefined }, values)).toBe(true);
    expect(evaluateCondition({ field: 'count', eq: 0 }, values)).toBe(true);
    expect(evaluateCondition({ field: 'count', eq: '0' }, values)).toBe(false);
  });

  it('compares structured values, reads dotted paths and treats a bare rule as truthy', () => {
    const values = { list: [1, 2], media: { url: '/a.png' }, 'a.b': 'literal' };
    expect(evaluateCondition({ field: 'list', eq: [1, 2] }, values)).toBe(true);
    expect(evaluateCondition({ field: 'media', eq: { url: '/a.png' } }, values)).toBe(true);
    expect(evaluateCondition({ field: 'media.url', eq: '/a.png' }, values)).toBe(true);
    expect(evaluateCondition({ field: 'media.missing.deep', truthy: false }, values)).toBe(true);
    expect(evaluateCondition({ field: 'a.b', eq: 'literal' }, values)).toBe(true);
    expect(evaluateCondition({ field: 'media' }, values)).toBe(true);
    expect(evaluateCondition({ field: 'nothing' }, values)).toBe(false);
  });

  it('requires every operator of a rule and every rule of a list', () => {
    const values = { kind: 'video', on: true };
    expect(evaluateCondition({ field: 'kind', in: ['video'], neq: 'video' }, values)).toBe(false);
    expect(evaluateCondition([{ field: 'kind', eq: 'video' }, { field: 'on', truthy: true }], values)).toBe(true);
    expect(evaluateCondition([{ field: 'kind', eq: 'video' }, { field: 'on', truthy: false }], values)).toBe(false);
    expect(evaluateCondition([{ field: 'kind', eq: 'video' }, [{ field: 'on', eq: true }]], values)).toBe(true);
    expect(evaluateCondition([], values)).toBe(true);
  });

  it('decides field visibility', () => {
    expect(isFieldVisible({ type: 'text' }, {})).toBe(true);
    expect(isFieldVisible({ type: 'text', when: { field: 'show', truthy: true } }, { show: false })).toBe(false);
    expect(isFieldVisible({ type: 'text', when: { field: 'show', truthy: true } }, { show: 1 })).toBe(true);
  });
});

describe('createHistory', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts with nothing to undo or redo', () => {
    const history = createHistory('a');
    expect(history).toMatchObject({ present: 'a', canUndo: false, canRedo: false });
    expect(history.undo()).toBe(history);
    expect(history.redo()).toBe(history);
  });

  it('pushes, undoes and redoes without mutating earlier histories', () => {
    const first = createHistory('a');
    const second = first.push('b');
    const third = second.push('c');
    expect(first.present).toBe('a');
    expect(second).toMatchObject({ present: 'b', canUndo: true, canRedo: false });

    const back = third.undo();
    expect(back).toMatchObject({ present: 'b', canUndo: true, canRedo: true });
    expect(back.undo()).toMatchObject({ present: 'a', canUndo: false, canRedo: true });
    expect(back.redo()).toMatchObject({ present: 'c', canRedo: false });
    expect(back.undo().redo().redo().present).toBe('c');
    expect(third.present).toBe('c');
  });

  it('drops the redo stack on a new push and ignores an identical state', () => {
    const history = createHistory('a').push('b').push('c').undo();
    const branched = history.push('d');
    expect(branched).toMatchObject({ present: 'd', canRedo: false });
    expect(branched.undo().present).toBe('b');
    expect(history.push('b')).toBe(history);
  });

  it('merges consecutive pushes with the same key inside the window', () => {
    let history = createHistory('').push('h', 'typing');
    vi.advanceTimersByTime(300);
    history = history.push('he', 'typing');
    vi.advanceTimersByTime(300);
    history = history.push('hel', 'typing');
    expect(history.present).toBe('hel');
    expect(history.undo().present).toBe('');
    expect(history.undo().canUndo).toBe(false);
  });

  it('keeps the window sliding and starts a new step after it', () => {
    let history = createHistory('').push('a', 'k');
    for (const next of ['ab', 'abc', 'abcd']) {
      vi.advanceTimersByTime(900);
      history = history.push(next, 'k');
    }
    expect(history.undo().present).toBe('');
    vi.advanceTimersByTime(1001);
    history = history.push('abcde', 'k');
    expect(history.undo().present).toBe('abcd');
    expect(history.undo().undo().present).toBe('');
  });

  it('does not merge different keys, keyless pushes, or across undo and redo', () => {
    let history = createHistory(0).push(1, 'a').push(2, 'b');
    expect(history.undo().present).toBe(1);
    history = history.push(3).push(4);
    expect(history.undo().present).toBe(3);
    history = history.push(5, 'a').push(6).push(7, 'a');
    expect(history.undo().present).toBe(6);

    const afterUndo = createHistory(0).push(1, 'k').push(2, 'k').undo();
    expect(afterUndo.present).toBe(0);
    const again = afterUndo.push(9, 'k').push(10, 'k');
    expect(again.undo().present).toBe(0);
    const redone = createHistory(0).push(1, 'k').undo().redo().push(2, 'k');
    expect(redone.undo().present).toBe(1);
  });

  it('respects a custom merge window', () => {
    let history = createHistory(0, { mergeWindowMs: 50 }).push(1, 'k');
    vi.advanceTimersByTime(60);
    history = history.push(2, 'k');
    expect(history.undo().present).toBe(1);
    const never = createHistory(0, { mergeWindowMs: -1 }).push(1, 'k').push(2, 'k');
    expect(never.undo().present).toBe(1);
  });

  it('keeps at most `limit` undo steps', () => {
    let history = createHistory(0, { limit: 3 });
    for (let i = 1; i <= 10; i++) history = history.push(i);
    const seen: number[] = [];
    while (history.canUndo) {
      history = history.undo();
      seen.push(history.present);
    }
    expect(seen).toEqual([9, 8, 7]);
    while (history.canRedo) history = history.redo();
    expect(history.present).toBe(10);
  });
});
