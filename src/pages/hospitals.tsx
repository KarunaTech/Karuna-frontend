import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import Icon from '@/components/Icon';
import { useStartBooking, type CSSVars } from '@/components/patient/nav';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { deptMatches, expandQuery, useCatalog, useDoctorHits, type DoctorHit } from '@/lib/directory';
import { relDay } from '@/lib/patient';
import { nptDate, nptTime, nptToday } from '@/lib/time';
import type { DepartmentDto, HospitalDto } from '@/dto';
import { formatAddress } from '@/lib/address';

interface HospitalQuery {
  q: string;
  city: string;
  dept: string;
  sort: 'name' | 'soon' | 'doctors';
}

interface HospitalHit {
  h: HospitalDto;
  depts: DepartmentDto[];
  docs: DoctorHit[];
  next?: string;
  openToday: boolean;
}

export default function HospitalsPage() {
  const startBooking = useStartBooking();
  const catalog = useCatalog();
  const { hits } = useDoctorHits({}, catalog);
  const [applied, setApplied] = useState<HospitalQuery>({ q: '', city: '', dept: '', sort: 'name' });
  const [draft, setDraft] = useState({ q: '', city: '', dept: '' });
  const today = nptToday(now());

  const cities = useMemo(() => [...new Set(catalog.hospitals.map((h) => h.address.city).filter(Boolean))].sort(), [catalog.hospitals]);
  const deptNames = useMemo(() => [...new Set(catalog.departments.map((d) => d.name))].sort(), [catalog.departments]);

  const list = useMemo(() => {
    const tokens = expandQuery(applied.q).toLowerCase().split(/\s+/).filter(Boolean);
    const index: HospitalHit[] = catalog.hospitals.map((h) => {
      const docs = hits.filter((x) => x.assignment.hospitalId === h.id);
      const nexts = docs.map((d) => d.nextAvailable).filter((x): x is string => !!x).sort();
      return {
        h, docs, depts: catalog.departmentsOf(h.id), next: nexts[0],
        openToday: nexts.some((n) => nptDate(n) === today),
      };
    });
    const key = (x: HospitalHit) => x.next ?? '9999';
    return index
      .filter((x) => {
        const hay = [x.h.name, formatAddress(x.h.address), ...x.depts.map((d) => d.name)].join(' ').toLowerCase();
        return (!applied.city || x.h.address.city === applied.city)
          && (!applied.dept || x.depts.some((d) => deptMatches(d.name, applied.dept)))
          && tokens.every((tok) => hay.includes(tok));
      })
      .sort((a, b) =>
        applied.sort === 'doctors' ? b.docs.length - a.docs.length || a.h.name.localeCompare(b.h.name)
          : applied.sort === 'soon' ? key(a).localeCompare(key(b)) || a.h.name.localeCompare(b.h.name)
            : a.h.name.localeCompare(b.h.name));
  }, [catalog, hits, applied, today]);
  const filtered = applied.q.trim() || applied.city || applied.dept;

  // Like the doctor search, results change only when Search is pressed.
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setApplied({ ...applied, ...draft });
  };
  const clear = () => {
    const empty = { q: '', city: '', dept: '' };
    setDraft(empty);
    setApplied({ ...applied, ...empty });
  };

  return (
    <section className="container narrow-top hosp-page">
      <div className="section-head"><div><span className="kicker">{t('home.network')}</span><h2>{t('hospital.findA')} <em className="serif">{t('hospital.findB')}</em></h2>
        <p className="muted">{t('hospital.pageIntro')}</p></div></div>
      <div className="finder-card">
        <form className="finder-bar hosp-bar" role="search" id="hfinder" autoComplete="off" aria-label={t('hospital.find')} onSubmit={onSubmit}>
          <label className="fb-field fb-q"><span>{t('hospital.queryLabel')}</span>
            <span className="fb-input"><Icon name="search" />
              <input type="search" id="h-q2" value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} placeholder={t('hospital.queryHint')} />
            </span>
          </label>
          <label className="fb-field"><span>{t('finder.location')}</span>
            <select id="h-city" value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })}>
              <option value="">{t('finder.allLocations')}</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="fb-field"><span>{t('hospital.hasDept')}</span>
            <select id="h-dept" value={draft.dept} onChange={(e) => setDraft({ ...draft, dept: e.target.value })}>
              <option value="">{t('hospital.anyDept')}</option>
              {deptNames.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <button className="btn btn-primary btn-lg fb-go" type="submit"><Icon name="search" /><span>{t('finder.search')}</span></button>
        </form>
      </div>
      <div className="finder-meta">
        <p id="h-count" aria-live="polite">
          {filtered ? (
            <>
              {t('hospital.matches', { n: list.length, total: catalog.hospitals.length })}
              {' · '}<button type="button" className="link-btn" onClick={clear}>{t('finder.clear')}</button>
            </>
          ) : t('hospital.showingAll', { n: catalog.hospitals.length })}
        </p>
        <label className="finder-sort">{t('finder.sortBy')}{' '}
          <select id="h-sort" value={applied.sort} onChange={(e) => setApplied({ ...applied, sort: e.target.value as HospitalQuery['sort'] })}>
            <option value="name">{t('finder.sortName')}</option>
            <option value="soon">{t('hospital.sortSoon')}</option>
            <option value="doctors">{t('hospital.sortDoctors')}</option>
          </select>
        </label>
      </div>
      <div id="h-results">
        {list.length ? (
          <div className="hosp-grid">
            {list.map((x, i) => (
              <article className="hosp-tile" key={x.h.id} style={{ '--i': i } as CSSVars}>
                <div className="ht-head">
                  <div className="card-icon"><Icon name="building" /></div>
                  <div><h3><Link href={`/hospitals/${x.h.id}`}>{x.h.name}</Link></h3><span className="ht-city"><Icon name="pin" />{x.h.address.city} · {t(`hospitalType.${x.h.type}`)}</span></div>
                  <span className={`ht-open ${x.openToday ? '' : 'closed'}`}>{x.openToday ? t('hospital.openToday') : t('hospital.closedToday')}</span>
                </div>
                <p className="icon-line small muted"><Icon name="pin" /><span>{formatAddress(x.h.address)}</span></p>
                <p className="icon-line small muted"><Icon name="phone" /><span>{x.h.phone}</span></p>
                <div className="chips">
                  {x.depts.map((d) => <span key={d.id} className={`chip${applied.dept && deptMatches(d.name, applied.dept) ? ' hit' : ''}`}>{d.name}</span>)}
                </div>
                <div className="ht-stats">
                  <div><b>{x.docs.length}</b><span>{t('home.statDoctors')}</span></div>
                  <div><b>{x.depts.length}</b><span>{t('home.statDepartments')}</span></div>
                  <div className="ht-next">
                    {x.next ? <><b>{relDay(nptDate(x.next), today)}, {nptTime(x.next)}</b><span>{t('hospital.nextSlot')}</span></> : <><b>—</b><span>{t('hospital.noSlots')}</span></>}
                  </div>
                </div>
                <div className="ht-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => startBooking({
                    hospital: x.h.id,
                    dept: applied.dept ? x.depts.find((d) => deptMatches(d.name, applied.dept))?.id : undefined,
                    step: 2,
                  })}>{t('hospital.bookHere')}</button>
                  <Link className="btn btn-ghost btn-sm" href={`/hospitals/${x.h.id}`}>{t('hospital.seeDoctors')}</Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty">{catalog.ready ? t('hospital.noMatch') : t('common.loading')}<br /><br />
            <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>{t('finder.clear')}</button></div>
        )}
      </div>
    </section>
  );
}
