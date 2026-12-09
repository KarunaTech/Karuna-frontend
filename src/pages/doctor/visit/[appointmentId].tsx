/* Visit workspace: vitals, versioned note, diagnosis, prescription and lab orders of one consultation.
   A closed visit is read-only except lab results and the prescription (editable until the pharmacy dispenses it). */
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/api';
import DiagnosisPanel from '@/components/clinical/DiagnosisPanel';
import DoctorPage from '@/components/clinical/DoctorPage';
import LabOrders from '@/components/clinical/LabOrders';
import NoteEditor from '@/components/clinical/NoteEditor';
import PrescriptionBuilder from '@/components/clinical/PrescriptionBuilder';
import { useVisitAction } from '@/components/clinical/useVisitAction';
import VitalsForm from '@/components/clinical/VitalsForm';
import ErrorText from '@/components/ErrorText';
import { Modal, useModal } from '@/components/Modal';
import { StatusBadge } from '@/components/ui';
import type { AppointmentDto, QueueStateDto, VisitDetailDto } from '@/dto';
import { t, type MessageKey } from '@/i18n';
import { errorMessage } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';

const PARTS = ['vitals', 'note', 'dx', 'rx'] as const;
type Part = (typeof PARTS)[number];

/** Result of calling the next patient after (or apart from) closing. */
interface NextOutcome {
  queue?: QueueStateDto;
  failed?: unknown;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="panel"><h3 style={{ marginTop: 0 }}>{title}</h3>{children}</div>;
}

function Workspace({ appointment, detail }: { appointment: AppointmentDto; detail: VisitDetailDto }) {
  const router = useRouter();
  const modal = useModal();
  const { visit, patient } = detail;
  const hospitalId = visit.hospitalId;
  const closed = !!visit.closedAt;
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [next, setNext] = useState<NextOutcome>({});
  const mark = useMemo(
    () => Object.fromEntries(PARTS.map((p) => [p, (d: boolean) => setDirty((m) => (m[p] === d ? m : { ...m, [p]: d }))])) as Record<Part, (d: boolean) => void>,
    [],
  );
  const unsaved = PARTS.filter((p) => dirty[p]);
  // After closing, only the prescription can still be edited, so only it can hold unsaved input.
  const anyUnsaved = closed ? !!dirty.rx : unsaved.length > 0;

  // Leaving the page (reload, close tab, another route) must not silently drop unsaved input.
  useEffect(() => {
    if (!anyUnsaved) return;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const routeChange = () => {
      if (window.confirm(t('visit.unsavedLeave'))) return;
      router.events.emit('routeChangeError');
      throw new Error('Route change aborted: unsaved changes');
    };
    window.addEventListener('beforeunload', beforeUnload);
    router.events.on('routeChangeStart', routeChange);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      router.events.off('routeChangeStart', routeChange);
    };
  }, [anyUnsaved, router]);

  const close = useVisitAction(hospitalId, () => api.clinical.closeVisit({ visitId: visit.id }), () => t('visit.closedToast'));
  const closeNext = useVisitAction(
    hospitalId,
    async (): Promise<NextOutcome> => {
      await api.clinical.closeVisit({ visitId: visit.id });
      // The visit is closed from here on; a failure to call the next patient is reported, not thrown.
      try {
        return { queue: await api.booking.callNext({ assignmentId: appointment.assignmentId }) };
      } catch (failed) {
        return { failed };
      }
    },
    (r) => (r.queue?.nowServing ? t('visit.closedNext', { name: r.queue.nowServing.patientName ?? '' }) : r.queue ? t('visit.closedNobody') : t('visit.closedToast')),
    (r) => setNext(r),
  );
  const callNext = useVisitAction(
    hospitalId,
    () => api.booking.callNext({ assignmentId: appointment.assignmentId }),
    (q) => (q.nowServing ? t('queue.called', { name: q.nowServing.patientName ?? '' }) : t('queue.nobody')),
    (queue) => setNext({ queue }),
  );
  const busy = close.isPending || closeNext.isPending;

  // Unsaved input is never dropped silently: ask first.
  const confirmThen = (run: () => void) => {
    if (unsaved.length === 0) return run();
    modal.open(() => (
      <Modal
        title={t('visit.unsavedTitle')}
        actions={[
          { label: t('visit.keepEditing'), cls: 'btn-primary' },
          { label: t('visit.discardClose'), cls: 'btn-danger', onClick: () => { run(); } },
        ]}
      >
        <p id="unsaved-warning">{t('visit.unsavedMessage', { parts: unsaved.map((p) => t(`visit.part.${p}` as MessageKey)).join(', ') })}</p>
      </Modal>
    ));
  };
  const nextVisit = next.queue?.nowServing;
  const nextError = next.failed ?? callNext.error;

  return (
    <>
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3 style={{ margin: 0 }}>{t('visit.title', { name: patient.name })}</h3>
            <span className="muted">
              {patient.phone} · {appointment.hospitalName} · {appointment.departmentName} · {formatDateBoth(nptDate(appointment.start))} {nptTime(appointment.start)}
              {appointment.tokenNo !== undefined ? ` · ${t('slip.token')} ${appointment.tokenNo}` : ''}
            </span>
          </div>
          <div className="btn-row">
            <StatusBadge status={closed ? 'COMPLETED' : 'IN_CONSULTATION'} />
            <Link id="patient-history-link" className="btn btn-outline btn-sm" href={`/doctor/patients/${patient.id}`}>{t('visit.history')}</Link>
          </div>
        </div>
        {closed ? (
          <div id="visit-closed" className="alloc-preview" style={{ flexWrap: 'wrap' }}>
            <span>{t('visit.closed')}</span>
            <div className="btn-row">
              <Link className="btn btn-outline btn-sm" href="/doctor">{t('doctor.nav.schedule')}</Link>
              <button type="button" id="call-next" className="btn btn-primary btn-sm" disabled={callNext.isPending} onClick={() => callNext.mutate(undefined)}>{t('visit.callNext')}</button>
              {nextVisit && <Link id="open-next" className="btn btn-primary btn-sm" href={`/doctor/visit/${nextVisit.id}`}>{t('visit.openNext', { name: nextVisit.patientName ?? '' })}</Link>}
            </div>
            {nextError ? <p className="form-error" role="alert" id="next-failed" style={{ flexBasis: '100%' }}>{t('visit.nextFailed', { error: errorMessage(nextError) })}</p> : null}
          </div>
        ) : (
          <>
            <ErrorText error={close.error ?? closeNext.error} />
            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" id="close-visit" className="btn btn-outline" disabled={busy} onClick={() => confirmThen(() => close.mutate(undefined))}>{t('visit.close')}</button>
              <button type="button" id="close-call-next" className="btn btn-primary" disabled={busy} onClick={() => confirmThen(() => closeNext.mutate(undefined))}>{t('visit.closeNext')}</button>
            </div>
          </>
        )}
      </div>
      <div className="detail-grid" style={{ marginTop: 18, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 18 }}>
          <Section title={t('visit.vitals')}><VitalsForm hospitalId={hospitalId} visitId={visit.id} vitals={detail.vitals} closed={closed} onDirty={mark.vitals} /></Section>
          <Section title={t('visit.note')}><NoteEditor hospitalId={hospitalId} visitId={visit.id} closed={closed} onDirty={mark.note} /></Section>
          <Section title={t('visit.diagnosis')}><DiagnosisPanel hospitalId={hospitalId} visitId={visit.id} diagnoses={detail.diagnoses} closed={closed} onDirty={mark.dx} /></Section>
        </div>
        <div style={{ display: 'grid', gap: 18 }}>
          <Section title={t('visit.rx')}><PrescriptionBuilder hospitalId={hospitalId} visitId={visit.id} prescription={detail.prescription} closed={closed} dispensed={detail.medicineOrderStatus === 'DISPENSED'} onDirty={mark.rx} /></Section>
          <Section title={t('visit.labs')}><LabOrders hospitalId={hospitalId} visitId={visit.id} orders={detail.labOrders} closed={closed} /></Section>
        </div>
      </div>
    </>
  );
}

