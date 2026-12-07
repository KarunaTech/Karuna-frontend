import type { ErrorCode } from '../dto/common';

/** Codes produced on the client side only (never sent by the Java backend). */
export type ClientErrorCode = 'INTERNAL' | 'NOT_IMPLEMENTED' | 'NETWORK';

/** Every failed API call rejects with this. `code` follows spec §3. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | ClientErrorCode;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    status: number,
    code: ErrorCode | ClientErrorCode,
    message?: string,
    fieldErrors?: Record<string, string>,
  ) {
    super(message ?? code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}
