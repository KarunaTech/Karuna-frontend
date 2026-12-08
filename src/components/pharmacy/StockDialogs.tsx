/* Dialogs of the stock page: receive a new batch, adjust an existing one. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { MedicineDto, StockAdjustReason, StockBatchDto } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { bad } from '../admin/form';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';

function useStockMutation<V>(fn: (v: V) => Promise<StockBatchDto>, message: (b: StockBatchDto) => string, onClose: () => void) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: (b) => {
      toast(message(b), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      onClose();
    },
  });
}

export function ReceiveBatchDialog({ medicines, defaultMedicineId, onClose }: { medicines: MedicineDto[]; defaultMedicineId?: string; onClose: () => void }) {
  const hospitalId = useHospitalId();
  const [medicineId, setMedicineId] = useState(defaultMedicineId ?? medicines[0]?.id ?? '');
  const [batchNo, setBatchNo] = useState('');
  const [expiry, setExpiry] = useState('');
  const [qty, setQty] = useState('');
  const receive = useStockMutation(
    () => api.pharmacy.receiveBatch({ hospitalId }, { medicineId, batchNo: batchNo.trim(), expiry, qty: Number(qty) }),
    (b) => t('stock.received', { batch: b.batchNo }),
    onClose,
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    receive.mutate(undefined);
  };
  return (
    <Modal title={t('stock.receiveTitle')}>
      <form id="receive-form" onSubmit={submit} noValidate>
        <label className="field"><span>{t('stock.medicine')}</span>
          <select className="input" name="medicineId" value={medicineId} onChange={(e) => setMedicineId(e.target.value)} {...bad(receive.error, 'medicineId')}>
            {medicines.map((m) => <option key={m.id} value={m.id}>{m.name} {m.strength}</option>)}
          </select>
        </label>
        <div className="form-grid">
          <label className="field"><span>{t('stock.batchNo')}</span><input className="input" name="batchNo" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} {...bad(receive.error, 'batchNo')} /></label>
          <label className="field"><span>{t('pharmacy.expiry')}</span><input className="input" type="date" name="expiry" value={expiry} onChange={(e) => setExpiry(e.target.value)} {...bad(receive.error, 'expiry')} /></label>
          <label className="field"><span>{t('stock.qty')}</span><input className="input" name="qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} {...bad(receive.error, 'qty')} /></label>
        </div>
        <ErrorText error={receive.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="receive-save" className="btn btn-primary" disabled={receive.isPending}>{t('stock.receive')}</button>
        </div>
      </form>
    </Modal>
  );
}

export function AdjustStockDialog({ batch, onClose }: { batch: StockBatchDto; onClose: () => void }) {
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState<StockAdjustReason>('ADJUST');
  const [note, setNote] = useState('');
  const adjust = useStockMutation(
    () => api.pharmacy.adjustStock({ batchId: batch.id }, { delta: Number(delta), reason, note: note.trim() || undefined }),
    (b) => t('stock.adjusted', { batch: b.batchNo }),
    onClose,
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    adjust.mutate(undefined);
  };
  return (
    <Modal title={t('stock.adjustTitle', { batch: batch.batchNo })}>
      <form id="adjust-form" onSubmit={submit} noValidate>
        <p className="muted">{t('stock.qty')}: {batch.qty}</p>
        <label className="field"><span>{t('stock.delta')}</span><input className="input" name="delta" inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value)} {...bad(adjust.error, 'delta')} /></label>
        <label className="field"><span>{t('stock.reason')}</span>
          <select className="input" name="reason" value={reason} onChange={(e) => setReason(e.target.value as StockAdjustReason)}>
            {(['ADJUST', 'EXPIRE'] as StockAdjustReason[]).map((r) => <option key={r} value={r}>{t(`stock.reasonLabel.${r}`)}</option>)}
          </select>
        </label>
        <label className="field"><span>{t('stock.note')}</span><input className="input" name="note" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <ErrorText error={adjust.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="adjust-save" className="btn btn-primary" disabled={adjust.isPending}>{t('stock.adjust')}</button>
        </div>
      </form>
    </Modal>
  );
}
