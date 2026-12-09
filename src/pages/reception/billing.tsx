/* Reception: invoices of the hospital for a date range, take the payment of an unpaid one, print an invoice. */
import { useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, api } from '@/api';
import Pager from '@/components/admin/Pager';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import InvoiceSheet from '@/components/reception/InvoiceSheet';
import PaymentDialog from '@/components/reception/PaymentDialog';
import ReceptionPage from '@/components/reception/ReceptionPage';
import type { InvoiceStatus } from '@/dto';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { useHospitalId } from '@/lib/hospital-data';
import { formatNpr } from '@/lib/money';
import { addDaysNpt, nptDate, nptToday } from '@/lib/time';

const STATUSES: InvoiceStatus[] = ['UNPAID', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED', 'VOID'];
const BADGE: Record<InvoiceStatus, string> = { UNPAID: 'b-amber', PAID: 'b-green', PARTIALLY_REFUNDED: 'b-gray', REFUNDED: 'b-gray', VOID: 'b-gray' };
const SIZE = 20;

function Billing() {
  const hospitalId = useHospitalId();
  const modal = useModal();
  const today = nptToday(now());
  const [from, setFrom] = useState(addDaysNpt(today, -7));
  const [to, setTo] = useState(today);
  const [status, setStatus] = useState<InvoiceStatus | ''>('');
  const [page, setPage] = useState(0);
  const list = useQuery({
    queryKey: ['hospital', hospitalId, 'invoices', from, to, status, page],
    queryFn: () => api.billing.listInvoices({ hospitalId }, { from, to, status: status || undefined, page, size: SIZE }),
    enabled: !!from && !!to,
  });
  const rows = list.data?.items ?? [];
  const patientIds = [...new Set(rows.map((i) => i.patientId))];
  const patients = useQueries({
    queries: patientIds.map((id) => ({ queryKey: ['hospital', hospitalId, 'patient', id], queryFn: () => api.patients.get({ hospitalId, patientId: id }), staleTime: 60_000, retry: false })),
  });
  // Only a lookup that finds nothing (NOT_FOUND) gets the generic label; other failures are shown above.
  const nameOf = (id: string) => {
    const q = patients[patientIds.indexOf(id)];
    return q?.data?.name ?? (q?.error instanceof ApiError && q.error.code === 'NOT_FOUND' ? t('billing.pharmacyCustomer') : '…');
  };

  return (
    <>
      <div className="toolbar">
        <label className="field"><span>{t('reports.from')}</span><input className="input" type="date" name="from" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0); }} /></label>
        <label className="field"><span>{t('reports.to')}</span><input className="input" type="date" name="to" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }} /></label>
        <label className="field"><span>{t('consents.status')}</span>
          <select className="input" name="status" value={status} onChange={(e) => { setStatus(e.target.value as InvoiceStatus | ''); setPage(0); }}>
            <option value="">{t('appointments.allStatuses')}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`invoice.${s}`)}</option>)}
          </select>
        </label>
      </div>
      <ErrorText error={list.error ?? patients.find((p) => p.error && !(p.error instanceof ApiError && p.error.code === 'NOT_FOUND'))?.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('slip.date')}</th><th>{t('slip.patient')}</th><th>{t('invoice.item')}</th><th className="right">{t('invoice.total')}</th><th className="right">{t('invoice.paid')}</th><th>{t('consents.status')}</th><th /></tr></thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id} data-invoice={i.id}>
                  <td>{nptDate(i.createdAt)}</td>
                  <td><b>{nameOf(i.patientId)}</b></td>
                  <td>{i.lines.map((l) => l.description).join(', ')}</td>
                  <td className="right">{formatNpr(i.totalPaisa)}</td>
                  <td className="right">{formatNpr(i.paidPaisa)}</td>
                  <td><span className={`badge ${BADGE[i.status]}`}>{t(`invoice.${i.status}`)}</span></td>
                  <td className="right">
                    <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                      {i.status === 'UNPAID' && <button className="btn btn-primary btn-sm" data-record onClick={() => modal.open((close) => <PaymentDialog invoice={i} patientName={nameOf(i.patientId)} onClose={close} />)}>{t('billing.record')}</button>}
                      <button className="btn btn-ghost btn-sm" data-print onClick={() => modal.open(() => <InvoiceSheet invoiceId={i.id} patientName={nameOf(i.patientId)} />)}>{t('invoice.view')}</button>
                    </div>
                  </td>
                </tr>
              ))}
              {list.isSuccess && rows.length === 0 && <tr><td colSpan={7} className="muted">{t('billing.none')}</td></tr>}
            </tbody>
          </table>
        </div>
        {list.data && <Pager page={page} size={SIZE} total={list.data.total} onPage={setPage} />}
      </div>
    </>
  );
}

export default function ReceptionBilling() {
  return <ReceptionPage title={t('reception.nav.billing')}>{() => <Billing />}</ReceptionPage>;
}
