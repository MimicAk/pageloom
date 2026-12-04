import { loomError } from './errors';

/** Longest page key the server accepts, in UTF-16 code units. */
export const MAX_KEY_LENGTH = 200;

/** C0 and C1 control characters, DEL, and the Unicode line and paragraph separators. */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029) return true;
  }
  return false;
}

/** Returns why a page key is not acceptable, or `null` when it is fine. */
export function getKeyProblem(key: unknown): string | null {
  if (typeof key !== 'string' || key.length === 0) return 'The page key is missing.';
  if (key.length > MAX_KEY_LENGTH) return `The page key is longer than ${MAX_KEY_LENGTH} characters.`;
  if (hasControlCharacter(key)) return 'The page key contains control characters.';
  if (key.includes(String.fromCharCode(92))) return 'The page key contains a backslash.';
  if (key.trim() !== key) return 'The page key starts or ends with white space.';
  if (key.split('/').some((segment) => segment === '..')) return 'The page key contains a ".." segment.';
  return null;
}

export function isValidKey(key: unknown): key is string {
  return getKeyProblem(key) === null;
}

export function assertValidKey(key: unknown): asserts key is string {
  const problem = getKeyProblem(key);
  if (problem) throw loomError('invalid', problem);
}
