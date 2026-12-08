/* The hospital's medicine list: prices and which medicines need a prescription. */
import { useModal } from '@/components/Modal';
import ErrorText from '@/components/ErrorText';
import MedicineDialog from '@/components/pharmacy/MedicineDialog';
import PharmacyPage, { useMedicines } from '@/components/pharmacy/PharmacyPage';
import RxBadge from '@/components/pharmacy/RxBadge';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';

function Medicines() {
  const modal = useModal();
  const list = useMedicines();
  const rows = list.data ?? [];
  return (
    <>
      <div className="toolbar">
        <button type="button" id="add-medicine" className="btn btn-primary" onClick={() => modal.open((close) => <MedicineDialog onClose={close} />)}>{t('medicines.add')}</button>
      </div>
      <ErrorText error={list.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('medicines.name')}</th><th>{t('medicines.form')}</th><th>{t('medicines.strength')}</th><th className="right">{t('medicines.price')}</th><th /></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} data-medicine={m.id}>
                  <td><b>{m.name}</b> {m.prescriptionRequired && <RxBadge />}</td>
                  <td>{m.form}</td>
                  <td>{m.strength}</td>
                  <td className="right">{formatNpr(m.pricePaisa)}</td>
                  <td className="right"><button type="button" className="btn btn-ghost btn-sm" data-edit-medicine onClick={() => modal.open((close) => <MedicineDialog medicine={m} onClose={close} />)}>{t('medicines.edit')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.isSuccess && rows.length === 0 && <div className="empty">{t('medicines.none')}</div>}
      </div>
    </>
  );
}

export default function PharmacyMedicines() {
  return <PharmacyPage title={t('pharmacy.nav.medicines')}><Medicines /></PharmacyPage>;
}
