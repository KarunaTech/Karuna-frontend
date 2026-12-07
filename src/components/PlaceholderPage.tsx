/* Temporary home for a role until its real screens land (later tasks replace each page). */
import RequireRole from '@/components/RequireRole';
import PortalLayout from '@/components/PortalLayout';
import { t, type MessageKey } from '@/i18n';
import type { Role } from '@/dto';
import { ROLE_HOME, useSession } from '@/lib/session';

export default function PlaceholderPage({ role, titleKey }: { role: Role; titleKey: MessageKey }) {
  const { session } = useSession();
  return (
    <RequireRole roles={[role]}>
      <PortalLayout title={t(titleKey)} nav={[{ href: ROLE_HOME[role], label: t('portal.overview'), icon: 'clipboard' }]}>
        <div className="panel">
          <p>{t('portal.signedInAs', { name: session?.user.name ?? '' })}</p>
          <p className="muted">{t('portal.comingSoon')}</p>
        </div>
      </PortalLayout>
    </RequireRole>
  );
}
