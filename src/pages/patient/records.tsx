/* My records: past visits across hospitals, as the patient may read them. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import ErrorText from '@/components/ErrorText';
import PatientShell from '@/components/patient/PatientShell';
import type { VisitSummaryDto } from '@/dto';
import { t } from '@/i18n';
import { formatDateBoth, nptDate } from '@/lib/time';

export default function RecordsPage() {
  const q = useQuery({ queryKey: ['me', 'records'], queryFn: () => api.clinical.myRecords() });
  return (
    <PatientShell title={t('patient.records')}>
      <ErrorText error={q.error} />
      {q.isLoading && <div className="empty">{t('common.loading')}</div>}
      {q.data && q.data.visits.length === 0 && <div className="empty">{t('records.none')}</div>}
      {q.data?.visits.map((v) => <Visit key={v.visit.id} v={v} />)}
    </PatientShell>
  );
}

function Visit({ v }: { v: VisitSummaryDto }) {
  const vit = v.vitals;
  const vitals = vit && [
    vit.bpSys !== undefined && vit.bpDia !== undefined ? `${t('records.bp')} ${vit.bpSys}/${vit.bpDia}` : null,
    vit.pulse !== undefined ? `${t('records.pulse')} ${vit.pulse}` : null,
    vit.tempC !== undefined ? `${t('records.temp')} ${vit.tempC}` : null,
    vit.weightKg !== undefined ? `${t('records.weight')} ${vit.weightKg}` : null,
    vit.spo2 !== undefined ? `${t('records.spo2')} ${vit.spo2}%` : null,
  ].filter(Boolean).join(' · ');
  return (
    <div className="panel record">
      <div className="panel-head">
        <div><h3>{formatDateBoth(nptDate(v.visit.startedAt))}</h3>
          <p className="muted small">{v.doctorName} · {v.hospitalName}</p></div>
        {v.visit.closedAt ? null : <span className="badge b-amber">{t('records.open')}</span>}
      </div>
      <div className="detail-grid">
        <div>
          <h4>{t('records.diagnoses')}</h4>
          {v.diagnoses.length ? <div className="chips">{v.diagnoses.map((d) => <span key={d.id} className="chip">{d.code ? `${d.code} · ` : ''}{d.text}</span>)}</div> : <p className="muted small">—</p>}
          {vitals && <><h4>{t('records.vitals')}</h4><p className="small">{vitals}</p></>}
          {v.note && <><h4>{t('records.note')}</h4><p className="small">{v.note.text}</p></>}
        </div>
        <div>
          {v.prescription && v.prescription.lines.length > 0 && (
            <>
              <h4>{t('records.prescription')}</h4>
              <ul className="history">
                {v.prescription.lines.map((l) => (
                  <li key={l.medicineId}>{l.medicineName}{l.strength ? ` ${l.strength}` : ''} · {l.dose} · {l.frequency}<span>{t('records.days', { n: l.days })} · {t('records.qty', { n: l.qty })}</span></li>
                ))}
              </ul>
            </>
          )}
          {v.labOrders.length > 0 && (
            <>
              <h4>{t('records.labs')}</h4>
              <ul className="history">
                {v.labOrders.map((l) => <li key={l.id}>{l.tests.join(', ')}<span>{l.resultText ?? t(`lab.${l.status}`)}</span></li>)}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
