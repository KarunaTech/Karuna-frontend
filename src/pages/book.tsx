/*
 * Booking wizard: hospital, doctor, date and time (all kept in the URL), then a held slot with payment, then the slip.
 * A visitor who is not signed in is sent to patient login at the hold step and comes back to the same choices.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/api';
import Art from '@/components/Art';
import ErrorText from '@/components/ErrorText';
import HoldCountdown from '@/components/patient/HoldCountdown';
import HospitalCard from '@/components/patient/HospitalCard';
import { paramsFor } from '@/components/patient/nav';
import PaymentStep, { ONLINE_METHODS } from '@/components/patient/PaymentStep';
import { SlipLoader } from '@/components/Slip';
import SlotPicker from '@/components/SlotPicker';
import { Avatar, Roll } from '@/components/ui';
import type { BookingResultDto, DoctorSearchResultDto, PaymentMethod, SlotHoldDto } from '@/dto';
import { t } from '@/i18n';
import { useAvailability } from '@/lib/availability';
import { now } from '@/lib/clock';
import { bookingHref, parseBooking, type BookingParams } from '@/lib/booking-nav';
import { CONCERNS, countByHospital, deptMatches, useCatalog, useDoctorHits, type Catalog } from '@/lib/directory';
import { formatNpr } from '@/lib/money';
import { relDay, scheduleText } from '@/lib/patient';
import { useSession } from '@/lib/session';
import { formatDateBoth, nptDate, nptTime, nptToday } from '@/lib/time';
import { formatAddress } from '@/lib/address';

const STEPS = ['book.step1', 'book.step2', 'book.step3', 'book.step4', 'book.step5'] as const;
type Choice = Exclude<PaymentMethod, 'CASH'>;

type Go = (patch: Partial<BookingParams>, replace?: boolean) => void;

export default function BookPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const catalog = useCatalog();
  const [hold, setHold] = useState<SlotHoldDto | null>(null);
  const [result, setResult] = useState<BookingResultDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // A hold that is still open when the visitor leaves is given back.
  const holdRef = useRef<SlotHoldDto | null>(null);
  holdRef.current = hold;
  useEffect(() => () => {
    if (holdRef.current) api.booking.releaseHold({ holdId: holdRef.current.id }).catch(() => undefined);
  }, []);

  if (!router.isReady) return null;
  const p = parseBooking(router.query);
  const step = result ? 5 : hold ? 4 : p.step;

  const go: Go = (patch, replace = false) => {
    const href = bookingHref({ ...p, ...patch });
    if (replace) router.replace(href, undefined, { shallow: true, scroll: false });
    else {
      router.push(href, undefined, { shallow: true });
      window.scrollTo(0, 0);
    }
  };

  const release = () => {
    if (hold) api.booking.releaseHold({ holdId: hold.id }).catch(() => undefined);
    setHold(null);
  };

  /** The hold ran out, here or on the server: say so and show the times again. */
  const expired = () => {
    setHold(null);
    setNotice(t('booking.holdExpired'));
    queryClient.invalidateQueries({ queryKey: ['public', 'availability'] });
  };

  return (
    <section className="container narrow-top">
      <ol className="stepper">
        {STEPS.map((s, i) => (
          <li key={s} className={`${i + 1 < step ? 'done' : ''} ${i + 1 === step ? 'current' : ''}`}>
            <span>{i + 1 < step ? '✓' : i + 1}</span><em>{t(s)}</em>
          </li>
        ))}
      </ol>
      <div id="bk-body">
        {step === 1 && <StepHospital p={p} go={go} catalog={catalog} />}
        {step === 2 && <StepDoctor p={p} go={go} catalog={catalog} />}
        {step === 3 && <StepSlot p={p} go={go} catalog={catalog} notice={notice} clearNotice={() => setNotice(null)} onHold={setHold} />}
        {step === 4 && hold && <StepPay p={p} catalog={catalog} hold={hold} onExpired={expired} onBack={() => { release(); go({ step: 3 }); }} onDone={(r) => { setHold(null); setResult(r); }} />}
        {step === 5 && result && (
          <StepDone result={result} onAgain={() => { setResult(null); setHold(null); router.push('/book'); window.scrollTo(0, 0); }} />
        )}
      </div>
    </section>
  );
}

interface StepProps {
  p: ReturnType<typeof parseBooking>;
  go: Go;
  catalog: Catalog;
}

