/* Department head: appointments of the department over a date range. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import Pager from '@/components/admin/Pager';
import DeptPage from '@/components/department/DeptPage';
import ErrorText from '@/components/ErrorText';
import { SourceBadge, StatusBadge } from '@/components/ui';
import type { AppointmentStatus, DepartmentDto } from '@/dto';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { useHospitalId } from '@/lib/hospital-data';
import { addDaysNpt, formatDateShort, nptDate, nptTime, nptToday } from '@/lib/time';

const STATUSES: AppointmentStatus[] = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
const SIZE = 20;

function Appointments({ department }: { department: DepartmentDto }) {
  const hospitalId = useHospitalId();
  const today = nptToday(now());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDaysNpt(today, 7));
  const [status, setStatus] = useState<AppointmentStatus | ''>('');
  const [page, setPage] = useState(0);
  const list = useQuery({
    queryKey: ['hospital', hospitalId, 'department-appointments', department.id, from, to, status, page],
    queryFn: () => api.booking.departmentAppointments({ departmentId: department.id }, { from, to, status: status || undefined, page, size: SIZE }),
    enabled: !!from && !!to,
  });
  const rows = list.data?.items ?? [];
  return (
    <>
      <div className="toolbar">
        <label className="field"><span>{t('reports.from')}</span><input className="input" type="date" name="from" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0); }} /></label>
        <label className="field"><span>{t('reports.to')}</span><input className="input" type="date" name="to" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }} /></label>
        <label className="field"><span>{t('consents.status')}</span>
          <select className="input" name="status" value={status} onChange={(e) => { setStatus(e.target.value as AppointmentStatus | ''); setPage(0); }}>
            <option value="">{t('appointments.allStatuses')}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </select>
        </label>
      </div>
      <ErrorText error={list.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('slip.date')}</th><th>{t('slip.patient')}</th><th>{t('slip.doctor')}</th><th>{t('appointments.source')}</th><th>{t('consents.status')}</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} data-appt={a.id}>
                  <td>{formatDateShort(nptDate(a.start))}<br /><small className="muted">{nptTime(a.start)}{a.tokenNo !== undefined ? ` · ${t('slip.token')} ${a.tokenNo}` : ''}</small></td>
                  <td>{a.patientName}<br /><small className="muted">{a.ref}</small></td>
                  <td>{a.doctorName}</td>
                  <td><SourceBadge source={a.source} /></td>
                  <td><StatusBadge status={a.status} /></td>
                </tr>
              ))}
              {list.isSuccess && rows.length === 0 && <tr><td colSpan={5} className="muted">{t('appointments.none')}</td></tr>}
            </tbody>
          </table>
        </div>
        {list.data && <Pager page={page} size={SIZE} total={list.data.total} onPage={setPage} />}
      </div>
    </>
  );
}

export default function DepartmentAppointments() {
  return <DeptPage title={t('department.nav.appointments')}>{(department) => <Appointments key={department.id} department={department} />}</DeptPage>;
}
