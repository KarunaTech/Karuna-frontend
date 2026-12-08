/* Stock: batches with expiry in BS and AD, expired and expiring-soon badges, receive and adjust, and the movement list. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import Pager from '@/components/admin/Pager';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import PharmacyPage, { useBatches, useMedicines } from '@/components/pharmacy/PharmacyPage';
import { AdjustStockDialog, ReceiveBatchDialog } from '@/components/pharmacy/StockDialogs';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { useHospitalId } from '@/lib/hospital-data';
import { addDaysNpt, formatDateBoth, nptDate, nptTime, nptToday } from '@/lib/time';

const SOON_DAYS = 90;
const SIZE = 10;

function Stock() {
  const hospitalId = useHospitalId();
  const modal = useModal();
  const [medicineId, setMedicineId] = useState('');
  const [showEmpty, setShowEmpty] = useState(false);
  const [page, setPage] = useState(0);
  const medicines = useMedicines();
  const batches = useBatches();
  const movements = useQuery({
    queryKey: ['hospital', hospitalId, 'movements', medicineId, page],
    queryFn: () => api.pharmacy.movements({ hospitalId }, { medicineId: medicineId || undefined, page, size: SIZE }),
    enabled: !!hospitalId,
  });
  const meds = medicines.data ?? [];
  const all = batches.data ?? [];
  const today = nptToday(now());
  const soon = addDaysNpt(today, SOON_DAYS);
  const nameOf = (id: string) => {
    const m = meds.find((x) => x.id === id);
    return m ? `${m.name} ${m.strength}` : id;
  };
  const rows = all.filter((b) => (!medicineId || b.medicineId === medicineId) && (showEmpty || b.qty > 0));
  const batchOf = (id: string) => all.find((b) => b.id === id);

  return (
    <>
      <div className="toolbar">
        <label className="field"><span>{t('stock.medicine')}</span>
          <select className="input" name="medicine" value={medicineId} onChange={(e) => { setMedicineId(e.target.value); setPage(0); }}>
            <option value="">{t('stock.allMedicines')}</option>
            {meds.map((m) => <option key={m.id} value={m.id}>{m.name} {m.strength}</option>)}
          </select>
        </label>
        <label className="check" style={{ margin: 0 }}><input type="checkbox" name="showEmpty" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /><span>{t('stock.showEmpty')}</span></label>
        <button type="button" id="receive-batch" className="btn btn-primary" disabled={meds.length === 0} onClick={() => modal.open((close) => <ReceiveBatchDialog medicines={meds} defaultMedicineId={medicineId || undefined} onClose={close} />)}>{t('stock.receive')}</button>
      </div>
      <ErrorText error={medicines.error ?? batches.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('stock.medicine')}</th><th>{t('stock.batchNo')}</th><th>{t('stock.expiry')}</th><th className="right">{t('stock.qty')}</th><th>{t('stock.status')}</th><th /></tr></thead>
            <tbody>
              {rows.map((b) => {
                const expired = b.expiry < today;
                const expiring = !expired && b.expiry <= soon;
                return (
                  <tr key={b.id} data-batch={b.id} data-batch-med={b.medicineId} data-qty={b.qty} className={b.qty === 0 ? 'dim' : undefined}>
                    <td><b>{nameOf(b.medicineId)}</b></td>
                    <td>{b.batchNo}</td>
                    <td>{formatDateBoth(b.expiry)}</td>
                    <td className="right">{b.qty}</td>
                    <td>
                      {expired && <span className="badge b-red" data-expired>{t('stock.expired')}</span>}
                      {expiring && <span className="badge b-amber" data-expiring>{t('stock.expiringSoon')}</span>}
                      {!expired && !expiring && <span className="badge b-green">{t('stock.ok')}</span>}
                    </td>
                    <td className="right"><button type="button" className="btn btn-ghost btn-sm" data-adjust onClick={() => modal.open((close) => <AdjustStockDialog batch={b} onClose={close} />)}>{t('stock.adjust')}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {batches.isSuccess && rows.length === 0 && <div className="empty">{t('stock.none')}</div>}
      </div>

      <h3>{t('stock.movements')}</h3>
      <ErrorText error={movements.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table" id="movements">
            <thead><tr><th>{t('stock.when')}</th><th>{t('stock.medicine')}</th><th>{t('stock.batchNo')}</th><th className="right">{t('stock.change')}</th><th>{t('stock.reason')}</th></tr></thead>
            <tbody>
              {(movements.data?.items ?? []).map((m) => {
                const batch = batchOf(m.batchId);
                return (
                  <tr key={m.id} data-movement={m.id}>
                    <td>{formatDateBoth(nptDate(m.at))}<br /><small className="muted">{nptTime(m.at)}</small></td>
                    <td>{batch ? nameOf(batch.medicineId) : ''}</td>
                    <td>{batch?.batchNo ?? m.batchId}</td>
                    <td className="right">{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                    <td>{t(`stock.reasonLabel.${m.reason}`)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {movements.isSuccess && movements.data.items.length === 0 && <div className="empty">{t('stock.movementNone')}</div>}
        {movements.data && <Pager page={page} size={SIZE} total={movements.data.total} onPage={setPage} />}
      </div>
    </>
  );
}

export default function PharmacyStock() {
  return <PharmacyPage title={t('pharmacy.nav.stock')}><Stock /></PharmacyPage>;
}
