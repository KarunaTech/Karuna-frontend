/* Platform admin: the SMS / WhatsApp outbox. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import { when } from '@/components/admin/DeviceTables';
import Pager from '@/components/admin/Pager';
import ErrorText from '@/components/ErrorText';
import type { NotificationChannel, NotificationStatus } from '@/dto';
import { t } from '@/i18n';

const SIZE = 20;
const CHANNELS: NotificationChannel[] = ['SMS', 'WHATSAPP', 'EMAIL'];
const STATUSES: NotificationStatus[] = ['QUEUED', 'SENT', 'FAILED'];

export default function PlatformNotifications() {
  const [channel, setChannel] = useState<NotificationChannel | ''>('');
  const [status, setStatus] = useState<NotificationStatus | ''>('');
  const [page, setPage] = useState(0);
  const q = { channel: channel || undefined, status: status || undefined, page, size: SIZE };
  const list = useQuery({ queryKey: ['platform', 'notifications', q], queryFn: () => api.admin.notifications(q) });

  return (
    <AdminPage position="PLATFORM_ADMIN" title={t('platform.nav.notifications')}>
      <div className="toolbar">
        <select className="input" aria-label={t('notify.channel')} value={channel} onChange={(e) => { setChannel(e.target.value as NotificationChannel | ''); setPage(0); }}>
          <option value="">{t('notify.allChannels')}</option>
          {CHANNELS.map((c) => <option key={c} value={c}>{t(`notify.channel.${c}`)}</option>)}
        </select>
        <select className="input" aria-label={t('consents.status')} value={status} onChange={(e) => { setStatus(e.target.value as NotificationStatus | ''); setPage(0); }}>
          <option value="">{t('notify.allStatuses')}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{t(`notify.status.${s}`)}</option>)}
        </select>
      </div>
      <ErrorText error={list.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('audit.at')}</th><th>{t('notify.channel')}</th><th>{t('notify.to')}</th><th>{t('notify.template')}</th><th>{t('notify.message')}</th><th>{t('consents.status')}</th></tr></thead>
            <tbody>
              {(list.data?.items ?? []).map((n) => (
                <tr key={n.id}>
                  <td>{when(n.createdAt)}</td>
                  <td>{t(`notify.channel.${n.channel}`)}</td>
                  <td>{n.to}</td>
                  <td>{n.template}</td>
                  <td>{n.body ?? '—'}</td>
                  <td><span className={`badge ${n.status === 'SENT' ? 'b-green' : n.status === 'FAILED' ? 'b-red' : 'b-amber'}`}>{t(`notify.status.${n.status}`)}</span></td>
                </tr>
              ))}
              {list.isSuccess && list.data.items.length === 0 && <tr><td colSpan={6} className="muted">{t('notify.none')}</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={SIZE} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
    </AdminPage>
  );
}