function StepHospital({ p, go, catalog }: StepProps) {
  const [q, setQ] = useState('');
  const concern = CONCERNS.find((c) => c.key === p.concern);
  const { hits } = useDoctorHits({}, catalog);
  const counts = countByHospital(hits);
  const needle = q.trim().toLowerCase();
  const hs = catalog.hospitals.filter((h) => {
    const depts = catalog.departmentsOf(h.id);
    if (concern && !depts.some((d) => deptMatches(d.name, concern.dept))) return false;
    return [h.name, formatAddress(h.address), ...depts.map((d) => d.name)].join(' ').toLowerCase().includes(needle);
  });

  const select = (id: string) => {
    const dept = concern ? catalog.departmentsOf(id).find((d) => deptMatches(d.name, concern.dept)) : undefined;
    go({ hospital: id, dept: dept?.id, doctor: undefined, assignment: undefined, date: undefined, start: undefined, step: 2 });
  };

  return (
    <>
      <div className="section-head"><h2>{t('book.chooseHospital')}</h2>
        <input type="search" id="h-q" className="input search" placeholder={t('book.searchHospitals')} aria-label={t('book.searchHospitalsLabel')}
          value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {concern && (
        <div className="filter-banner"><span className="fb-art"><Art name={concern.key} /></span>
          <div><b>{t(concern.title)}</b><span>{t('book.concernNote', { dept: concern.dept })}</span></div>
          <button type="button" className="btn btn-ghost btn-sm" id="clear-concern" onClick={() => go({ concern: undefined, step: 1 })}>{t('book.showAllHospitals')}</button></div>
      )}
      <div id="h-list" className="grid cards">
        {hs.length
          ? hs.map((h) => <HospitalCard key={h.id} h={h} depts={catalog.departmentsOf(h.id)} doctors={counts.get(h.id) ?? 0} onSelect={select} />)
          : <div className="empty">{catalog.ready ? t('book.noHospitals') : t('common.loading')}</div>}
      </div>
    </>
  );
}

function StepDoctor({ p, go, catalog }: StepProps) {
  const h = catalog.hospital(p.hospital as string);
  const depts = catalog.departmentsOf(p.hospital as string);
  const { hits, query } = useDoctorHits({ hospitalId: p.hospital, departmentId: p.dept }, catalog);

  // The hospital in the link is gone (or not bookable): start over.
  useEffect(() => {
    if (catalog.ready && !h) go({ hospital: undefined, step: 1 }, true);
  }, [catalog.ready, h]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!h) return <div className="empty">{t('common.loading')}</div>;

  return (
    <>
      <div className="section-head">
        <div><button className="btn btn-ghost btn-sm" onClick={() => go({ step: 1 })}>← {t('book.changeHospital')}</button><h2>{h.name}</h2><p className="muted">{t('book.chooseDoctor')}</p></div>
      </div>
      <div className="chips chips-filter" id="dept-chips">
        <button type="button" className={`chip ${!p.dept ? 'active' : ''}`} onClick={() => go({ dept: undefined, step: 2 }, true)}>{t('book.allDepartments')}</button>
        {depts.map((d) => (
          <button key={d.id} type="button" className={`chip ${p.dept === d.id ? 'active' : ''}`} onClick={() => go({ dept: d.id, step: 2 }, true)}>{d.name}</button>
        ))}
      </div>
      <div className="grid cards" id="doc-list">
        {hits.length ? hits.map((x) => (
          <button key={x.assignment.id} type="button" className="card card-click doc-card" disabled={!x.nextAvailable}
            onClick={() => go({ ...paramsFor(x), date: undefined, start: undefined })}>
            <div className="doc-top"><Avatar name={x.profile.name} />
              <div><h3>{x.profile.name}</h3><p className="muted small">{x.profile.qualifications}</p><span className="chip">{x.deptName}</span></div></div>
            <p className="small">{scheduleText(x.assignment.schedule)}<br /><b>{t('finder.fee')}:</b> {formatNpr(x.assignment.feePaisa)}</p>
            <div className="card-foot">
              {x.nextAvailable
                ? <><span className="ok">{t('finder.nextFree')} {relDay(nptDate(x.nextAvailable), nptToday(now()))}, {nptTime(x.nextAvailable)}</span><span className="link">{t('book.choose')} →</span></>
                : <span className="warn">{t('book.fullyBooked')}</span>}
            </div>
          </button>
        )) : <div className="empty">{query.isLoading ? t('common.loading') : t('book.noDoctors')}</div>}
      </div>
    </>
  );
}

/** Doctor, place and the chosen time, as a summary strip. */
function DoctorSummary({ data, p, catalog, when }: { data: DoctorSearchResultDto | undefined; p: StepProps['p']; catalog: Catalog; when?: string }) {
  const a = data?.assignments.find((x) => x.id === p.assignment);
  if (!data || !a) return null;
  return (
    <div className="summary">
      <Avatar name={data.profile.name} />
      <div><b>{data.profile.name}</b><br /><span className="muted small">{catalog.department(a.departmentId)?.name} · {catalog.hospital(a.hospitalId)?.name}</span></div>
      {when && <div className="summary-when"><b>{formatDateBoth(nptDate(when))}</b><br />{nptTime(when)}</div>}
    </div>
  );
}

function useBookedDoctor(p: StepProps['p']) {
  return useQuery({
    queryKey: ['public', 'doctor', p.doctor],
    queryFn: () => api.booking.getDoctor({ doctorProfileId: p.doctor as string }),
    enabled: !!p.doctor,
  });
}

