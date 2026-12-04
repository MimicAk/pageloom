import { LoomError } from '@mimicak/pageloom-core';
import type { LoomErrorCode } from '@mimicak/pageloom-core';

/** HTTP status the handler sends for each error code. */
export const ERROR_STATUS: Record<LoomErrorCode, number> = {
  invalid: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  too_large: 413,
  unsupported: 415,
  internal: 500,
};

export function loomError(code: LoomErrorCode, message: string, status: number = ERROR_STATUS[code]): LoomError {
  return new LoomError(code, message, status);
}

/**
 * Duck-typed so it also recognises a `LoomError` created by another copy of
 * the core package (ESM and CJS builds loaded side by side).
 */
export function isLoomError(error: unknown): error is LoomError {
  if (error instanceof LoomError) return true;
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { name?: unknown; code?: unknown; status?: unknown; message?: unknown };
  return (
    e.name === 'LoomError' &&
    typeof e.code === 'string' &&
    Object.prototype.hasOwnProperty.call(ERROR_STATUS, e.code) &&
    typeof e.status === 'number' &&
    typeof e.message === 'string'
  );
}
