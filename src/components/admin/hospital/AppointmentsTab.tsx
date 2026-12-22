/* Every appointment of the hospital, newest first, filtered by period, department, doctor and status. */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import Pager from '@/components/admin/Pager';
import ErrorText from '@/components/ErrorText';
import type { AppointmentStatus } from '@/dto';
import { t } from '@/i18n';
import { useDepartments } from '@/lib/hospital-data';
import AppointmentsTable from './AppointmentsTable';
import { useHospitalDoctors } from './structure';

const STATUSES: AppointmentStatus[] = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
const SIZE = 20;
const NONE = { from: '', to: '', departmentId: '', doctorProfileId: '', status: '' as AppointmentStatus | '' };

export default function AppointmentsTab({ hospitalId }: { hospitalId: string }) {
  const [f, setF] = useState(NONE);
  const [page, setPage] = useState(0);
  const departments = useDepartments(hospitalId);
  const doctors = useHospitalDoctors(hospitalId);
  const set = (patch: Partial<typeof NONE>) => { setF((v) => ({ ...v, ...patch })); setPage(0); };
  const list = useQuery({
    queryKey: ['hospital', hospitalId, 'appointments', f, page],
    queryFn: () => api.booking.hospitalAppointments({ hospitalId }, {
      from: f.from || undefined, to: f.to || undefined, departmentId: f.departmentId || undefined,
      doctorProfileId: f.doctorProfileId || undefined, status: f.status || undefined, page, size: SIZE,
    }),
    placeholderData: keepPreviousData,
  });
  const choices = (doctors.data ?? []).filter((d) => !f.departmentId || d.assignments.some((a) => a.departmentId === f.departmentId));
  return (
    <>
      <div className="toolbar">
        <label className="field"><span>{t('reports.from')}</span><input className="input" type="date" name="from" value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="field"><span>{t('reports.to')}</span><input className="input" type="date" name="to" value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label className="field"><span>{t('pdoctors.department')}</span>
          <select className="input" name="department" value={f.departmentId} onChange={(e) => set({ departmentId: e.target.value, doctorProfileId: '' })}>
            <option value="">{t('phospital.allDepartments')}</option>
            {(departments.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label className="field"><span>{t('slip.doctor')}</span>
          <select className="input" name="doctor" value={f.doctorProfileId} onChange={(e) => set({ doctorProfileId: e.target.value })}>
            <option value="">{t('phospital.allDoctors')}</option>
            {choices.map((d) => <option key={d.profile.id} value={d.profile.id}>{d.profile.name}</option>)}
          </select>
        </label>
        <label className="field"><span>{t('consents.status')}</span>
          <select className="input" name="status" value={f.status} onChange={(e) => set({ status: e.target.value as AppointmentStatus | '' })}>
            <option value="">{t('appointments.allStatuses')}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </select>
        </label>
      </div>
      <ErrorText error={list.error ?? departments.error ?? doctors.error} />
      <div className="panel">
        <AppointmentsTable rows={list.data?.items ?? []} loaded={list.isSuccess} patientLinks />
        <Pager page={page} size={SIZE} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
    </>
  );
}
