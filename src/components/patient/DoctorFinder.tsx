/*
 * Doctor search. mode 'home': a slim search card that expands with the top matches after a search.
 * mode 'page': the Find doctors page with every doctor listed.
 * Changing a field only updates the quick-pick chips; nothing is searched until Search is pressed.
 */
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { forwardRef, useImperativeHandle, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from '@/api';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { deptMatches, expandQuery, useCatalog, useDoctorHits, type DoctorHit } from '@/lib/directory';
import { formatNpr } from '@/lib/money';
import { relDay, scheduleText } from '@/lib/patient';
import { addDaysNpt, nptDate, nptTime, nptToday } from '@/lib/time';
import Icon from '../Icon';
import { Avatar } from '../ui';
import { bringIntoView, paramsFor, useStartBooking, type CSSVars } from './nav';

const HOME_LIMIT = 3; // the home page previews the top matches; the Find doctors page lists them all

export interface FinderQuery {
  q: string;
  city: string;
  dept: string;
  /** Days from today by which a free time must exist; '' for any time. */
  when: string;
}

const EMPTY: FinderQuery = { q: '', city: '', dept: '', when: '' };
const hasFilters = (f: FinderQuery) => !!(f.q.trim() || f.city || f.dept || f.when);
const WHEN: [string, 'finder.anyTime' | 'finder.today' | 'finder.byTomorrow' | 'finder.next3' | 'finder.thisWeek'][] = [
  ['', 'finder.anyTime'], ['0', 'finder.today'], ['1', 'finder.byTomorrow'], ['2', 'finder.next3'], ['6', 'finder.thisWeek'],
];

export interface DoctorFinderHandle {
  /** Run a search for this text (used by the compact search in the landing section). */
  searchFor: (q: string) => void;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

const DoctorFinder = forwardRef<DoctorFinderHandle, { mode?: 'home' | 'page' }>(function DoctorFinder({ mode = 'home' }, ref) {
  const page = mode === 'page';
  const router = useRouter();
  const startBooking = useStartBooking();
  const catalog = useCatalog();
  const [applied, setApplied] = useState<FinderQuery & { sort: 'soon' | 'name' }>(() => ({
    q: page ? first(router.query.q) : '',
    city: page ? first(router.query.city) : '',
    dept: page ? first(router.query.dept) : '',
    when: page ? first(router.query.when) : '',
    sort: 'soon',
  }));
  const [draft, setDraft] = useState<FinderQuery>({ q: applied.q, city: applied.city, dept: applied.dept, when: applied.when });
  const [open, setOpen] = useState(() => hasFilters(applied)); // home card only
  const card = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLParagraphElement>(null);
  const qInput = useRef<HTMLInputElement>(null);

  const cities = useMemo(() => [...new Set(catalog.hospitals.map((h) => h.city).filter(Boolean))].sort(), [catalog.hospitals]);
  const depts = useMemo(() => [...new Set(catalog.departments.map((d) => d.name))].sort(), [catalog.departments]);
  const popular = depts.slice(0, 5);
  const filtered = hasFilters(applied);

  const apiQuery = { q: expandQuery(applied.q) || undefined, city: applied.city || undefined };
  const { hits: raw, query } = useDoctorHits(apiQuery, catalog);

  const list = useMemo(() => {
    const cutoff = applied.when === '' ? null : addDaysNpt(nptToday(now()), Number(applied.when));
    const out = raw.filter((x) =>
      (!applied.dept || x.deptName.toLowerCase() === applied.dept.toLowerCase()) &&
      (!cutoff || (x.nextAvailable && nptDate(x.nextAvailable) <= cutoff)));
    if (applied.sort === 'name') out.sort((a, b) => a.profile.name.localeCompare(b.profile.name));
    return out;
  }, [raw, applied.dept, applied.when, applied.sort]);

  const run = (q: FinderQuery) => {
    setApplied((a) => ({ ...a, ...q }));
    if (!page) setOpen(hasFilters(q));
    return hasFilters(q);
  };

  useImperativeHandle(ref, () => ({
    searchFor(q: string) {
      const next = { ...draft, q };
      setDraft(next);
      run(next);
      bringIntoView(card.current, 'start');
    },
  }));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const opened = run(draft);
    if (page) bringIntoView(count.current, 'center');
    else if (opened) bringIntoView(card.current, 'start');
  };

  const clear = () => {
    setDraft(EMPTY);
    run(EMPTY);
  };

  const close = () => {
    // Fold the card; the search stays in the bar for next time.
    setOpen(false);
    qInput.current?.focus();
  };

  const bookNext = (x: DoctorHit) => {
    if (x.single && x.nextAvailable) startBooking(paramsFor(x, x.nextAvailable));
  };
  const seeTimes = (x: DoctorHit) => startBooking(paramsFor(x));

  const summary = () => {
    const q = applied.q.trim();
    if (!filtered) return <>{t('finder.showingAll', { n: list.length })}</>;
    return (
      <>
        {q ? t('finder.matchesFor', { n: list.length, q }) : t('finder.matchesFilters', { n: list.length })}
        {' · '}<button type="button" className="link-btn" onClick={clear}>{t('finder.clear')}</button>
      </>
    );
  };

  const bar = (
    <form className="finder-bar" role="search" id="finder" autoComplete="off" aria-label={t('finder.findDoctor')} onSubmit={onSubmit}>
      <label className="fb-field fb-q">
        <span>{t('finder.queryLabel')}</span>
        <span className="fb-input">
          <Icon name="search" />
          <input type="search" id="f-q" ref={qInput} value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} placeholder={t('finder.queryHint')} />
        </span>
      </label>
      <label className="fb-field">
        <span>{t('finder.location')}</span>
        <select id="f-city" value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })}>
          <option value="">{t('finder.allLocations')}</option>
          {cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <label className="fb-field">
        <span>{t('finder.speciality')}</span>
        <select id="f-dept" value={draft.dept} onChange={(e) => setDraft({ ...draft, dept: e.target.value })}>
          <option value="">{t('finder.allSpecialities')}</option>
          {depts.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>
      <label className="fb-field">
        <span>{t('finder.availability')}</span>
        <select id="f-when" value={draft.when} onChange={(e) => setDraft({ ...draft, when: e.target.value })}>
          {WHEN.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
        </select>
      </label>
      <button className="btn btn-primary btn-lg fb-go" type="submit"><Icon name="search" /><span>{t('finder.search')}</span></button>
    </form>
  );

  // Quick picks fill in the form; the patient still presses Search.
  const quick = (
    <div className="finder-quick">
      <span className="muted small">{t('finder.popular')}</span>
      {popular.map((n) => (
        <button key={n} type="button" className={`chip${deptMatches(n, draft.dept) && draft.dept ? ' active' : ''}`}
          onClick={() => setDraft({ ...draft, dept: draft.dept && deptMatches(n, draft.dept) ? '' : n })}>{n}</button>
      ))}
      <button type="button" className={`chip${draft.when === '0' ? ' active' : ''}`}
        onClick={() => setDraft({ ...draft, when: draft.when === '0' ? '' : '0' })}><Icon name="clock" />{t('finder.availableToday')}</button>
    </div>
  );

  const results = query.isLoading ? <div className="empty">{t('common.loading')}</div> : null;

  if (page) {
    return (
      <section className="container narrow-top finder finder-page">
        <div className="section-head"><div><span className="kicker">{t('finder.findDoctor')}</span><h2>{t('finder.allTitleA')} <em className="serif">{t('finder.allTitleB')}</em></h2>
          <p className="muted">{t('finder.pageIntro')}</p></div></div>
        <div className="finder-card">{bar}</div>
        {quick}
        <div className="finder-meta">
          <p id="f-count" ref={count} aria-live="polite">{summary()}</p>
          <label className="finder-sort">{t('finder.sortBy')}{' '}
            <select id="f-sort" value={applied.sort} onChange={(e) => setApplied({ ...applied, sort: e.target.value as 'soon' | 'name' })}>
              <option value="soon">{t('finder.sortSoon')}</option>
              <option value="name">{t('finder.sortName')}</option>
            </select>
          </label>
        </div>
        <div id="f-results">
          {results ?? (list.length ? (
            <div className="finder-grid">
              {list.map((x, i) => <DoctorResult key={x.assignment.id} x={x} i={i} onBook={() => bookNext(x)} onTimes={() => seeTimes(x)} />)}
            </div>
          ) : (
            <div className="empty">{t('finder.noMatch')}<br /><br />
              <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>{t('finder.clear')}</button></div>
          ))}
        </div>
      </section>
    );
  }

  // Home: bar, quick picks and results all live in one card that expands after a search.
  const keep = list.length > HOME_LIMIT;
  const target = `/doctors?${new URLSearchParams(Object.entries(applied).filter(([k, v]) => k !== 'sort' && v)).toString()}`;
  return (
    <section className="container finder" id="find-doctor">
      <div className={`finder-card${open ? ' expanded' : ''}`} id="finder-card" ref={card}
        onKeyDown={(e) => { if (e.key === 'Escape' && open) close(); }}>
        <span className="finder-tab"><Icon name="stethoscope" />{t('finder.findDoctor')}</span>
        {bar}
        {quick}
        <div className={`finder-expand${open ? ' open' : ''}`} id="f-wrap" inert={!open}>
          <div className="fx-inner">
            <div className="fx-head">
              <p id="f-count" aria-live="polite">{filtered && summary()}</p>
              <button type="button" className="fx-close" aria-label={t('finder.closeResults')} onClick={close}><Icon name="close" /><span>{t('common.close')}</span></button>
            </div>
            <div id="f-results">
              {filtered && (
                <div className="results-panel in-card">
                  {list.length ? (
                    <>
                      <p className="rp-hint"><Icon name="clock" />{t('finder.tapTime')}</p>
                      <div className="rp-list">
                        {list.slice(0, HOME_LIMIT).map((x, i) => <DoctorRow key={x.assignment.id} x={x} i={i} onTimes={() => seeTimes(x)} />)}
                      </div>
                    </>
                  ) : (
                    <div className="rp-empty"><Icon name="search" /><div><b>{t('finder.noMatchShort')}</b><span>{t('finder.tryOther')}</span></div></div>
                  )}
                  <button type="button" className="rp-foot" onClick={() => router.push(keep ? target : '/doctors')}>
                    {keep ? t('finder.viewAll', { n: list.length }) : t('finder.browseAll')}<Icon name="arrow" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

export default DoctorFinder;

function NextFree({ x }: { x: DoctorHit }) {
  const today = nptToday(now());
  if (!x.nextAvailable) return <>{t('finder.noFreeSlots')}</>;
  return <>{t('finder.nextFree')} <b>{relDay(nptDate(x.nextAvailable), today)}, {nptTime(x.nextAvailable)}</b></>;
}

function DoctorResult({ x, i, onBook, onTimes }: { x: DoctorHit; i: number; onBook: () => void; onTimes: () => void }) {
  const { profile, hospital, deptName } = x;
  return (
    <article className="doc-result" style={{ '--i': i } as CSSVars}>
      <div className="dr-top"><Avatar name={profile.name} />
        <div><h3><Link href={`/doctors/${profile.id}`}>{profile.name}</Link></h3><p className="muted small">{profile.qualifications}</p><span className="chip">{deptName}</span></div></div>
      <p className="icon-line small"><Icon name="pin" /><span>{hospital?.name} · {hospital?.city}</span></p>
      <p className="icon-line small"><Icon name="calendar" /><span>{scheduleText(x.assignment.schedule)}</span></p>
      <p className="icon-line small"><Icon name="ticket" /><span>{t('finder.fee')} {formatNpr(x.assignment.feePaisa)}</span></p>
      <div className={`dr-next ${x.nextAvailable ? '' : 'none'}`}>
        <Icon name="clock" /><NextFree x={x} />
      </div>
      <div className="dr-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={!(x.single && x.nextAvailable)} onClick={onBook}>{t('finder.bookNext')}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onTimes}>{t('finder.seeTimes')}</button>
      </div>
    </article>
  );
}

/** Home-page result: one compact row with the doctor's next free times as one-tap chips. */
function DoctorRow({ x, i, onTimes }: { x: DoctorHit; i: number; onTimes: () => void }) {
  const startBooking = useStartBooking();
  const { profile, hospital, deptName, nextAvailable } = x;
  const date = nextAvailable ? nptDate(nextAvailable) : null;
  const av = useQuery({
    queryKey: ['public', 'availability', x.assignment.id, date],
    queryFn: () => api.booking.availability({ assignmentId: x.assignment.id }, { date: date as string }),
    enabled: !!date && x.single,
  });
  const times = [...new Set((av.data?.slots ?? []).filter((s) => s.state === 'FREE').map((s) => s.start))].slice(0, 3);
  return (
    <article className="doc-row" style={{ '--i': i } as CSSVars}>
      <Avatar name={profile.name} />
      <div className="dr-main">
        <h3>{profile.name}</h3>
        <p><span className="chip">{deptName}</span><span className="muted small">{profile.qualifications}</span></p>
        <p className="icon-line small muted"><Icon name="pin" /><span>{hospital?.name} · {hospital?.city}</span></p>
      </div>
      <div className="dr-slots">
        {date ? (
          <>
            <span className="dr-day"><Icon name="calendar" />{relDay(date, nptToday(now()))}</span>
            <div className="time-pills">
              {times.map((s, k) => (
                <button key={s} type="button" className={`time-pill${k === 0 ? ' soonest' : ''}`}
                  aria-label={t('finder.bookAt', { name: profile.name, time: nptTime(s) })}
                  onClick={() => startBooking(paramsFor(x, s))}>{nptTime(s)}</button>
              ))}
            </div>
          </>
        ) : <span className="dr-none">{t('finder.noFreeSlots')}</span>}
      </div>
      <button type="button" className="dr-more" aria-label={t('finder.seeTimesFor', { name: profile.name })} onClick={onTimes}><Icon name="arrow" /></button>
    </article>
  );
}
