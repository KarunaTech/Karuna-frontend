/* My appointments: upcoming and past, with slip, reschedule and cancel (refund shown before confirming). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import ErrorText from '@/components/ErrorText';
import PatientShell from '@/components/patient/PatientShell';
import { useShowSlip } from '@/components/Slip';
import SlotPicker from '@/components/SlotPicker';
import { useToast } from '@/components/Toast';
import { StatusBadge } from '@/components/ui';
import type { AppointmentDto, SlotHoldDto } from '@/dto';
import { t } from '@/i18n';
import { useAvailability } from '@/lib/availability';
import { formatNpr } from '@/lib/money';
import { relDay } from '@/lib/patient';
import { useSession } from '@/lib/session';
import { nptDate, nptTime, nptToday } from '@/lib/time';
import { now } from '@/lib/clock';

type Panel = { id: string; kind: 'cancel' | 'reschedule' } | null;

export default function PatientHome() {
  return (
    <PatientShell title={t('nav.myAppointments')}>
      <Appointments />
    </PatientShell>
  );
}

function useMine(when: 'UPCOMING' | 'PAST') {
  return useQuery({
    queryKey: ['me', 'appointments', when],
    queryFn: () => api.booking.myAppointments({ when, size: 50 }),
  });
}

function Appointments() {
  const upcoming = useMine('UPCOMING');
  const past = useMine('PAST');
  const [panel, setPanel] = useState<Panel>(null);
  const showSlip = useShowSlip();
  const today = nptToday(now());

  const card = (a: AppointmentDto, actions: boolean) => (
    <div key={a.id}>
      <div className="appt-card">
        <div className="appt-when"><b>{relDay(nptDate(a.start), today)}</b><span>{nptTime(a.start)}</span>{a.tokenNo !== undefined && <small>{t('slip.token')} #{a.tokenNo}</small>}</div>
        <div className="appt-info"><b>{a.doctorName}</b> · {a.departmentName}<br />
          <span className="muted small">{a.hospitalName} · {t('slip.reference')} <b>{a.ref}</b></span></div>
        <div className="appt-actions">
          <StatusBadge status={a.status} />
          <button className="btn btn-ghost btn-sm" onClick={() => showSlip(a)}>{t('slip.title')}</button>
          {actions && a.status === 'BOOKED' && (
            <>
              <button className="btn btn-ghost btn-sm" data-reschedule onClick={() => setPanel({ id: a.id, kind: 'reschedule' })}>{t('appt.reschedule')}</button>
              <button className="btn btn-danger-ghost btn-sm" data-cancel onClick={() => setPanel({ id: a.id, kind: 'cancel' })}>{t('common.cancel')}</button>
            </>
          )}
        </div>
      </div>
      {panel?.id === a.id && panel.kind === 'cancel' && <CancelPanel appt={a} onClose={() => setPanel(null)} />}
      {panel?.id === a.id && panel.kind === 'reschedule' && <ReschedulePanel appt={a} onClose={() => setPanel(null)} />}
    </div>
  );

  const up = upcoming.data?.items ?? [];
  const old = past.data?.items ?? [];
  return (
    <>
      <ErrorText error={upcoming.error ?? past.error} />
      <h3 className="list-title">{t('appt.upcoming', { n: up.length })}</h3>
      {up.length ? up.map((a) => card(a, true)) : <div className="empty small">{upcoming.isLoading ? t('common.loading') : t('appt.noUpcoming')}</div>}
      {old.length > 0 && (
        <>
          <h3 className="list-title">{t('appt.past', { n: old.length })}</h3>
          {old.map((a) => card(a, false))}
        </>
      )}
    </>
  );
}

function refresh(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ['me'] });
  queryClient.invalidateQueries({ queryKey: ['public', 'availability'] });
}

/** Shows what the hospital's policy refunds before the patient confirms. */
function CancelPanel({ appt, onClose }: { appt: AppointmentDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const preview = useQuery({ queryKey: ['me', 'cancel-preview', appt.id], queryFn: () => api.booking.cancelPreview({ appointmentId: appt.id }), staleTime: 0, gcTime: 0 });
  const cancel = useMutation({
    mutationFn: () => api.booking.cancel({ appointmentId: appt.id }, {}),
    onSuccess: (r) => {
      toast(r.refund ? t('appt.cancelledRefund', { amount: formatNpr(r.refund.amountPaisa) }) : t('appt.cancelled'), 'success');
      refresh(queryClient);
      onClose();
    },
  });
  const p = preview.data;
  return (
    <div className="panel" id="cancel-preview">
      <h4>{t('appt.cancelTitle')}</h4>
      <ErrorText error={preview.error ?? cancel.error} />
      {p ? (
        <>
          <p><b>{t('appt.refundNow', { amount: formatNpr(p.refundPaisa) })}</b></p>
          <p className="muted small">{t('appt.policy', { percent: p.refundPercent, hours: p.cancelBeforeHours })}</p>
          <p className="muted small">{t('appt.releaseNote')}</p>
        </>
      ) : !preview.error && <p className="muted">{t('common.loading')}</p>}
      <div className="btn-row">
        <button className="btn btn-danger btn-sm" disabled={!p || cancel.isPending} onClick={() => cancel.mutate()}>{t('appt.confirmCancel')}</button>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>{t('appt.keep')}</button>
      </div>
    </div>
  );
}

/** Move to another time with the same doctor and place. */
function ReschedulePanel({ appt, onClose }: { appt: AppointmentDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { session } = useSession();
  const av = useAvailability(appt.assignmentId);
  const [pick, setPick] = useState<{ date: string | null; start: string | null }>({ date: null, start: null });
  const move = useMutation({
    mutationFn: async () => {
      const hold: SlotHoldDto = await api.booking.createHold({ assignmentId: appt.assignmentId, start: pick.start as string, patientId: session?.user.id ?? appt.patientId });
      try {
        return await api.booking.reschedule({ appointmentId: appt.id }, { holdId: hold.id });
      } catch (e) {
        // The hold was only made for this move; give the slot back.
        await api.booking.releaseHold({ holdId: hold.id }).catch(() => undefined);
        throw e;
      }
    },
    onSuccess: () => {
      toast(t('appt.moved'), 'success');
      refresh(queryClient);
      onClose();
    },
    onError: () => refresh(queryClient),
  });
  return (
    <div className="panel" id="reschedule-panel">
      <h4>{t('appt.rescheduleTitle')}</h4>
      <SlotPicker days={av.days} today={av.today} date={pick.date} start={pick.start} onChange={setPick} />
      <ErrorText error={move.error} />
      <div className="btn-row">
        <button className="btn btn-primary btn-sm" disabled={!pick.start || move.isPending} onClick={() => move.mutate()}>{t('appt.moveHere')}</button>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>{t('appt.keep')}</button>
      </div>
    </div>
  );
}