function StepSlot({ p, go, catalog, notice, clearNotice, onHold }: StepProps & { notice: string | null; clearNotice: () => void; onHold: (h: SlotHoldDto) => void }) {
  const router = useRouter();
  const { session, ready } = useSession();
  const doctor = useBookedDoctor(p);
  const av = useAvailability(p.assignment);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  // The doctor or assignment in the link cannot be booked any more: pick again.
  useEffect(() => {
    if (doctor.isError && doctor.error instanceof ApiError && doctor.error.code === 'NOT_FOUND') go({ doctor: undefined, assignment: undefined, step: 2 }, true);
  }, [doctor.isError]); // eslint-disable-line react-hooks/exhaustive-deps

  const onContinue = async () => {
    if (!p.start || !p.assignment) return;
    setError(null);
    clearNotice();
    if (ready && !session) {
      router.push(`/patient/login?next=${encodeURIComponent(bookingHref(p))}`);
      return;
    }
    if (!session || session.user.kind !== 'PATIENT') {
      setError(new ApiError(403, 'FORBIDDEN'));
      return;
    }
    setBusy(true);
    try {
      onHold(await api.booking.createHold({ assignmentId: p.assignment, start: p.start, patientId: session.user.id }));
    } catch (e) {
      setError(e);
      av.refetch();
    } finally {
      setBusy(false);
    }
  };

  const mode = doctor.data?.assignments.find((a) => a.id === p.assignment)?.mode;
  return (
    <>
      <div className="section-head"><div><button className="btn btn-ghost btn-sm" onClick={() => go({ step: 2 })}>← {t('book.changeDoctor')}</button><h2>{t('book.pickA')} <em className="serif">{t('book.pickB')}</em></h2></div></div>
      <div className="panel">
        <DoctorSummary data={doctor.data} p={p} catalog={catalog} />
        <div id="picker">
          <SlotPicker
            days={av.days}
            today={av.today}
            date={p.date}
            start={p.start}
            onChange={(v) => go({ date: v.date ?? undefined, start: v.start ?? undefined }, true)}
          />
        </div>
        {mode === 'TOKEN' && <p className="muted small">{t('book.tokenNote')}</p>}
      </div>
      {notice && <p className="form-error" role="alert" id="hold-notice">{notice}</p>}
      <ErrorText error={error} />
      <div className="wizard-foot">
        <button className="btn btn-primary btn-lg" id="to-details" disabled={!p.start || busy || !ready} onClick={onContinue}><Roll>{t('book.continue')}</Roll></button>
      </div>
    </>
  );
}

function StepPay({ p, catalog, hold, onExpired, onBack, onDone }: {
  p: StepProps['p'];
  catalog: Catalog;
  hold: SlotHoldDto;
  onExpired: () => void;
  onBack: () => void;
  onDone: (r: BookingResultDto) => void;
}) {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const doctor = useBookedDoctor(p);
  const [method, setMethod] = useState<Choice>(ONLINE_METHODS[0]);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const fee = doctor.data?.assignments.find((a) => a.id === p.assignment)?.feePaisa;

  const confirm = async () => {
    setError(null);
    setBusy(true);
    try {
      const r = await api.booking.confirm({ holdId: hold.id, payment: { method }, source: 'ONLINE' });
      queryClient.invalidateQueries({ queryKey: ['me'] });
      queryClient.invalidateQueries({ queryKey: ['public', 'availability'] });
      onDone(r);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'HOLD_EXPIRED') onExpired();
      else setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="section-head"><div><button className="btn btn-ghost btn-sm" onClick={onBack}>← {t('book.changeTime')}</button><h2>{t('book.detailsA')} <em className="serif">{t('book.detailsB')}</em></h2></div></div>
      <div className="panel"><DoctorSummary data={doctor.data} p={p} catalog={catalog} when={hold.start} /></div>
      <HoldCountdown expiresAt={hold.expiresAt} onExpire={onExpired} />
      <form className="panel" id="pt-form" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
        <p className="muted small">{t('book.bookingFor')} <b>{session?.user.name}</b>{session?.user.phone ? ` · ${session.user.phone}` : ''}</p>
        <PaymentStep feePaisa={fee ?? 0} method={method} onChange={setMethod} />
        <ErrorText error={error} />
        <div className="wizard-foot"><button className="btn btn-primary btn-lg" id="confirm-booking" type="submit" disabled={busy || fee === undefined}><Roll>{fee === undefined ? t('common.loading') : t('book.confirmPay', { fee: formatNpr(fee) })}</Roll></button></div>
      </form>
    </>
  );
}

function StepDone({ result, onAgain }: { result: BookingResultDto; onAgain: () => void }) {
  return (
    <>
      <div className="confirm-head"><div className="tick">✓</div><h2>{t('book.doneA')} <em className="serif">{t('book.doneB')}</em></h2>
        <p className="muted">{t('book.doneNote')}</p></div>
      <div className="panel slip-wrap"><SlipLoader appt={result.appointment} invoice={result.invoice} /></div>
      <div className="wizard-foot center">
        <button className="btn btn-ghost" id="print" onClick={() => window.print()}>{t('slip.print')}</button>
        <Link className="btn btn-ghost" href="/patient">{t('book.viewMine')}</Link>
        <button className="btn btn-primary" id="again" onClick={onAgain}>{t('book.another')}</button>
      </div>
    </>
  );
}