function Loader({ appointmentId }: { appointmentId: string }) {
  const { session, hospitalId, switchHospital } = useSession();
  const appt = useQuery({ queryKey: ['visit-appointment', appointmentId], queryFn: () => api.booking.getAppointment({ appointmentId }), enabled: !!appointmentId });
  const a = appt.data;
  // The sidebar and every hospital-scoped list follow the hospital the appointment belongs to.
  useEffect(() => {
    if (a && a.hospitalId !== hospitalId && session?.memberships.some((m) => m.hospitalId === a.hospitalId)) switchHospital(a.hospitalId);
  }, [a, hospitalId, session, switchHospital]);
  const start = useQuery({
    queryKey: ['visit-start', appointmentId],
    queryFn: () => api.clinical.startVisit({ appointmentId }),
    enabled: !!a,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const visitId = start.data?.id;
  const detail = useQuery({
    queryKey: ['hospital', start.data?.hospitalId ?? '', 'visit', visitId ?? ''],
    queryFn: () => api.clinical.getVisit({ visitId: visitId ?? '' }),
    enabled: !!visitId,
  });
  return (
    <>
      <ErrorText error={appt.error ?? start.error ?? detail.error} />
      {a && detail.data && <Workspace key={detail.data.visit.id} appointment={a} detail={detail.data} />}
      {!detail.data && !appt.error && !start.error && !detail.error && <p className="muted" role="status">{t('common.loading')}</p>}
    </>
  );
}

export default function VisitPage() {
  const router = useRouter();
  const id = router.query.appointmentId;
  return <DoctorPage title={t('portal.doctor')}><Loader appointmentId={typeof id === 'string' ? id : ''} /></DoctorPage>;
}
