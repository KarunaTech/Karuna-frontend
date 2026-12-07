import { describe, expect, it } from 'vitest';
import { ApiError } from '../api';
import { errorMessage } from './errors';
import { en } from '../i18n/en';

describe('errorMessage', () => {
  it('maps every error code to a catalogue entry', () => {
    const codes = ['SLOT_TAKEN', 'HOLD_EXPIRED', 'DOCTOR_DOUBLE_BOOKED', 'TENANT_FORBIDDEN', 'PRESCRIPTION_REQUIRED', 'DEVICE_NOT_REGISTERED', 'DEVICE_BLOCKED', 'VALIDATION', 'NOT_FOUND', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_IMPLEMENTED', 'INTERNAL', 'NETWORK'] as const;
    for (const c of codes) expect(errorMessage(new ApiError(400, c))).toBe(en[`errors.${c}`]);
  });
  it('treats unknown throws as INTERNAL', () => {
    expect(errorMessage(new Error('x'))).toBe(en['errors.INTERNAL']);
  });
});
