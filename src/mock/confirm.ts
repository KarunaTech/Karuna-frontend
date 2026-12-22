// Re-entering the signed-in user's password before a serious action (deactivating a hospital or a plan).
import type { ConfirmPasswordRequest } from '../dto';
import { invalid } from './ctx';
import type { MockCtx } from './ctx';

/** Checks `body.password` against the caller's own password (422 on `password` when missing or wrong) and returns the trimmed reason. */
export function confirmPassword(ctx: MockCtx, body: ConfirmPasswordRequest | undefined): string {
  if (!body?.password) invalid({ password: 'Enter your password' });
  const user = ctx.db.users.find((u) => u.id === ctx.session!.user.id);
  if (!user || body!.password !== user.password) invalid({ password: 'Wrong password' });
  const reason = typeof body?.reason === 'string' ? body.reason.trim().replace(/\s+/g, ' ') : '';
  if (reason.length > 300) invalid({ reason: 'Use at most 300 characters' });
  return reason;
}
