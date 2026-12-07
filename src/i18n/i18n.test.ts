import { describe, expect, it } from 'vitest';
import { t } from './index';

describe('i18n', () => {
  it('looks up messages', () => {
    expect(t('common.save')).toBe('Save');
  });
  it('interpolates vars', () => {
    expect(t('booking.holdExpiresIn', { min: 4 })).toContain('4');
  });
});
