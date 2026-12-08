/* Over-the-counter sale: pick the patient to bill, choose medicines, sell. Prescription-only medicines are refused without a prescription. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import ErrorText from '@/components/ErrorText';
import PharmacyPage, { useMedicines } from '@/components/pharmacy/PharmacyPage';
import { DispenseResult, dispenseWithAllocation, type DispenseOutcome } from '@/components/pharmacy/dispense';
import RxBadge from '@/components/pharmacy/RxBadge';
import PatientPicker from '@/components/reception/PatientPicker';
import { useToast } from '@/components/Toast';
import type { PatientDto } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { formatNpr } from '@/lib/money';

function Counter() {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const medicines = useMedicines();
  const [patient, setPatient] = useState<PatientDto | null>(null);
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<{ medicineId: string; qty: string }[]>([]);
  const [outcome, setOutcome] = useState<DispenseOutcome | null>(null);
  const meds = medicines.data ?? [];
  const q = search.trim().toLowerCase();
  const found = q ? meds.filter((m) => m.name.toLowerCase().includes(q) && !lines.some((l) => l.medicineId === m.id)).slice(0, 8) : [];

  const sell = useMutation({
    mutationFn: () => dispenseWithAllocation(hospitalId, () => api.pharmacy.dispenseOverCounter({ hospitalId }, { patientId: patient?.id, lines: lines.map((l) => ({ medicineId: l.medicineId, qty: Number(l.qty) })) })),
    onSuccess: (r) => {
      setOutcome(r);
      setLines([]);
      toast(t('counter.sold', { name: patient?.name ?? '' }), 'success');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] }),
  });

  return (
    <>
      <p className="muted small">{t('counter.hint')}</p>
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>{t('counter.patient')}</h3>
        {patient ? (
          <div className="btn-row" style={{ alignItems: 'center' }}>
            <b id="counter-patient">{patient.name} · {patient.phone}</b>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPatient(null)}>{t('counter.change')}</button>
          </div>
        ) : <PatientPicker onPick={setPatient} allowNew={false} />}
      </div>
      <div className="panel">
        <label className="field"><span>{t('counter.search')}</span>
          <input className="input" id="counter-search" name="counterSearch" autoComplete="off" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <ErrorText error={medicines.error} />
        {q && (
          <ul className="chips" style={{ listStyle: 'none', padding: 0 }}>
            {found.map((m) => (
              <li key={m.id} className="chip" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span>{m.name} {m.strength} · {formatNpr(m.pricePaisa)}</span>
                {m.prescriptionRequired && <RxBadge />}
                <button type="button" className="btn btn-ghost btn-xs" data-counter-add={m.id} onClick={() => { setLines([...lines, { medicineId: m.id, qty: '1' }]); setSearch(''); }}>{t('visit.rxAdd')}</button>
              </li>
            ))}
            {found.length === 0 && <li className="muted">{t('visit.rxNoMatch')}</li>}
          </ul>
        )}
        <h4>{t('counter.lines')}</h4>
        {lines.length === 0 && <p className="muted">{t('counter.none')}</p>}
        {lines.map((l) => {
          const m = meds.find((x) => x.id === l.medicineId);
          return (
            <div key={l.medicineId} className="inline-form" data-counter-line={l.medicineId} style={{ marginBottom: 8 }}>
              <b className="grow">{m ? `${m.name} ${m.strength}` : l.medicineId}</b>
              {m?.prescriptionRequired && <RxBadge />}
              <input className="input" name="qty" aria-label={t('counter.qty')} inputMode="numeric" style={{ width: 90 }} value={l.qty} onChange={(e) => setLines(lines.map((x) => (x.medicineId === l.medicineId ? { ...x, qty: e.target.value } : x)))} />
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setLines(lines.filter((x) => x.medicineId !== l.medicineId))}>{t('counter.remove')}</button>
            </div>
          );
        })}
        <ErrorText error={sell.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" id="counter-sell" className="btn btn-primary" disabled={sell.isPending || !patient || lines.length === 0} onClick={() => sell.mutate()}>{t('counter.sell')}</button>
        </div>
      </div>
      {outcome && <DispenseResult outcome={outcome} medicines={meds} />}
    </>
  );
}

export default function PharmacyCounter() {
  return <PharmacyPage title={t('counter.title')}><Counter /></PharmacyPage>;
}
