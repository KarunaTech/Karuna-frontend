/* Medicines with stock on hand, their batches, the medicine orders and the stock movements. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import Pager from '@/components/admin/Pager';
import ErrorText from '@/components/ErrorText';
import RxBadge from '@/components/pharmacy/RxBadge';
import type { MedicineOrderStatus } from '@/dto';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { formatNpr } from '@/lib/money';
import { formatDateBoth, nptDate, nptTime, nptToday } from '@/lib/time';

const VIEWS = ['medicines', 'batches', 'orders', 'movements'] as const;
const SIZE = 20;

export default function PharmacyTab({ hospitalId }: { hospitalId: string }) {
  const [view, setView] = useState<(typeof VIEWS)[number]>('medicines');
  const [status, setStatus] = useState<MedicineOrderStatus>('PENDING');
  const [page, setPage] = useState(0);
  const today = nptToday(now());
  const medicines = useQuery({ queryKey: ['hospital', hospitalId, 'platform-medicines'], queryFn: () => api.pharmacy.listMedicines({ hospitalId }) });
  const batches = useQuery({ queryKey: ['hospital', hospitalId, 'platform-batches'], queryFn: () => api.pharmacy.listBatches({ hospitalId }, { includeEmpty: true }) });
  const orders = useQuery({ queryKey: ['hospital', hospitalId, 'platform-orders', status], queryFn: () => api.pharmacy.orders({ hospitalId }, { status }), enabled: view === 'orders' });
  const movements = useQuery({ queryKey: ['hospital', hospitalId, 'platform-movements', page], queryFn: () => api.pharmacy.movements({ hospitalId }, { page, size: SIZE }), enabled: view === 'movements' });
  const medicine = (id?: string) => {
    const m = medicines.data?.find((x) => x.id === id);
    return m ? `${m.name} ${m.strength}` : id ?? '—';
  };
  const batchOf = (id: string) => batches.data?.find((b) => b.id === id);
  // Expired batches cannot be dispensed, so they do not count as stock.
  const onHand = (id: string) => (batches.data ?? []).filter((b) => b.medicineId === id && b.expiry >= today).reduce((n, b) => n + b.qty, 0);

  return (
    <>
      <div className="toolbar">
        <div className="chips chips-filter" style={{ margin: 0 }} id="pharmacy-views">
          {VIEWS.map((v) => <button key={v} type="button" className={`chip ${v === view ? 'active' : ''}`} aria-pressed={v === view} data-view={v} onClick={() => setView(v)}>{t(`phospital.pharmacy.${v}`)}</button>)}
        </div>
        {view === 'orders' && (
          <select className="input" style={{ width: 'auto' }} aria-label={t('consents.status')} value={status} onChange={(e) => setStatus(e.target.value as MedicineOrderStatus)}>
            <option value="PENDING">{t('phospital.order.PENDING')}</option>
            <option value="DISPENSED">{t('phospital.order.DISPENSED')}</option>
          </select>
        )}
      </div>
      <ErrorText error={medicines.error ?? batches.error ?? orders.error ?? movements.error} />
      <div className="panel">
        <div className="table-wrap">
          {view === 'medicines' && (
            <table className="table" data-table="medicines">
              <thead><tr><th>{t('medicines.name')}</th><th>{t('medicines.form')}</th><th>{t('medicines.strength')}</th><th className="right">{t('medicines.price')}</th><th className="right">{t('stock.qty')}</th></tr></thead>
              <tbody>
                {(medicines.data ?? []).map((m) => (
                  <tr key={m.id}><td><b>{m.name}</b> {m.prescriptionRequired && <RxBadge />}</td><td>{m.form}</td><td>{m.strength}</td><td className="right">{formatNpr(m.pricePaisa)}</td><td className="right">{batches.isSuccess ? onHand(m.id) : '—'}</td></tr>
                ))}
                {medicines.isSuccess && medicines.data.length === 0 && <tr><td colSpan={5} className="muted">{t('medicines.none')}</td></tr>}
              </tbody>
            </table>
          )}
          {view === 'batches' && (
            <table className="table" data-table="batches">
              <thead><tr><th>{t('stock.medicine')}</th><th>{t('stock.batchNo')}</th><th>{t('stock.expiry')}</th><th className="right">{t('stock.qty')}</th><th>{t('stock.status')}</th></tr></thead>
              <tbody>
                {(batches.data ?? []).map((b) => (
                  <tr key={b.id} className={b.qty === 0 ? 'dim' : undefined}>
                    <td><b>{medicine(b.medicineId)}</b></td><td>{b.batchNo}</td><td>{formatDateBoth(b.expiry)}</td><td className="right">{b.qty}</td>
                    <td><span className={`badge ${b.expiry < today ? 'b-red' : 'b-green'}`}>{t(b.expiry < today ? 'stock.expired' : 'stock.ok')}</span></td>
                  </tr>
                ))}
                {batches.isSuccess && batches.data.length === 0 && <tr><td colSpan={5} className="muted">{t('stock.none')}</td></tr>}
              </tbody>
            </table>
          )}
          {view === 'orders' && (
            <table className="table" data-table="orders">
              <thead><tr><th>{t('slip.date')}</th><th>{t('slip.patient')}</th><th>{t('phospital.pharmacy.medicines')}</th></tr></thead>
              <tbody>
                {(orders.data ?? []).map((o) => (
                  <tr key={o.id}><td>{formatDateBoth(nptDate(o.createdAt))}<br /><small className="muted">{nptTime(o.createdAt)}</small></td><td><b>{o.patientName ?? o.patientId}</b></td><td>{o.lines.map((l) => `${medicine(l.medicineId)} × ${l.qty}`).join(', ')}</td></tr>
                ))}
                {orders.isSuccess && orders.data.length === 0 && <tr><td colSpan={3} className="muted">{t('phospital.noOrders')}</td></tr>}
              </tbody>
            </table>
          )}
          {view === 'movements' && (
            <table className="table" data-table="movements">
              <thead><tr><th>{t('stock.when')}</th><th>{t('stock.medicine')}</th><th>{t('stock.batchNo')}</th><th className="right">{t('stock.change')}</th><th>{t('stock.reason')}</th></tr></thead>
              <tbody>
                {(movements.data?.items ?? []).map((m) => (
                  <tr key={m.id}><td>{formatDateBoth(nptDate(m.at))}<br /><small className="muted">{nptTime(m.at)}</small></td><td>{medicine(batchOf(m.batchId)?.medicineId)}</td><td>{batchOf(m.batchId)?.batchNo ?? m.batchId}</td><td className="right">{m.delta > 0 ? `+${m.delta}` : m.delta}</td><td>{t(`stock.reasonLabel.${m.reason}`)}</td></tr>
                ))}
                {movements.isSuccess && movements.data.items.length === 0 && <tr><td colSpan={5} className="muted">{t('stock.movementNone')}</td></tr>}
              </tbody>
            </table>
          )}
        </div>
        {view === 'movements' && <Pager page={page} size={SIZE} total={movements.data?.total ?? 0} onPage={setPage} />}
      </div>
    </>
  );
}
