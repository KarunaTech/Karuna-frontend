import { useRouter } from 'next/router';
import { useEffect, type ReactNode } from 'react';
import type { Role } from '@/dto';
import { t } from '@/i18n';
import { ROLE_HOME, loginPathFor, useSession } from '@/lib/session';

/** Renders children only for a signed-in user holding one of `roles`; otherwise redirects. */
export default function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const router = useRouter();
  const { session, roles: mine, activeRole, ready } = useSession();
  const allowed = !!session && mine.some((r) => roles.includes(r));

  useEffect(() => {
    if (!ready) return;
    if (!session) router.replace(loginPathFor(roles));
    else if (!allowed) router.replace(mine.length > 0 ? ROLE_HOME[activeRole ?? mine[0]] : loginPathFor(roles));
  }, [ready, session, allowed, mine, activeRole, roles, router]);

  if (!ready || !allowed) return <div className="empty" role="status">{t('portal.loading')}</div>;
  return <>{children}</>;
}
