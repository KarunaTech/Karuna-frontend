/* Patient history for the doctor. The patient's own doctor (they have an appointment together) sees every hospital's visits; otherwise this hospital's visits, plus other hospitals' only when the patient has consented. */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/router';
import { api, ApiError } from '@/api';
import DoctorPage from '@/components/clinical/DoctorPage';
import ErrorText from '@/components/ErrorText';
import type { VisitSummaryDto } from '@/dto';
import { t, type MessageKey } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { formatAddress } from '@/lib/address';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';

function VisitCard({ v }: { v: VisitSummaryDto }) {
  return (
    <div className="panel" data-history-visit={v.visit.id}>
      <div className="panel-head">
        <div>
          <h3 style={{ margin: 0 }}>{formatDateBoth(nptDate(v.visit.startedAt))} · {nptTime(v.visit.startedAt)}</h3>
          <span className="muted">{v.hospitalName} · {t('history.doctor')}: {v.doctorName}</span>
        </div>
      </div>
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

function History({ patientId }: { patientId: string }) {
  const hospitalId = useHospitalId();
  const history = useQuery({
    queryKey: ['hospital', hospitalId, 'patient-history', patientId],
    queryFn: () => api.clinical.patientHistory({ hospitalId, patientId }),
    enabled: !!hospitalId && !!patientId,
  });
  const visits = history.data?.visits ?? [];
  const here = visits.filter((v) => v.visit.hospitalId === hospitalId);
  const others = visits.filter((v) => v.visit.hospitalId !== hospitalId);
  const treating = history.data?.access === 'TREATING_DOCTOR';
  return (
    <>
      {/* A patient this hospital has never dealt with, and who has not shared records with it, is NOT_FOUND: the same notice as no consent. */}
      {history.error instanceof ApiError && history.error.code === 'NOT_FOUND' ? (
        <div id="no-consent" className="alloc-preview warn" role="note" style={{ marginTop: 14 }}>
          <span className="badge b-amber">{t('history.noConsentTitle')}</span>
          <span>{t('history.noConsent')}</span>
        </div>
      ) : <ErrorText error={history.error} />}
      {history.data && (
        <>
          <div className="panel">
            <h3 style={{ margin: 0 }}>{history.data.patient.name}</h3>
            <span className="muted">
              {history.data.patient.phone}
              {history.data.patient.dob ? ` · ${formatDateBoth(history.data.patient.dob)}` : ''}
              {history.data.patient.gender ? ` · ${t(`gender.${history.data.patient.gender}` as MessageKey)}` : ''}
              {history.data.patient.address ? ` · ${formatAddress(history.data.patient.address)}` : ''}
            </span>
          </div>
          {treating && (
            <div id="treating-access" className="alloc-preview" role="note" style={{ marginTop: 14 }}>
              <span className="badge b-green">{t('history.treatingTitle')}</span>
              <span>{t('history.treating')}</span>
            </div>
          )}
          <div id="history-visits">
            <h4>{t('history.here')}</h4>
            {here.map((v) => <VisitCard key={v.visit.id} v={v} />)}
            {here.length === 0 && <div className="empty">{t('history.none')}</div>}
            {others.length > 0 && (
              <>
                <h4>{t(treating ? 'history.othersTreating' : 'history.others')}</h4>
                {others.map((v) => <VisitCard key={v.visit.id} v={v} />)}
              </>
            )}
            {treating && others.length === 0 && <div className="empty" id="no-visits-elsewhere">{t('history.noVisitsElsewhere')}</div>}
          </div>
          {!treating && history.data.sharedFromHospitalIds.length > 0 && others.length === 0 && (
            <div id="consent-granted" className="alloc-preview" role="note" style={{ marginTop: 14 }}>
              <span>{t('history.consentNoVisits')}</span>
            </div>
          )}
          {!treating && history.data.sharedFromHospitalIds.length === 0 && (
            <div id="no-consent" className="alloc-preview warn" role="note" style={{ marginTop: 14 }}>
              <span className="badge b-amber">{t('history.noConsentTitle')}</span>
              <span>{t('history.noConsent')}</span>
            </div>
          )}
        </>
      )}
    </>
  );
}

export default function PatientHistory() {
  const router = useRouter();
  const id = router.query.patientId;
  return <DoctorPage title={t('history.title')}><History patientId={typeof id === 'string' ? id : ''} /></DoctorPage>;
}
