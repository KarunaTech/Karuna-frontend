/* Printable invoice with its payments and refunds, in a dialog. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import type { HospitalDto } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { formatNpr } from '@/lib/money';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { formatAddress } from '@/lib/address';

/** `hospital` is given by the platform admin's pages; staff see their own hospital. */
export default function InvoiceSheet({ invoiceId, patientName, hospital: given }: { invoiceId: string; patientName: string; hospital?: HospitalDto }) {
  const own = useHospitalId();
  const hospitalId = given?.id ?? own;
  const detail = useQuery({ queryKey: ['hospital', hospitalId, 'invoice', invoiceId], queryFn: () => api.billing.getInvoice({ invoiceId }) });
  const lookup = useQuery({ queryKey: ['public', 'hospital', hospitalId], queryFn: () => api.booking.getHospital({ hospitalId }), enabled: !given });
  const hospital = given ?? lookup.data;
  const inv = detail.data?.invoice;
  return (
    <Modal
      title={t('invoice.title')}
      wide
      actions={[
        { label: t('common.close'), cls: 'btn-ghost' },
        { label: t('slip.print'), cls: 'btn-primary', onClick: () => { window.print(); return false; } },
      ]}
    >
      <ErrorText error={detail.error} />
      {inv && (
        <div className="slip print-area" id="invoice-sheet">
          <div className="slip-head">
            <div><strong>{hospital?.name}</strong><br />{hospital && <small>{formatAddress(hospital.address)} · {hospital.phone}</small>}</div>
            <span className={`badge ${inv.status === 'PAID' ? 'b-green' : inv.status === 'UNPAID' ? 'b-amber' : 'b-gray'}`}>{t(`invoice.${inv.status}`)}</span>
          </div>
          <dl className="slip-grid" style={{ margin: '14px 0' }}>
            <dt>{t('slip.patient')}</dt><dd>{patientName}</dd>
            <dt>{t('slip.date')}</dt><dd>{formatDateBoth(nptDate(inv.createdAt))} · {nptTime(inv.createdAt)}</dd>
          </dl>
          <table className="table">
            <thead><tr><th>{t('invoice.item')}</th><th>{t('invoice.qty')}</th><th className="right">{t('invoice.amount')}</th></tr></thead>
            <tbody>
              {inv.lines.map((l, i) => <tr key={i}><td>{l.description}</td><td>{l.qty}</td><td className="right">{formatNpr(l.amountPaisa)}</td></tr>)}
              <tr><td colSpan={2}><b>{t('invoice.total')}</b></td><td className="right"><b>{formatNpr(inv.totalPaisa)}</b></td></tr>
              <tr><td colSpan={2}>{t('invoice.paid')}</td><td className="right">{formatNpr(inv.paidPaisa)}</td></tr>
            </tbody>
          </table>
          {detail.data && detail.data.payments.length > 0 && (
            <>
              <h4>{t('invoice.payments')}</h4>
              <ul>
                {detail.data.payments.map((p) => <li key={p.id}>{t(`pay.${p.method}`)} · {formatNpr(p.amountPaisa)} · {nptDate(p.at)} {nptTime(p.at)}</li>)}
              </ul>
            </>
          )}
          {detail.data && detail.data.refunds.length > 0 && (
            <>
              <h4>{t('invoice.refunds')}</h4>
              <ul>
                {detail.data.refunds.map((r) => <li key={r.id}>{formatNpr(r.amountPaisa)} · {r.reason}</li>)}
              </ul>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
