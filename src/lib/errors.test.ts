import { describe, expect, it } from 'vitest';
import { ApiError } from '../api';
import { detailMessages, errorMessage, fullErrorMessage } from './errors';
import { en } from '../i18n/en';

describe('errorMessage', () => {
  it('maps every error code to a catalogue entry', () => {
    const codes = ['SLOT_TAKEN', 'HOLD_EXPIRED', 'DOCTOR_DOUBLE_BOOKED', 'TENANT_FORBIDDEN', 'PRESCRIPTION_REQUIRED', 'DEVICE_NOT_REGISTERED', 'DEVICE_BLOCKED', 'VALIDATION', 'NOT_FOUND', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_IMPLEMENTED', 'INTERNAL', 'NETWORK'] as const;
    for (const c of codes) expect(errorMessage(new ApiError(400, c))).toBe(en[`errors.${c}`]);
  });
  it('treats unknown throws as INTERNAL', () => {
    expect(errorMessage(new Error('x'))).toBe(en['errors.INTERNAL']);
  });
  it('lists the server field messages once each under the generic line', () => {
    const e = new ApiError(422, 'VALIDATION', 'x', { lines: 'Not enough usable stock of Paracetamol (short by 3)', other: 'Not enough usable stock of Paracetamol (short by 3)', qty: 'Quantity is required' });
    expect(detailMessages(e)).toEqual(['Not enough usable stock of Paracetamol (short by 3)', 'Quantity is required']);
    expect(fullErrorMessage(e)).toBe(`${en['errors.VALIDATION']} Not enough usable stock of Paracetamol (short by 3) Quantity is required`);
    expect(detailMessages(new Error('x'))).toEqual([]);
  });
});
