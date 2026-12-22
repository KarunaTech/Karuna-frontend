// Notification outbox of the mock backend: rows are only stored (status QUEUED); nothing is sent in Phase 1.
import type { NotificationChannel, NotificationDto } from '../dto';
import { BRAND } from '../lib/brand';
import { mockNow, uid } from './db';
import type { MockDb } from './db';

/** Message texts by template key; `{name}` placeholders are filled from `vars`. */
const TEMPLATES: Record<string, string> = {
  BOOKING_CONFIRMED: '{brand}: booking {ref} confirmed with {doctor} at {hospital} on {when}.',
  BOOKING_RESCHEDULED: '{brand}: booking {ref} with {doctor} at {hospital} moved to {when}.',
  BOOKING_CANCELLED: '{brand}: booking {ref} with {doctor} at {hospital} on {when} is cancelled. Refund: {refund}.',
  PARTNER_RECEIVED: '{brand}: we received onboarding request {ref} for {org}. Our partnerships team will call you to verify the details.',
  PARTNER_APPROVED: '{brand}: {org} is approved (request {ref}). Your client admin login has been created; we will share the sign-in details with you securely.',
  CONTACT_CODE: '{brand}: {code} is the code to confirm {name} as the {role} contact of {org}. It expires in {minutes} minutes.',
  PARTNER_REJECTED: '{brand}: we could not approve onboarding request {ref} for {org}. Our team will contact you with the reason.',
};

function render(template: string, vars: Record<string, string>): string {
  const text = TEMPLATES[template] ?? template;
  return text.replace(/\{(\w+)\}/g, (_m, key: string) => (key === 'brand' ? BRAND : vars[key] ?? ''));
}

/**
 * Queues one message. `vars` fill the template; `hospitalId` and `appointmentId` (when given) are stored on the row.
 * Part of the caller's transaction (saved with it).
 */
export function queueNotification(
  db: MockDb,
  channel: NotificationChannel,
  to: string,
  template: string,
  vars: Record<string, string> = {},
): NotificationDto {
  const row: NotificationDto = {
    id: uid('ntf'),
    channel,
    to,
    template,
    status: 'QUEUED',
    createdAt: mockNow().toISOString(),
    body: render(template, vars),
  };
  if (vars.hospitalId) row.hospitalId = vars.hospitalId;
  if (vars.appointmentId) row.appointmentId = vars.appointmentId;
  db.notifications.push(row);
  return row;
}

/** One SMS and one WhatsApp row for the same event. */
export function queueBoth(db: MockDb, to: string, template: string, vars: Record<string, string> = {}): void {
  queueNotification(db, 'SMS', to, template, vars);
  queueNotification(db, 'WHATSAPP', to, template, vars);
}
