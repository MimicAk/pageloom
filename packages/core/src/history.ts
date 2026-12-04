import type { History } from './types';

interface HistoryState<T> {
  past: readonly T[];
  present: T;
  future: readonly T[];
  lastKey: string | undefined;
  lastTime: number;
}

/**
 * Immutable undo/redo stack: every method returns a new history object.
 *
 * - `limit` (default 100): how many undo steps are kept; the oldest are dropped.
 * - `mergeWindowMs` (default 1000): a push with the same `mergeKey` as the previous push, made
 *   within this time of it, replaces the present state instead of adding an undo step. Undo and
 *   redo end the merge run.
 */
export function createHistory<T>(initial: T, options: { limit?: number; mergeWindowMs?: number } = {}): History<T> {
  const limit = Math.max(1, Math.floor(options.limit ?? 100));
  const mergeWindowMs = options.mergeWindowMs ?? 1000;

  const make = (state: HistoryState<T>): History<T> => {
    const history: History<T> = {
      present: state.present,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      push(next, mergeKey) {
        if (Object.is(next, state.present)) return history;
        const now = Date.now();
        const merge =
          mergeKey !== undefined &&
          mergeKey === state.lastKey &&
          state.past.length > 0 &&
          now - state.lastTime <= mergeWindowMs;
        if (merge) {
          return make({ past: state.past, present: next, future: [], lastKey: mergeKey, lastTime: now });
        }
        const past = [...state.past, state.present];
        if (past.length > limit) past.splice(0, past.length - limit);
        return make({ past, present: next, future: [], lastKey: mergeKey, lastTime: now });
      },
      undo() {
        if (state.past.length === 0) return history;
        const previous = state.past[state.past.length - 1] as T;
        return make({
          past: state.past.slice(0, -1),
          present: previous,
          future: [state.present, ...state.future],
          lastKey: undefined,
          lastTime: 0,
        });
      },
      redo() {
        if (state.future.length === 0) return history;
        const next = state.future[0] as T;
        return make({
          past: [...state.past, state.present],
          present: next,
          future: state.future.slice(1),
          lastKey: undefined,
          lastTime: 0,
        });
      },
    };
    return history;
  };

  return make({ past: [], present: initial, future: [], lastKey: undefined, lastTime: 0 });
}
