import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api } from '@/api';
import ErrorText from '@/components/ErrorText';
import { paramsFor, useStartBooking } from '@/components/patient/nav';
import { Avatar } from '@/components/ui';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { useCatalog, type DoctorHit } from '@/lib/directory';
import { formatNpr } from '@/lib/money';
import { relDay, scheduleText } from '@/lib/patient';
import { nptDate, nptTime, nptToday } from '@/lib/time';

/** One doctor: profile and every hospital where they can be booked. */
export default function DoctorPage() {
  const router = useRouter();
  const startBooking = useStartBooking();
  const catalog = useCatalog();
  const id = typeof router.query.id === 'string' ? router.query.id : '';
  const q = useQuery({ queryKey: ['public', 'doctor', id], queryFn: () => api.booking.getDoctor({ doctorProfileId: id }), enabled: !!id });
  if (!router.isReady || q.isLoading) return <div className="empty">{t('common.loading')}</div>;
  if (q.error || !q.data) {
    return <div className="empty"><ErrorText error={q.error} /><Link className="btn btn-ghost btn-sm" href="/doctors">{t('nav.findDoctors')}</Link></div>;
  }
  const { profile, assignments, nextAvailable } = q.data;
  const today = nptToday(now());
  const hits: DoctorHit[] = assignments.map((assignment) => ({
    profile,
    assignment,
    hospital: catalog.hospital(assignment.hospitalId),
    deptName: catalog.department(assignment.departmentId)?.name ?? '',
    nextAvailable,
    single: assignments.length === 1,
  }));

  return (
    <section className="container narrow-top">
      <div className="section-head"><div><Link className="btn btn-ghost btn-sm" href="/doctors">← {t('nav.findDoctors')}</Link>
        <div className="doc-top"><Avatar name={profile.name} /><div><h2>{profile.name}</h2>
          <p className="muted">{profile.qualifications}{profile.specialty ? ` · ${profile.specialty}` : ''}</p></div></div></div></div>
      <h3 className="list-title">{t('doctor.where')}</h3>
      <div className="grid cards" id="doctor-places">
        {hits.map((x) => (
          <div key={x.assignment.id} className="card">
            <h3>{x.hospital?.name}</h3>
            <span className="chip">{x.deptName}</span>
            <p className="small">{scheduleText(x.assignment.schedule)}<br /><b>{t('finder.fee')}:</b> {formatNpr(x.assignment.feePaisa)}</p>
            <div className="card-foot">
              <span className={nextAvailable ? 'ok' : 'warn'}>{nextAvailable ? `${t('finder.nextFree')} ${relDay(nptDate(nextAvailable), today)}, ${nptTime(nextAvailable)}` : t('book.fullyBooked')}</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => startBooking(paramsFor(x))}>{t('book.choose')}</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
