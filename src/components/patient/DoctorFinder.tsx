/*
 * Doctor search. mode 'home': a slim search card that expands with the top matches after a search.
 * mode 'page': the Find doctors page with every doctor listed.
 * Changing a field only updates the quick-pick chips; nothing is searched until Search is pressed.
 */
import { useRouter } from 'next/router';
import { forwardRef, useImperativeHandle, useRef, useState, type FormEvent } from 'react';
import * as Store from '@/lib/store';
import { useStore } from '@/lib/hooks';
import { fmtDays, fmtSessions, fmtTime, relDate } from '@/lib/format';
import { WHEN, filterOptions, popularDepts, sameName, searchDoctors, doctorIndex, type DoctorHit, type DoctorQuery } from '@/lib/search';
import { finder } from '@/lib/state';
import Icon from '../Icon';
import { Avatar } from '../ui';
import { bringIntoView, useStartBooking, type CSSVars } from './nav';

const HOME_LIMIT = 3; // the home page previews the top matches; the Find doctors page lists them all
const EMPTY: DoctorQuery = { q: '', city: '', dept: '', when: '' };
const hasFilters = (f: DoctorQuery) => !!(f.q.trim() || f.city || f.dept || f.when);

export interface DoctorFinderHandle {
  /** Run a search for this text (used by the compact search in the landing section). */
  searchFor: (q: string) => void;
}

