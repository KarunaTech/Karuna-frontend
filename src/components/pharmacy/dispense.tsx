/* Dispensing with its outcome: the API returns the order and invoice, so the stock taken from each batch is the difference between the batch lists before and after. */
import { api } from '@/api';
import type { DispenseResultDto, MedicineDto, StockBatchDto } from '@/dto';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';
import { formatDateBoth } from '@/lib/time';

export interface Allocation {
  batch: StockBatchDto;
  taken: number;
}

export interface DispenseOutcome {
  result: DispenseResultDto;
  allocations: Allocation[];
}

export async function dispenseWithAllocation(hospitalId: string, run: () => Promise<DispenseResultDto>): Promise<DispenseOutcome> {
  const before = await api.pharmacy.listBatches({ hospitalId }, { includeEmpty: true });
  const result = await run();
  const after = await api.pharmacy.listBatches({ hospitalId }, { includeEmpty: true });
  const was = new Map(before.map((b) => [b.id, b.qty]));
  const allocations = after.flatMap((batch) => {
    const taken = (was.get(batch.id) ?? batch.qty) - batch.qty;
    return taken > 0 ? [{ batch, taken }] : [];
  });
  return { result, allocations };
}

export function DispenseResult({ outcome, medicines }: { outcome: DispenseOutcome; medicines: MedicineDto[] }) {
  const { result, allocations } = outcome;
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
              <tr key={a.batch.id} data-alloc={a.batch.id}>
                <td>{nameOf(a.batch.medicineId)}</td><td>{a.batch.batchNo}</td><td>{formatDateBoth(a.batch.expiry)}</td><td className="right">{a.taken}</td>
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
