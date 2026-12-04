import type { LoomErrorCode } from './types';

export class LoomError extends Error {
  readonly code: LoomErrorCode;
  readonly status: number;
  constructor(code: LoomErrorCode, message: string, status = 500) {
    super(message);
    this.name = 'LoomError';
    this.code = code;
    this.status = status;
  }
}
