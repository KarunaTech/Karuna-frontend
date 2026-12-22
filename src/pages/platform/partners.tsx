/* Platform admin: onboarding requests from hospitals and clinics that want to join (review queue). */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import { PartnerRequestDialog, PartnerStatusBadge, formatInstant } from '@/components/admin/PartnerDialogs';
import ErrorText from '@/components/ErrorText';
import type { CSSVars } from '@/components/patient/nav';
import { useModal } from '@/components/Modal';
import { PARTNER_REQUEST_STATUSES, type PartnerRequestStatus } from '@/dto';
import { t } from '@/i18n';

const DOT: Record<PartnerRequestStatus, string> = {
  SUBMITTED: 'var(--blue)',
  IN_REVIEW: 'var(--amber)',
  APPROVED: 'var(--green)',
  REJECTED: 'var(--muted)',
};

export default function PlatformPartners() {
  const modal = useModal();
  const [filter, setFilter] = useState<PartnerRequestStatus | ''>('');
  const list = useQuery({ queryKey: ['platform', 'partners'], queryFn: () => api.partners.list() });
  const all = list.data ?? [];
  const rows = filter ? all.filter((r) => r.status === filter) : all;
  const countOf = (s: PartnerRequestStatus) => all.filter((r) => r.status === s).length;
  const openRequest = (id: string) => modal.open((close) => <PartnerRequestDialog requestId={id} onClose={close} />);

  return (
    <AdminPage position="PLATFORM_ADMIN" title={t('partners.title')}>
      <div className="stats partner-stats">
        {PARTNER_REQUEST_STATUSES.map((s) => (
          <div key={s} className="stat" style={{ '--dot': DOT[s] } as CSSVars}><b>{countOf(s)}</b><span>{t(`partners.stat.${s}`)}</span></div>
        ))}
      </div>
      <div className="chips chips-filter" role="group" aria-label={t('partners.col.status')}>
        <button type="button" className={`chip${filter === '' ? ' active' : ''}`} aria-pressed={filter === ''} onClick={() => setFilter('')}>{t('partners.filter.all')} ({all.length})</button>
        {PARTNER_REQUEST_STATUSES.map((s) => (
          <button key={s} type="button" className={`chip${filter === s ? ' active' : ''}`} aria-pressed={filter === s} data-filter={s} onClick={() => setFilter(s)}>
            {t(`partnerStatus.${s}`)} ({countOf(s)})
          </button>
        ))}
      </div>
      <ErrorText error={list.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table" id="partners-table">
            <thead><tr>
              <th>{t('partners.col.reference')}</th><th>{t('partners.col.organization')}</th><th>{t('partners.col.location')}</th>
              <th>{t('partners.col.contact')}</th><th>{t('partners.col.submitted')}</th><th>{t('partners.col.status')}</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-request={r.id} className={`row-link${r.status === 'REJECTED' ? ' dim' : ''}`} onClick={() => openRequest(r.id)}>
                  {/* A button, so the row also opens from the keyboard; its click reaches the row. */}
                  <td><button type="button" className="link-btn" data-open-request><b>{r.reference}</b></button></td>
                  <td><b>{r.organizationName}</b><br /><small className="muted">{t(`hospitalType.${r.type}`)}</small></td>
                  <td>{r.address.city}<br /><small className="muted">{r.address.state}</small></td>
                  <td>{r.primaryContact.name}<br /><small className="muted">{r.primaryContact.phone}</small></td>
                  <td><small>{formatInstant(r.submittedAt)}</small></td>
                  <td><PartnerStatusBadge status={r.status} /></td>
                </tr>
              ))}
              {list.isSuccess && rows.length === 0 && <tr><td colSpan={6} className="muted">{t('partners.empty')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
