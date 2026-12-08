/* Reception: the appointments of the chosen desk for one day, with check-in and no-show. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import Pager from '@/components/admin/Pager';
import ConfirmAction from '@/components/admin/ConfirmAction';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import ReceptionPage from '@/components/reception/ReceptionPage';
import { useShowSlip } from '@/components/Slip';
import { useToast } from '@/components/Toast';
import { SourceBadge, StatusBadge } from '@/components/ui';
import type { AppointmentDto, AppointmentStatus, ReceptionDeskDto } from '@/dto';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { useHospitalId } from '@/lib/hospital-data';
import { nptTime, nptToday } from '@/lib/time';

const STATUSES: AppointmentStatus[] = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
const SIZE = 20;
const LIVE_MS = 15_000;

function Today({ desk }: { desk: ReceptionDeskDto }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const showSlip = useShowSlip();
  const [date, setDate] = useState(() => nptToday(now()));
  const [status, setStatus] = useState<AppointmentStatus | ''>('');
  const [page, setPage] = useState(0);
  // The server returns only the departments the desk serves; nothing is filtered here.
  const list = useQuery({
    queryKey: ['hospital', hospitalId, 'desk-appointments', desk.id, date, status, page],
    queryFn: () => api.booking.deskAppointments({ hospitalId }, { date, deskId: desk.id, status: status || undefined, page, size: SIZE }),
    enabled: !!date,
    refetchInterval: LIVE_MS,
  });
  // Counts come from the whole day of this desk, not from the filtered page below.
  const day = useQuery({
    queryKey: ['hospital', hospitalId, 'desk-appointments', desk.id, date, 'all-for-counts'],
    queryFn: () => api.booking.deskAppointments({ hospitalId }, { date, deskId: desk.id, size: 100 }),
    enabled: !!date,
    refetchInterval: LIVE_MS,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
  const checkIn = useMutation({
    mutationFn: (a: AppointmentDto) => api.booking.checkIn({ appointmentId: a.id }),
    onSuccess: (a) => {
      toast(t('reception.checkedIn', { name: a.patientName ?? '' }), 'success');
      refresh();
    },
  });
  const noShow = useMutation({
    mutationFn: (a: AppointmentDto) => api.booking.setStatus({ appointmentId: a.id }, { status: 'NO_SHOW' }),
    onSuccess: (a) => {
      toast(t('reception.markedNoShow', { name: a.patientName ?? '' }), 'success');
      refresh();
    },
  });
  const rows = list.data?.items ?? [];
  const count = (s: AppointmentStatus) => (day.data?.items ?? []).filter((a) => a.status === s).length;

  return (
    <>
      <div className="stats" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {(['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED'] as AppointmentStatus[]).map((s) => (
          <div className="stat" key={s}><b>{count(s)}</b><span>{t(`status.${s}`)}</span></div>
        ))}
      </div>
      <div className="toolbar">
        <label className="field"><span>{t('slip.date')}</span><input className="input" type="date" id="day" name="date" value={date} onChange={(e) => { setDate(e.target.value); setPage(0); }} /></label>
        <label className="field"><span>{t('consents.status')}</span>
          <select className="input" name="status" value={status} onChange={(e) => { setStatus(e.target.value as AppointmentStatus | ''); setPage(0); }}>
            <option value="">{t('appointments.allStatuses')}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </select>
        </label>
        <span className="muted small">{t('reception.live')}</span>
      </div>
      <ErrorText error={list.error ?? checkIn.error ?? noShow.error} />
      <div className="panel" id="appt-list">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('slip.time')}</th><th>{t('slip.patient')}</th><th>{t('slip.doctor')}</th><th>{t('appointments.source')}</th><th>{t('consents.status')}</th><th /></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} data-appt={a.id}>
                  <td>{nptTime(a.start)}{a.tokenNo !== undefined && <><br /><small className="muted">{t('slip.token')} {a.tokenNo}</small></>}</td>
                  <td><b>{a.patientName}</b><br /><small className="muted">{a.ref}</small></td>
                  <td>{a.doctorName}<br /><small className="muted">{a.departmentName}</small></td>
                  <td><SourceBadge source={a.source} /></td>
                  <td><StatusBadge status={a.status} /></td>
                  <td className="right">
                    <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                      {a.status === 'BOOKED' && <button className="btn btn-primary btn-sm" data-checkin disabled={checkIn.isPending} onClick={() => checkIn.mutate(a)}>{t('reception.checkIn')}</button>}
                      {(a.status === 'BOOKED' || a.status === 'CHECKED_IN') && (
                        <button className="btn btn-danger-ghost btn-sm" data-noshow onClick={() => modal.open((close) => (
                          <ConfirmAction
                            title={t('reception.noShowTitle')}
                            message={t('reception.noShowMessage', { name: a.patientName ?? '' })}
                            confirmLabel={t('reception.noShow')}
                            confirmId="noshow-confirm"
                            onConfirm={() => noShow.mutateAsync(a)}
                            onClose={close}
                          />
                        ))}>{t('reception.noShow')}</button>
                      )}
                      <button className="btn btn-ghost btn-sm" data-slip onClick={() => showSlip(a)}>{t('reception.slip')}</button>
                    </div>
                  </td>
                </tr>
              ))}
              {list.isSuccess && rows.length === 0 && <tr><td colSpan={6} className="muted">{t('reception.noneToday')}</td></tr>}
            </tbody>
          </table>
        </div>
        {list.data && <Pager page={page} size={SIZE} total={list.data.total} onPage={setPage} />}
      </div>
    </>
  );
}

export default function ReceptionToday() {
  return <ReceptionPage title={t('reception.nav.today')}>{(desk) => <Today key={desk.id} desk={desk} />}</ReceptionPage>;
}
