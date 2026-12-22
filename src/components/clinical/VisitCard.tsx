/* One past visit: vitals, diagnoses, note, prescription and lab tests. Shared by the doctor's and the platform admin's patient pages. */
import type { VisitSummaryDto, VitalsDto } from '@/dto';
import { t } from '@/i18n';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';

function vitalsText(v: VitalsDto): string {
  return [
    v.bpSys && v.bpDia ? `${v.bpSys}/${v.bpDia} mmHg` : '',
    v.pulse ? `${v.pulse}/min` : '',
    v.tempC ? `${v.tempC} °C` : '',
    v.weightKg ? `${v.weightKg} kg` : '',
    v.spo2 ? `SpO2 ${v.spo2}%` : '',
  ].filter(Boolean).join(' · ');
}

export default function VisitCard({ v }: { v: VisitSummaryDto }) {
  return (
    <div className="panel" data-history-visit={v.visit.id}>
      <div className="panel-head">
        <div>
          <h3 style={{ margin: 0 }}>{formatDateBoth(nptDate(v.visit.startedAt))} · {nptTime(v.visit.startedAt)}</h3>
          <span className="muted">{v.hospitalName} · {t('history.doctor')}: {v.doctorName}</span>
        </div>
      </div>
      {v.vitals && vitalsText(v.vitals) && <p><b>{t('visit.vitals')}:</b> {vitalsText(v.vitals)}</p>}
      {v.diagnoses.length > 0 && <p><b>{t('history.diagnoses')}:</b> {v.diagnoses.map((d) => (d.code ? `${d.text} (${d.code})` : d.text)).join('; ')}</p>}
      {v.note && <p style={{ whiteSpace: 'pre-wrap' }}><b>{t('history.note')}:</b> {v.note.text}</p>}
      {v.prescription && (
        <p><b>{t('history.prescription')}:</b> {v.prescription.lines.map((l) => `${l.medicineName} ${l.strength} · ${l.dose} · ${l.frequency} · ${l.days}`).join('; ')}</p>
      )}
      {v.labOrders.length > 0 && (
        <p><b>{t('history.labs')}:</b> {v.labOrders.map((l) => `${l.tests.join(', ')}${l.resultText ? ` — ${l.resultText}` : ''}`).join('; ')}</p>
      )}
    </div>
  );
}