const DoctorFinder = forwardRef<DoctorFinderHandle, { mode?: 'home' | 'page' }>(function DoctorFinder({ mode = 'home' }, ref) {
  useStore();
  const page = mode === 'page';
  const router = useRouter();
  const startBooking = useStartBooking();
  const [applied, setApplied] = finder.use();
  const [draft, setDraft] = useState<DoctorQuery>({ q: applied.q, city: applied.city, dept: applied.dept, when: applied.when });
  const [open, setOpen] = useState(() => hasFilters(applied)); // home card only
  const card = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLParagraphElement>(null);
  const qInput = useRef<HTMLInputElement>(null);

  const { hs, cities, depts } = filterOptions();
  const popular = popularDepts(hs, depts);
  const filtered = hasFilters(applied);

  const run = (q: DoctorQuery) => {
    setApplied(q);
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

  // The home card keeps its results while folding closed, so they slide away instead of vanishing.
  // The home preview always shows the soonest first.
  const found = page || filtered ? searchDoctors(applied, page ? applied.sort : 'soon') : null;
  const list = found?.list || [];

  const bookNext = (x: DoctorHit) => {
    if (x.next) startBooking({ hospitalId: x.h.id, deptId: x.d.departmentId, doctorId: x.d.id, date: x.next.date, time: x.next.time, step: 4 });
  };
  const seeTimes = (x: DoctorHit) => startBooking({ hospitalId: x.h.id, deptId: x.d.departmentId, doctorId: x.d.id, step: 3 });
  const pickTime = (doctorId: string, date: string, time: string) => {
    const d = Store.doctor(doctorId)!;
    startBooking({ hospitalId: d.hospitalId, deptId: d.departmentId, doctorId: d.id, date, time, step: 4 });
  };

  const summary = () => {
    const q = applied.q.trim();
    if (!filtered) return <>Showing all <b>{doctorIndex().length}</b> doctors, soonest available first</>;
    return (
      <>
        {found?.partial
          ? <>No doctor matches every word of “{q}”. Closest matches: <b>{list.length}</b></>
          : <><b>{list.length}</b> {list.length === 1 ? 'doctor matches' : 'doctors match'}{q ? ` “${q}”` : ' your filters'}</>}
        {' · '}<button type="button" className="link-btn" onClick={clear}>Clear search</button>
      </>
    );
  };

  const bar = (
    <form className="finder-bar" role="search" id="finder" autoComplete="off" aria-label="Find a doctor" onSubmit={onSubmit}>
      <label className="fb-field fb-q">
        <span>Doctor, speciality or symptom</span>
        <span className="fb-input">
          <Icon name="search" />
          <input type="search" id="f-q" ref={qInput} value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} placeholder="e.g. Dr. Sharma, skin, child fever" />
        </span>
      </label>
      <label className="fb-field">
        <span>Location</span>
        <select id="f-city" value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })}>
          <option value="">All locations</option>
          {cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <label className="fb-field">
        <span>Speciality</span>
        <select id="f-dept" value={draft.dept} onChange={(e) => setDraft({ ...draft, dept: e.target.value })}>
          <option value="">All specialities</option>
          {depts.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>
      <label className="fb-field">
        <span>Availability</span>
        <select id="f-when" value={draft.when} onChange={(e) => setDraft({ ...draft, when: e.target.value })}>
          {WHEN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <button className="btn btn-primary btn-lg fb-go" type="submit"><Icon name="search" /><span>Search</span></button>
    </form>
  );

  // Quick picks fill in the form; the patient still presses Search.
  const quick = (
    <div className="finder-quick">
      <span className="muted small">Popular:</span>
      {popular.map((n) => (
        <button key={n} type="button" className={`chip${sameName(n, draft.dept) ? ' active' : ''}`}
          onClick={() => setDraft({ ...draft, dept: sameName(n, draft.dept) ? '' : n })}>{n}</button>
      ))}
      <button type="button" className={`chip${draft.when === '0' ? ' active' : ''}`}
        onClick={() => setDraft({ ...draft, when: draft.when === '0' ? '' : '0' })}><Icon name="clock" />Available today</button>
    </div>
  );

  if (page) {
    return (
      <section className="container narrow-top finder finder-page">
        <div className="section-head"><div><span className="kicker">Find a doctor</span><h2>All <em className="serif">doctors</em></h2>
          <p className="muted">Search and filter every doctor across our partner hospitals, then book in one click.</p></div></div>
        <div className="finder-card">{bar}</div>
        {quick}
        <div className="finder-meta">
          <p id="f-count" ref={count} aria-live="polite">{summary()}</p>
          <label className="finder-sort">Sort by{' '}
            <select id="f-sort" value={applied.sort} onChange={(e) => setApplied({ sort: e.target.value as 'soon' | 'name' })}>
              <option value="soon">Soonest available</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </label>
        </div>
        <div id="f-results">
          {list.length ? (
            <div className="finder-grid">
              {list.map((x, i) => <DoctorResult key={x.d.id} x={x} i={i} onBook={() => bookNext(x)} onTimes={() => seeTimes(x)} />)}
            </div>
          ) : (
            <div className="empty">No doctors match your search. Try another name, speciality or location.<br /><br />
              <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>Clear search</button></div>
          )}
        </div>
      </section>
    );
  }

  // Home: bar, quick picks and results all live in one card that expands after a search.
  const keep = list.length > HOME_LIMIT;
  return (
    <section className="container finder" id="find-doctor">
      <div className={`finder-card${open ? ' expanded' : ''}`} id="finder-card" ref={card}
        onKeyDown={(e) => { if (e.key === 'Escape' && open) close(); }}>
        <span className="finder-tab"><Icon name="stethoscope" />Find a doctor</span>
        {bar}
        {quick}
        <div className={`finder-expand${open ? ' open' : ''}`} id="f-wrap" inert={!open}>
          <div className="fx-inner">
            <div className="fx-head">
              <p id="f-count" aria-live="polite">{found && summary()}</p>
              <button type="button" className="fx-close" aria-label="Close search results" onClick={close}><Icon name="close" /><span>Close</span></button>
            </div>
            <div id="f-results">
              {found && (
                <div className="results-panel in-card">
                  {list.length ? (
                    <>
                      <p className="rp-hint"><Icon name="clock" />Tap a time to book it, or the arrow to see every time.</p>
                      <div className="rp-list">
                        {list.slice(0, HOME_LIMIT).map((x, i) => <DoctorRow key={x.d.id} x={x} i={i} onPick={pickTime} onTimes={() => seeTimes(x)} />)}
                      </div>
                    </>
                  ) : (
                    <div className="rp-empty"><Icon name="search" /><div><b>No doctors match your search.</b><span>Try another name, speciality or location.</span></div></div>
                  )}
                  <button type="button" className="rp-foot" onClick={() => {
                    if (!keep) finder.set(EMPTY);
                    router.push('/doctors');
                  }}>
                    {keep ? `View all ${list.length} matching doctors` : 'Browse all doctors'}<Icon name="arrow" />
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

function DoctorResult({ x, i, onBook, onTimes }: { x: DoctorHit; i: number; onBook: () => void; onTimes: () => void }) {
  const { d, h, dept, next } = x;
  return (
    <article className="doc-result" style={{ '--i': i } as CSSVars}>
      <div className="dr-top"><Avatar name={d.name} />
        <div><h3>{d.name}</h3><p className="muted small">{d.qualification}</p><span className="chip">{dept}</span></div></div>
      <p className="icon-line small"><Icon name="pin" /><span>{h.name} · {h.city}</span></p>
      <p className="icon-line small"><Icon name="calendar" /><span>{fmtDays(d.days)} · {fmtSessions(d.sessions)}</span></p>
      <div className={`dr-next ${next ? '' : 'none'}`}>
        <Icon name="clock" />
        {next ? <>Next free: <b>{relDate(next.date)}, {fmtTime(next.time)}</b></> : 'No free slots in the next 2 weeks'}
      </div>
      <div className="dr-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={!next} onClick={onBook}>Book next slot</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onTimes}>See all times</button>
      </div>
    </article>
  );
}

/** Home-page result: one compact row with the doctor's next free times as one-tap chips. */
function DoctorRow({ x, i, onPick, onTimes }: {
  x: DoctorHit;
  i: number;
  onPick: (doctorId: string, date: string, time: string) => void;
  onTimes: () => void;
}) {
  const { d, h, dept, next } = x;
  const times = next ? Store.slots(d.id, next.date).filter((sl) => sl.available).slice(0, 3) : [];
  return (
    <article className="doc-row" style={{ '--i': i } as CSSVars}>
      <Avatar name={d.name} />
      <div className="dr-main">
        <h3>{d.name}</h3>
        <p><span className="chip">{dept}</span><span className="muted small">{d.qualification}</span></p>
        <p className="icon-line small muted"><Icon name="pin" /><span>{h.name} · {h.city}</span></p>
      </div>
      <div className="dr-slots">
        {next ? (
          <>
            <span className="dr-day"><Icon name="calendar" />{relDate(next.date)}</span>
            <div className="time-pills">
              {times.map((sl, k) => (
                <button key={sl.time} type="button" className={`time-pill${k === 0 ? ' soonest' : ''}`}
                  aria-label={`Book ${d.name} ${relDate(next.date)} at ${fmtTime(sl.time)}`}
                  onClick={() => onPick(d.id, next.date, sl.time)}>{fmtTime(sl.time)}</button>
              ))}
            </div>
          </>
        ) : <span className="dr-none">No free slots in the next 2 weeks</span>}
      </div>
      <button type="button" className="dr-more" aria-label={`See all times for ${d.name}`} onClick={onTimes}><Icon name="arrow" /></button>
    </article>
  );
}
