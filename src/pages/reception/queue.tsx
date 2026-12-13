/* Reception: live queue per doctor of the chosen desk. Call next sends the first waiting patient in; nobody is completed here. */
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import ErrorText from '@/components/ErrorText';
import ReceptionPage from '@/components/reception/ReceptionPage';
import { useToast } from '@/components/Toast';
import { StatusBadge } from '@/components/ui';
import type { AppointmentDto, DepartmentDoctorDto, DepartmentDto, ReceptionDeskDto } from '@/dto';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { useHospitalId } from '@/lib/hospital-data';
import { nptTime, nptToday } from '@/lib/time';

const LIVE_MS = 15_000;

function Line({ a }: { a: AppointmentDto }) {
  return (
    <li data-queue-appt={a.id} style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
      <span><b>{a.patientName}</b><br /><small className="muted">{a.tokenNo !== undefined ? `${t('slip.token')} ${a.tokenNo} · ` : ''}{nptTime(a.start)}</small></span>
      <StatusBadge status={a.status} />
    </li>
  );
}

function DoctorQueue({ entry, withDoctor }: { entry: DepartmentDoctorDto; withDoctor: AppointmentDto[] }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const id = entry.assignment.id;
  const queue = useQuery({ queryKey: ['hospital', hospitalId, 'queue', id], queryFn: () => api.booking.queue({ assignmentId: id }), refetchInterval: LIVE_MS });
  const next = useMutation({
    mutationFn: () => api.booking.callNext({ assignmentId: id }),
    onSuccess: (q) => {
      toast(q.nowServing ? t('queue.called', { name: q.nowServing.patientName ?? '' }) : t('queue.nobody'), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
    },
  });
  const waiting = queue.data?.waiting ?? [];
  return (
    <div className="panel" data-queue={id}>
      <div className="panel-head">
        <div><h3 style={{ margin: 0 }}>{entry.profile.name}</h3><span className="muted">{entry.profile.specialty}</span></div>
        <button className="btn btn-primary" data-call-next disabled={waiting.length === 0 || next.isPending} onClick={() => next.mutate()}>{t('queue.callNext')}</button>
      </div>
      <ErrorText error={queue.error ?? next.error} />
      <h4>{t('queue.withDoctor')}</h4>
      <ul data-with-doctor style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {withDoctor.map((a) => <Line key={a.id} a={a} />)}
        {withDoctor.length === 0 && <li className="muted">{t('queue.noneWithDoctor')}</li>}
      </ul>
      <h4>{t('queue.waiting', { n: waiting.length })}</h4>
      <ul data-waiting style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {waiting.map((a) => <Line key={a.id} a={a} />)}
        {queue.isSuccess && waiting.length === 0 && <li className="muted">{t('queue.noneWaiting')}</li>}
      </ul>
    </div>
  );
}

function Queues({ desk, departments }: { desk: ReceptionDeskDto; departments: DepartmentDto[] }) {
  const hospitalId = useHospitalId();
  const date = nptToday(now());
  const lists = useQueries({
    queries: departments.map((d) => ({ queryKey: ['hospital', hospitalId, 'department-doctors', d.id], queryFn: () => api.doctor.listForDepartment({ departmentId: d.id }) })),
  });
  // Everyone currently with a doctor: the queue itself only names the latest one.
  const serving = useQuery({
    queryKey: ['hospital', hospitalId, 'desk-appointments', desk.id, date, 'IN_CONSULTATION', 'queue'],
    queryFn: () => api.booking.deskAppointments({ hospitalId }, { date, deskId: desk.id, status: 'IN_CONSULTATION', size: 100 }),
    refetchInterval: LIVE_MS,
  });
  const entries = lists.flatMap((l) => l.data ?? []).filter((d) => d.assignment.active && d.approval.status === 'APPROVED');
  const loaded = lists.every((l) => l.isSuccess);
  return (
    <>
      <p className="muted small">{t('reception.live')}</p>
      <ErrorText error={lists.find((l) => l.error)?.error ?? serving.error} />
      {entries.map((e) => (
        <DoctorQueue key={e.assignment.id} entry={e} withDoctor={(serving.data?.items ?? []).filter((a) => a.assignmentId === e.assignment.id)} />
      ))}
      {loaded && entries.length === 0 && <div className="empty">{t('queue.noDoctors')}</div>}
    </>
  );
}

export default function ReceptionQueue() {
  return <ReceptionPage title={t('reception.nav.queue')}>{(desk, departments) => <Queues key={desk.id} desk={desk} departments={departments} />}</ReceptionPage>;
}
