/* Add a medicine to the hospital's list, or edit one. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { MedicineDto } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { toPaisa } from '@/lib/money';
import { bad } from '../admin/form';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';

export default function MedicineDialog({ medicine, onClose }: { medicine?: MedicineDto; onClose: () => void }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(medicine?.name ?? '');
  const [form, setForm] = useState(medicine?.form ?? '');
  const [strength, setStrength] = useState(medicine?.strength ?? '');
  const [price, setPrice] = useState(medicine ? String(medicine.pricePaisa / 100) : '');
  const [rx, setRx] = useState(medicine?.prescriptionRequired ?? false);

  let pricePaisa: number | null = null;
  try {
    pricePaisa = toPaisa(price);
    if (pricePaisa < 0) pricePaisa = null;
  } catch {
    pricePaisa = null;
  }
  const save = useMutation({
    mutationFn: () => api.pharmacy.saveMedicine({ hospitalId }, { id: medicine?.id, name, form, strength, prescriptionRequired: rx, pricePaisa: pricePaisa ?? 0 }),
    onSuccess: (m) => {
      toast(t('medicines.saved', { name: m.name }), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      onClose();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (pricePaisa !== null) save.mutate();
  };
  return (
    <Modal title={medicine ? t('medicines.editTitle', { name: medicine.name }) : t('medicines.addTitle')}>
      <form id="medicine-form" onSubmit={submit} noValidate>
        <div className="form-grid">
          <label className="field"><span>{t('medicines.name')}</span><input className="input" name="name" value={name} onChange={(e) => setName(e.target.value)} {...bad(save.error, 'name')} /></label>
          <label className="field"><span>{t('medicines.form')}</span><input className="input" name="form" value={form} onChange={(e) => setForm(e.target.value)} {...bad(save.error, 'form')} /></label>
          <label className="field"><span>{t('medicines.strength')}</span><input className="input" name="strength" value={strength} onChange={(e) => setStrength(e.target.value)} {...bad(save.error, 'strength')} /></label>
          <label className="field"><span>{t('medicines.price')}</span>
            <input className="input" name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={pricePaisa === null && price !== '' ? true : undefined} {...bad(save.error, 'pricePaisa')} />
          </label>
        </div>
        <p className="muted small">{t('medicines.priceHint')}</p>
        <label className="check"><input type="checkbox" name="prescriptionRequired" checked={rx} onChange={(e) => setRx(e.target.checked)} /><span>{t('medicines.rxRequired')}</span></label>
        <ErrorText error={save.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="medicine-save" className="btn btn-primary" disabled={save.isPending || pricePaisa === null}>{t('common.save')}</button>
        </div>
      </form>
    </Modal>
  );
}
