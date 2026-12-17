// Every text key the screens build from an enum value must exist, so no screen ever asks for missing text.
import { describe, expect, it } from 'vitest';
import { HOSPITAL_TYPES, POSITIONS } from '../dto';
import { en } from './en';

const ENUMS: Record<string, readonly string[]> = {
  'position.': POSITIONS,
  'hospitalType.': HOSPITAL_TYPES,
  'dprofile.': ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'],
  'status.': ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW'],
  'source.': ['ONLINE', 'WALK_IN', 'PHONE'],
  'invoice.': ['UNPAID', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED', 'VOID'],
  'pay.': ['ESEWA', 'KHALTI', 'FONEPAY', 'CASH'],
  'gender.': ['MALE', 'FEMALE', 'OTHER'],
  'schedule.mode.': ['SLOT', 'TOKEN'],
  'pdoctors.tier.': ['STANDARD', 'PREMIUM'],
  'notify.channel.': ['SMS', 'WHATSAPP'],
  'notify.status.': ['QUEUED', 'SENT', 'FAILED'],
  'lab.': ['ORDERED', 'RESULTED'],
  'weekday.': ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'],
};

describe('text keys built from enum values', () => {
  for (const [prefix, values] of Object.entries(ENUMS)) {
    it(`${prefix}* covers every value`, () => {
      const missing = values.filter((v) => !(`${prefix}${v}` in en));
      expect(missing).toEqual([]);
    });
  }
});
