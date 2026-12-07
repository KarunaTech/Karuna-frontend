import { useRouter } from 'next/router';
import { useState, type FormEvent } from 'react';
import Icon from '@/components/Icon';
import { useStartBooking, type CSSVars } from '@/components/patient/nav';
import { fmtTime, relDate } from '@/lib/format';
import { useStore } from '@/lib/hooks';
import { deptByName, filterOptions, sameName, searchHospitals, type HospitalHit, type HospitalQuery } from '@/lib/search';
import { finder, hospitalFinder } from '@/lib/state';

export default function HospitalsPage() {
  useStore();
  const router = useRouter();
  const startBooking = useStartBooking();
  const [applied, setApplied] = hospitalFinder.use();
  const [draft, setDraft] = useState({ q: applied.q, city: applied.city, dept: applied.dept });
  const { hs, cities, depts } = filterOptions();

  const list = searchHospitals(applied);
  const filtered = applied.q.trim() || applied.city || applied.dept;

  // Like the doctor search, results change only when Search is pressed.
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setApplied(draft);
  };
  const clear = () => {
    const empty = { q: '', city: '', dept: '' };
    setDraft(empty);
    setApplied(empty);
  };
  const book = (hospitalId: string) =>
    startBooking({ hospitalId, deptId: (applied.dept && deptByName(hospitalId, applied.dept)?.id) || '', step: 2 });
  const seeDoctors = (x: HospitalHit) => {
    finder.set({ q: x.h.name, city: '', dept: applied.dept, when: '' });
    router.push('/doctors');
  };

  return (
    <section className="container narrow-top hosp-page">
      <div className="section-head"><div><span className="kicker">Our network</span><h2>Find a <em className="serif">hospital</em></h2>
        <p className="muted">Search our partner hospitals by name, city, address or the care you need.</p></div></div>
      <div className="finder-card">
        <form className="finder-bar hosp-bar" role="search" id="hfinder" autoComplete="off" aria-label="Find a hospital" onSubmit={onSubmit}>
          <label className="fb-field fb-q"><span>Hospital, city or treatment</span>
            <span className="fb-input"><Icon name="search" />
              <input type="search" id="h-q2" value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} placeholder="e.g. Riverside, children, heart" />
            </span>
          </label>
          <label className="fb-field"><span>Location</span>
            <select id="h-city" value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })}>
              <option value="">All locations</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="fb-field"><span>Has department</span>
            <select id="h-dept" value={draft.dept} onChange={(e) => setDraft({ ...draft, dept: e.target.value })}>
              <option value="">Any department</option>
              {depts.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <button className="btn btn-primary btn-lg fb-go" type="submit"><Icon name="search" /><span>Search</span></button>
        </form>
      </div>
      <div className="finder-meta">
        <p id="h-count" aria-live="polite">
          {filtered ? (
            <>
              <b>{list.length}</b> of {hs.length} hospitals match{applied.q.trim() ? ` “${applied.q.trim()}”` : ' your filters'}
              {' · '}<button type="button" className="link-btn" onClick={clear}>Clear search</button>
            </>
          ) : <>Showing all <b>{hs.length}</b> partner hospitals</>}
        </p>
        <label className="finder-sort">Sort by{' '}
          <select id="h-sort" value={applied.sort} onChange={(e) => setApplied({ sort: e.target.value as HospitalQuery['sort'] })}>
            <option value="name">Name (A–Z)</option>
            <option value="soon">Soonest free slot</option>
            <option value="doctors">Most doctors</option>
          </select>
        </label>
      </div>
      <div id="h-results">
        {list.length ? (
          <div className="hosp-grid">
            {list.map((x, i) => <HospitalTile key={x.h.id} x={x} i={i} dept={applied.dept} onBook={() => book(x.h.id)} onDoctors={() => seeDoctors(x)} />)}
          </div>
        ) : (
          <div className="empty">No hospitals match your search. Try another name, city or department.<br /><br />
            <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>Clear search</button></div>
        )}
      </div>
    </section>
  );
}

function HospitalTile({ x, i, dept, onBook, onDoctors }: { x: HospitalHit; i: number; dept: string; onBook: () => void; onDoctors: () => void }) {
  const { h, depts, docs, next, openToday } = x;
  return (
    <article className="hosp-tile" style={{ '--i': i } as CSSVars}>
      <div className="ht-head">
        <div className="card-icon"><Icon name="building" /></div>
        <div><h3>{h.name}</h3><span className="ht-city"><Icon name="pin" />{h.city}</span></div>
        <span className={`ht-open ${openToday ? '' : 'closed'}`}>{openToday ? 'Open today' : 'Closed today'}</span>
      </div>
      <p className="icon-line small muted"><Icon name="pin" /><span>{h.address}</span></p>
      <p className="icon-line small muted"><Icon name="phone" /><span>{h.phone}</span></p>
      <div className="chips">
        {depts.map((d) => <span key={d} className={`chip${dept && sameName(d, dept) ? ' hit' : ''}`}>{d}</span>)}
      </div>
      <div className="ht-stats">
        <div><b>{docs.length}</b><span>Doctors</span></div>
        <div><b>{depts.length}</b><span>Departments</span></div>
        <div className="ht-next">
          {next ? <><b>{relDate(next.date)}, {fmtTime(next.time)}</b><span>Next free slot</span></> : <><b>—</b><span>No free slots soon</span></>}
        </div>
      </div>
      <div className="ht-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={onBook}>Book here</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDoctors}>See doctors</button>
      </div>
    </article>
  );
}
