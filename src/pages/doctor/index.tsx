/* Doctor home: the day's appointments at every hospital the doctor works at, grouped by hospital. */
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { api } from '@/api';
import DoctorPage, { useDoctorProfileId } from '@/components/clinical/DoctorPage';
import ErrorText from '@/components/ErrorText';
import { StatusBadge } from '@/components/ui';
import type { AppointmentDto } from '@/dto';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { useSession } from '@/lib/session';
import { addDaysNpt, formatDateBoth, nptToday, nptTime } from '@/lib/time';

const LIVE_MS = 15_000;
const OPENABLE: AppointmentDto['status'][] = ['CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED'];

function Schedule({ profileId }: { profileId: string }) {
  const router = useRouter();
  const { hospitalId, switchHospital } = useSession();
  const [date, setDate] = useState(() => nptToday(now()));
  const day = useQuery({
    queryKey: ['doctor-day', profileId, date],
    queryFn: () => api.booking.doctorAppointments({ doctorProfileId: profileId }, { from: date, to: date, size: 100 }),
    enabled: !!date,
    refetchInterval: LIVE_MS,
  });
  const rows = (day.data?.items ?? []).filter((a) => a.status !== 'CANCELLED');
  const groups = [...new Set(rows.map((a) => a.hospitalId))].map((id) => ({ id, name: rows.find((a) => a.hospitalId === id)?.hospitalName ?? id, rows: rows.filter((a) => a.hospitalId === id) }));

  // The visit belongs to the appointment's hospital, so the session follows it there first.
  const open = (a: AppointmentDto) => {
    if (a.hospitalId !== hospitalId) switchHospital(a.hospitalId);
    router.push(`/doctor/visit/${a.id}`);
  };

  return (
    <>
      <p className="muted small">{t('schedule.across')}</p>
      <div className="toolbar">
        <div className="date-nav">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDate(addDaysNpt(date, -1))}>‹</button>
          <input className="input" type="date" id="doc-day" name="date" aria-label={t('schedule.day')} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDate(addDaysNpt(date, 1))}>›</button>
        </div>
        <b>{formatDateBoth(date)}</b>
      </div>
      <ErrorText error={day.error} />
      {groups.map((g) => (
        <div className="panel" key={g.id} data-hospital-group={g.id}>
          <div className="panel-head"><h3 style={{ margin: 0 }}>{g.name}</h3></div>
          <div className="table-wrap">
            <table className="table">
              <tbody>
                {g.rows.map((a) => (
                  <tr key={a.id} data-appt={a.id}>
                    <td>{nptTime(a.start)}{a.tokenNo !== undefined ? ` · ${t('schedule.token', { n: a.tokenNo })}` : ''}</td>
                    <td><b>{a.patientName}</b><br /><small className="muted">{a.departmentName}</small></td>
                    <td><StatusBadge status={a.status} /></td>
                    <td className="right">
                      {OPENABLE.includes(a.status) && <button type="button" className="btn btn-primary btn-sm" data-open-visit onClick={() => open(a)}>{t('schedule.openVisit')}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {day.isSuccess && groups.length === 0 && <div className="empty">{t('schedule.noneToday')}</div>}
    </>
  );
}

export default function DoctorHome() {
  const profileId = useDoctorProfileId();
  return (
    <DoctorPage title={t('portal.doctor')}>
      {profileId ? <Schedule profileId={profileId} /> : <div className="empty">{t('schedule.noDoctorProfile')}</div>}
    </DoctorPage>
  );
}
