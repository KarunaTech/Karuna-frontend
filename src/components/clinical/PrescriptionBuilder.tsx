/* Prescription: search the hospital's medicines, set dose, frequency, days and quantity, save. Saving sends the order to the pharmacy.
   The visit's doctor can keep editing it after the visit is closed, until the pharmacy dispenses it. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import type { MedicineDto, PrescriptionDto, PrescriptionLineDto } from '@/dto';
import { t } from '@/i18n';
import { useReportDirty, type DirtyReporter } from './dirty';
import ErrorText from '../ErrorText';
import RxBadge from '../pharmacy/RxBadge';
import { useVisitAction } from './useVisitAction';

type Line = { medicineId: string; dose: string; frequency: string; days: string; qty: string };

const fromDto = (l: PrescriptionLineDto): Line => ({ medicineId: l.medicineId, dose: l.dose, frequency: l.frequency, days: String(l.days), qty: String(l.qty) });

export default function PrescriptionBuilder({ hospitalId, visitId, prescription, closed, dispensed, onDirty }: { hospitalId: string; visitId: string; prescription?: PrescriptionDto; closed: boolean; dispensed: boolean; onDirty?: DirtyReporter }) {
  // Locked only once the pharmacy has handed the medicines out; a closed visit stays editable until then.
  const locked = dispensed;
  const medicines = useQuery({ queryKey: ['hospital', hospitalId, 'medicines'], queryFn: () => api.pharmacy.listMedicines({ hospitalId }) });
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<Line[]>(() => (prescription?.lines ?? []).map(fromDto));
  const save = useVisitAction(
    hospitalId,
    () => api.clinical.savePrescription({ visitId }, { lines: lines.map((l) => ({ medicineId: l.medicineId, dose: l.dose, frequency: l.frequency, days: Number(l.days), qty: Number(l.qty) })) }),
    () => t('visit.rxSaved'),
  );
  const saved = (prescription?.lines ?? []).map(fromDto);
  useReportDirty(onDirty, !locked && JSON.stringify(lines) !== JSON.stringify(saved));
  // A locked prescription shows only what was saved, never a local draft.
  const shown = locked ? saved : lines;
  const all = medicines.data ?? [];
  const byId = new Map(all.map((m) => [m.id, m]));
  const q = search.trim().toLowerCase();
  const found = q ? all.filter((m) => m.name.toLowerCase().includes(q) && !lines.some((l) => l.medicineId === m.id)).slice(0, 8) : [];
  const label = (m: MedicineDto | undefined, id: string) => (m ? `${m.name} ${m.strength}` : id);
  const patch = (id: string, change: Partial<Line>) => setLines(lines.map((l) => (l.medicineId === id ? { ...l, ...change } : l)));

  return (
    <div>
      {locked && <p id="rx-locked" className="muted small">{t('visit.rxLocked')}</p>}
      {closed && !locked && <p id="rx-edit-closed" className="muted small">{t('visit.rxEditClosed')}</p>}
      {!locked && (
        <>
          <label className="field"><span>{t('visit.rxSearch')}</span>
            <input className="input" id="rx-search" name="rxSearch" autoComplete="off" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <ErrorText error={medicines.error} />
          {q && (
            <ul className="chips" style={{ listStyle: 'none', padding: 0 }}>
              {found.map((m) => (
                <li key={m.id} data-rx-result={m.id} className="chip" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span>{label(m, m.id)}</span>
                  {m.prescriptionRequired && <RxBadge />}
                  <button type="button" className="btn btn-ghost btn-xs" data-rx-add onClick={() => { setLines([...lines, { medicineId: m.id, dose: m.strength, frequency: '', days: '', qty: '' }]); setSearch(''); }}>{t('visit.rxAdd')}</button>
                </li>
              ))}
              {found.length === 0 && <li className="muted">{t('visit.rxNoMatch')}</li>}
            </ul>
          )}
        </>
      )}
      {shown.length === 0 && <p className="muted">{t('visit.rxNone')}</p>}
      {shown.map((l) => {
        const m = byId.get(l.medicineId);
        return (
          <div key={l.medicineId} className="panel" data-rx-line={l.medicineId} style={{ marginTop: 10 }}>
            <div className="panel-head">
              <b>{label(m, l.medicineId)}</b>
              {m?.prescriptionRequired && <RxBadge />}
              {!locked && <button type="button" className="btn btn-ghost btn-xs" data-rx-remove onClick={() => setLines(lines.filter((x) => x.medicineId !== l.medicineId))}>{t('visit.rxRemove')}</button>}
            </div>
            {locked ? (
              <p className="muted small">{l.dose} · {l.frequency} · {l.days} · {l.qty}</p>
            ) : (
              <div className="form-grid">
                <label className="field"><span>{t('visit.rxDose')}</span><input className="input" name="dose" value={l.dose} onChange={(e) => patch(l.medicineId, { dose: e.target.value })} /></label>
                <label className="field"><span>{t('visit.rxFrequency')}</span><input className="input" name="frequency" value={l.frequency} onChange={(e) => patch(l.medicineId, { frequency: e.target.value })} /></label>
                <label className="field"><span>{t('visit.rxDays')}</span><input className="input" name="days" inputMode="numeric" value={l.days} onChange={(e) => patch(l.medicineId, { days: e.target.value })} /></label>
                <label className="field"><span>{t('visit.rxQty')}</span><input className="input" name="qty" inputMode="numeric" value={l.qty} onChange={(e) => patch(l.medicineId, { qty: e.target.value })} /></label>
              </div>
            )}
          </div>
        );
      })}
      {!locked && (
        <>
          <ErrorText error={save.error} />
          <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="button" id="rx-save" className="btn btn-primary btn-sm" disabled={save.isPending || lines.length === 0} onClick={() => save.mutate(undefined)}>{t('visit.rxSave')}</button>
          </div>
        </>
      )}
    </div>
  );
}
