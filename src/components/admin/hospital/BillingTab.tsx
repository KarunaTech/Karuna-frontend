import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import Pager from '@/components/admin/Pager';
import ErrorText from '@/components/ErrorText';
import type { HospitalDto, InvoiceStatus } from '@/dto';
import { t } from '@/i18n';
import InvoicesTable from './InvoicesTable';

const STATUSES: InvoiceStatus[] = ['UNPAID', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED', 'VOID'];
const SIZE = 20;

export default function BillingTab({ hospital }: { hospital: HospitalDto }) {
  const [f, setF] = useState({ from: '', to: '', status: '' as InvoiceStatus | '' });
  const [page, setPage] = useState(0);
  const set = (patch: Partial<typeof f>) => { setF((v) => ({ ...v, ...patch })); setPage(0); };
  const list = useQuery({
    queryKey: ['hospital', hospital.id, 'invoices', 'platform', f, page],
    queryFn: () => api.billing.listInvoices({ hospitalId: hospital.id }, { from: f.from || undefined, to: f.to || undefined, status: f.status || undefined, page, size: SIZE }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <div className="toolbar">
        <label className="field"><span>{t('reports.from')}</span><input className="input" type="date" name="from" value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="field"><span>{t('reports.to')}</span><input className="input" type="date" name="to" value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label className="field"><span>{t('consents.status')}</span>
          <select className="input" name="status" value={f.status} onChange={(e) => set({ status: e.target.value as InvoiceStatus | '' })}>
            <option value="">{t('appointments.allStatuses')}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`invoice.${s}`)}</option>)}
          </select>
        </label>
      </div>
      <ErrorText error={list.error} />
      <div className="panel">
        <InvoicesTable hospital={hospital} rows={list.data?.items ?? []} loaded={list.isSuccess} />
        <Pager page={page} size={SIZE} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
    </>
  );
}
