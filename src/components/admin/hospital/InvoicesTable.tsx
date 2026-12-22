/* Invoices; a row opens the full invoice with its payments and refunds. */
import { useModal } from '@/components/Modal';
import InvoiceSheet from '@/components/reception/InvoiceSheet';
import type { HospitalDto, InvoiceDto } from '@/dto';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';

const CLASS = { PAID: 'b-green', UNPAID: 'b-amber', PARTIALLY_REFUNDED: 'b-gray', REFUNDED: 'b-gray', VOID: 'b-gray' } as const;

export default function InvoicesTable({ hospital, rows, loaded }: { hospital?: HospitalDto; rows: InvoiceDto[]; loaded: boolean }) {
  const modal = useModal();
  return (
    <div className="table-wrap">
      <table className="table" data-table="invoices">
        <thead><tr><th>{t('slip.date')}</th><th>{t('slip.patient')}</th><th>{t('phospital.items')}</th><th className="right">{t('invoice.total')}</th><th className="right">{t('invoice.paid')}</th><th>{t('consents.status')}</th></tr></thead>
        <tbody>
          {rows.map((i) => {
            const name = i.patientName ?? i.patientId;
            return (
              <tr key={i.id} data-invoice={i.id} className="row-link" onClick={() => modal.open(() => <InvoiceSheet invoiceId={i.id} patientName={name} hospital={hospital} />)}>
                <td><button type="button" className="link-btn">{formatDateBoth(nptDate(i.createdAt))}</button><br /><small className="muted">{nptTime(i.createdAt)}</small></td>
                <td><b>{name}</b></td>
                <td>{i.lines.map((l) => l.description).join(', ')}</td>
                <td className="right">{formatNpr(i.totalPaisa)}</td>
                <td className="right">{formatNpr(i.paidPaisa)}</td>
                <td><span className={`badge ${CLASS[i.status]}`}>{t(`invoice.${i.status}`)}</span></td>
              </tr>
            );
          })}
          {loaded && rows.length === 0 && <tr><td colSpan={6} className="muted">{t('phospital.noInvoices')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
