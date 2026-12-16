import Link from 'next/link';
import { useRouter } from 'next/router';
import Icon from '@/components/Icon';
import { paramsFor, useStartBooking } from '@/components/patient/nav';
import { Avatar } from '@/components/ui';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { useCatalog, useDoctorHits } from '@/lib/directory';
import { formatNpr } from '@/lib/money';
import { relDay, scheduleText } from '@/lib/patient';
import { nptDate, nptTime, nptToday } from '@/lib/time';
import { formatAddress } from '@/lib/address';

/** One hospital: contact details, departments and the doctors who can be booked there. */
export default function HospitalPage() {
  const router = useRouter();
  const startBooking = useStartBooking();
  const catalog = useCatalog();
  const id = typeof router.query.id === 'string' ? router.query.id : '';
  const h = catalog.hospital(id);
  const { hits, query } = useDoctorHits({ hospitalId: id }, catalog);
  if (!router.isReady || !catalog.ready) return <div className="empty">{t('common.loading')}</div>;
  if (!h) return <div className="empty">{t('errors.NOT_FOUND')}<br /><br /><Link className="btn btn-ghost btn-sm" href="/hospitals">{t('nav.hospitals')}</Link></div>;
  const today = nptToday(now());

  return (
    <section className="container narrow-top">
      <div className="section-head"><div><Link className="btn btn-ghost btn-sm" href="/hospitals">← {t('nav.hospitals')}</Link><h2>{h.name}</h2>
        <span className="badge b-outline" data-hospital-type>{t(`hospitalType.${h.type}`)}</span>
        <p className="icon-line muted"><Icon name="pin" />{formatAddress(h.address)}</p>
        <p className="icon-line muted"><Icon name="phone" />{h.phone}</p></div>
        <button type="button" className="btn btn-primary" onClick={() => startBooking({ hospital: h.id, step: 2 })}>{t('hospital.bookHere')}</button></div>
      <div className="chips">{catalog.departmentsOf(h.id).map((d) => <span key={d.id} className="chip">{d.name}</span>)}</div>
      <h3 className="list-title">{t('hospital.doctorsHere')}</h3>
      <div className="grid cards" id="hospital-doctors">
        {hits.length ? hits.map((x) => (
          <div key={x.assignment.id} className="card">
            <div className="doc-top"><Avatar name={x.profile.name} />
              <div><h3><Link href={`/doctors/${x.profile.id}`}>{x.profile.name}</Link></h3><p className="muted small">{x.profile.qualifications}</p><span className="chip">{x.deptName}</span></div></div>
            <p className="small">{scheduleText(x.assignment.schedule)}<br /><b>{t('finder.fee')}:</b> {formatNpr(x.assignment.feePaisa)}</p>
            <div className="card-foot">
              <span className={x.nextAvailable ? 'ok' : 'warn'}>{x.nextAvailable ? `${t('finder.nextFree')} ${relDay(nptDate(x.nextAvailable), today)}, ${nptTime(x.nextAvailable)}` : t('book.fullyBooked')}</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => startBooking(paramsFor(x))}>{t('book.choose')}</button>
            </div>
          </div>
        )) : <div className="empty">{query.isLoading ? t('common.loading') : t('book.noDoctors')}</div>}
      </div>
    </section>
  );
}
