import { useRouter } from 'next/router';
import { useEffect, type ReactNode } from 'react';
import type { Position } from '@/dto';
import { t } from '@/i18n';
import { POSITION_HOME, loginPathFor, useSession } from '@/lib/session';

/** Renders children only for a signed-in user holding one of `positions`; otherwise redirects. */
export default function RequirePosition({ positions, children }: { positions: Position[]; children: ReactNode }) {
  const router = useRouter();
  const { session, positions: mine, activePosition, ready } = useSession();
  const allowed = !!session && mine.some((r) => positions.includes(r));

  useEffect(() => {
    if (!ready) return;
    if (!session) router.replace(loginPathFor(positions));
    else if (!allowed) router.replace(mine.length > 0 ? POSITION_HOME[activePosition ?? mine[0]] : loginPathFor(positions));
  }, [ready, session, allowed, mine, activePosition, positions, router]);

  if (!ready || !allowed) return <div className="empty" role="status">{t('portal.loading')}</div>;
  return <>{children}</>;
}
