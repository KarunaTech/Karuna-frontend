/* What a dispense or over-the-counter sale did: the batches the stock came from and the medicine lines added to the invoice. */
import type { DispenseResultDto, MedicineDto } from '@/dto';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';
import { formatDateBoth } from '@/lib/time';

export function DispenseResult({ result, medicines }: { result: DispenseResultDto; medicines: MedicineDto[] }) {
  const { allocations } = result;
  const nameOf = (id: string) => {
    const m = medicines.find((x) => x.id === id);
    return m ? `${m.name} ${m.strength}` : id;
  };
  return (
    <div className="panel" id="dispense-result">
      <h3 style={{ marginTop: 0 }}>{t('pharmacy.result')}: {result.order.patientName}</h3>
      <h4>{t('pharmacy.allocation')}</h4>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>{t('pharmacy.medicine')}</th><th>{t('pharmacy.batch')}</th><th>{t('pharmacy.expiry')}</th><th className="right">{t('pharmacy.taken')}</th></tr></thead>
          <tbody>
            {allocations.map((a) => (
              <tr key={a.batchId} data-alloc={a.batchId}>
                <td>{nameOf(a.medicineId)}</td><td>{a.batchNo}</td><td>{formatDateBoth(a.expiry)}</td><td className="right">{a.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h4>{t('pharmacy.invoiceLines')}</h4>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>{t('invoice.item')}</th><th>{t('invoice.qty')}</th><th className="right">{t('invoice.amount')}</th></tr></thead>
          <tbody>
            {result.invoice.lines.filter((l) => l.kind === 'MEDICINE').map((l, i) => (
              <tr key={i}><td>{l.description}</td><td>{l.qty}</td><td className="right">{formatNpr(l.amountPaisa)}</td></tr>
            ))}
            <tr><td colSpan={2}><b>{t('invoice.total')}</b></td><td className="right"><b>{formatNpr(result.invoice.totalPaisa)}</b></td></tr>
          </tbody>
        </table>
      </div>
      <p className="muted small">{t('pharmacy.invoiceStatus')}: {t(`invoice.${result.invoice.status}`)}</p>
    </div>
  );
}
