import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import Art from '@/components/Art';
import Icon, { type IconName } from '@/components/Icon';
import DoctorFinder, { type DoctorFinderHandle } from '@/components/patient/DoctorFinder';
import HospitalCard from '@/components/patient/HospitalCard';
import NextSlotsDeck from '@/components/patient/NextSlotsDeck';
import { paramsFor, useStartBooking, type CSSVars } from '@/components/patient/nav';
import { CountUp, Roll } from '@/components/ui';
import { t, type MessageKey } from '@/i18n';
import { now } from '@/lib/clock';
import { CONCERNS, countByHospital, deptMatches, nextOpenPicks, useCatalog, useDoctorHits } from '@/lib/directory';
import { nptDate, nptToday } from '@/lib/time';

export default function Home() {
  const startBooking = useStartBooking();
  const finder = useRef<DoctorFinderHandle>(null);
  const [heroQ, setHeroQ] = useState('');
  const catalog = useCatalog();
  const { hits } = useDoctorHits({}, catalog);

  const hs = catalog.hospitals;
  const today = nptToday(now());
  const doctorCount = new Set(hits.map((h) => h.profile.id)).size;
  const openToday = new Set(hits.filter((h) => h.nextAvailable && nptDate(h.nextAvailable) === today).map((h) => h.profile.id)).size;
  const nexts = nextOpenPicks(hits);
  const perHospital = countByHospital(hits);

  // Compact search in the landing section (shown on phones): runs the same search and jumps to the results.
  const onHeroSearch = (e: FormEvent) => {
    e.preventDefault();
    finder.current?.searchFor(heroQ);
  };

  return (
    <>
      <section className="hero">
        <svg className="ecg" viewBox="0 0 1200 160" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 100 H380 l18 -26 l16 52 l22 -96 l24 112 l18 -42 H760 l14 -18 l14 30 l12 -12 H1200" />
        </svg>
        <div className="container hero-inner">
          <div className="hero-copy">
            <span className="eyebrow reveal"><span className="live-dot" />{t('home.eyebrow', { n: hs.length })}</span>
            <h1 className="reveal">{t('home.titleA')} <em className="serif">{t('home.titleB')}</em></h1>
            <p className="lead reveal">{t('home.lead')}</p>
            <form className="hero-search reveal" role="search" id="hero-search" autoComplete="off" onSubmit={onHeroSearch}>
              <Icon name="search" />
              <input type="search" aria-label={t('home.searchLabel')} placeholder={t('finder.queryLabel')} value={heroQ} onChange={(e) => setHeroQ(e.target.value)} />
              <button className="btn btn-primary btn-sm" type="submit">{t('finder.search')}</button>
            </form>
            <ul className="ticks reveal">
              <li><Icon name="check" />{t('home.tick1')}</li>
              <li><Icon name="check" />{t('home.tick2')}</li>
              <li><Icon name="check" />{t('home.tick3')}</li>
            </ul>
            <div className="hero-actions reveal">
              <Link className="btn btn-primary btn-lg" href="/book"><Roll>{t('nav.book')}</Roll></Link>
              <Link className="btn btn-outline btn-lg" href="/patient">{t('home.findBooking')}</Link>
            </div>
            <p className="emergency reveal">
              <Icon name="alert" />
              <span><b>{t('home.emergencyA')}</b> {t('home.emergencyB')}</span>
            </p>
          </div>

          <div className="hero-visual reveal">
            <NextSlotsDeck
              nexts={nexts}
              onBook={(n) => startBooking(paramsFor(n, n.nextAvailable))}
              footer={
                <div className="float-card fc-2 stats-card" aria-label={t('home.network')}>
                  <div><CountUp value={hs.length} /><span>{t('home.statHospitals')}</span></div>
                  <div><CountUp value={catalog.departments.length} /><span>{t('home.statDepartments')}</span></div>
                  <div><CountUp value={doctorCount} /><span>{t('home.statDoctors')}</span></div>
                </div>
              }
            />
            <div className="float-card fc-1"><Icon name="pulse" /><div><CountUp value={openToday} /><span>{t('home.openToday')}</span></div></div>
          </div>
        </div>
      </section>

      <DoctorFinder ref={finder} />

      <Concerns hits={hits} depts={catalog.departments} />

      <section className="section-cream">
        <div className="container section">
          <div className="section-title reveal"><span className="kicker">{t('home.network')}</span><h2>{t('home.trustedA')} <em className="serif">{t('home.trustedB')}</em></h2></div>
          <div className="grid cards" id="home-hospitals">
            {hs.length
              ? hs.map((h) => <HospitalCard key={h.id} h={h} depts={catalog.departmentsOf(h.id)} doctors={perHospital.get(h.id) ?? 0} cta={t('hospital.bookHere')} onSelect={(id) => startBooking({ hospital: id, step: 2 })} />)
              : <div className="empty">{t('home.noHospitals')}</div>}
          </div>
          <div className="finder-more"><Link className="btn btn-outline" href="/hospitals"><Roll>{t('home.viewHospitals')}</Roll></Link></div>
        </div>
      </section>

      <HowItWorks />

      <PartnerTeaser />

    </>
  );
}

/* ---------------- book by symptom ---------------- */
function Concerns({ hits, depts }: { hits: ReturnType<typeof useDoctorHits>['hits']; depts: ReturnType<typeof useCatalog>['departments'] }) {
  const startBooking = useStartBooking();
  const [showAll, setShowAll] = useState(false);
  // A concern is offered when some department of that name has a bookable doctor.
  const placesFor = (deptName: string) => {
    const ids = new Set(hits.map((h) => h.assignment.departmentId));
    return depts.filter((d) => deptMatches(d.name, deptName) && ids.has(d.id));
  };
  const list = CONCERNS.filter((c) => placesFor(c.dept).length);
  if (!list.length) return null;
  const SHOWN = 6;

  const choose = (key: string) => {
    const concern = CONCERNS.find((x) => x.key === key)!;
    const places = placesFor(concern.dept);
    const hospitals = [...new Set(places.map((d) => d.hospitalId))];
    if (hospitals.length === 1) {
      // Only one choice: skip straight to its doctors.
      startBooking({ concern: concern.key, hospital: hospitals[0], dept: places[0].id, step: 2 });
    } else {
      startBooking({ concern: concern.key, step: 1 });
    }
  };

  const label = showAll ? t('home.showFewer') : t('home.viewSpecialities');
  return (
    <section className="container section concerns">
      <div className="concerns-head reveal">
        <div><span className="kicker">{t('home.concernKicker')}</span>
          <h2>{t('home.concernTitleA')} <em className="serif">{t('home.concernTitleB')}</em></h2>
          <p className="muted">{t('home.concernText')}</p></div>
        {list.length > SHOWN && (
          <button type="button" className="btn btn-outline" id="concerns-more" aria-expanded={showAll} aria-controls="concerns" onClick={() => setShowAll(!showAll)}>
            <Roll>{label}</Roll>
          </button>
        )}
      </div>
      <div className={`concerns-grid${showAll ? ' show-all' : ''}`} id="concerns">
        {list.map((c, i) => (
          <button key={c.key} type="button" className={`concern${i >= SHOWN ? ' is-extra' : ''}`} onClick={() => choose(c.key)}>
            <span className="concern-art"><Art name={c.key} /></span>
            <span className="concern-title">{t(c.title)}</span>
            <span className="concern-cta">{t('home.consultNow')} <Icon name="arrow" /></span>
            <span className="sr-only"> — {c.dept}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---------------- how it works ---------------- */
const HIW_STEPS: { icon: IconName; title: MessageKey; text: MessageKey }[] = [
  { icon: 'search', title: 'hiw.1.title', text: 'hiw.1.text' },
  { icon: 'calendar', title: 'hiw.2.title', text: 'hiw.2.text' },
  { icon: 'ticket', title: 'hiw.3.title', text: 'hiw.3.text' },
  { icon: 'stethoscope', title: 'hiw.4.title', text: 'hiw.4.text' },
];

function HowItWorks() {
  return (
    <section className="hiw" aria-labelledby="hiw-title">
      <div className="container">
        <div className="hiw-top">
          <div className="reveal">
            <span className="kicker">{t('hiw.kicker')}</span>
            <h2 id="hiw-title">{t('hiw.titleA')} <span className="nowrap">{t('hiw.titleB')} <em className="serif">{t('hiw.titleC')}</em></span></h2>
          </div>
          <div className="hiw-intro reveal">
            <p>{t('hiw.intro')}</p>
            <Link className="btn btn-primary btn-lg hiw-btn" href="/book">{t('nav.book')} <Icon name="arrow" /></Link>
          </div>
        </div>
        <div className="hiw-body">
          <div className="hiw-art reveal" aria-hidden="true"><Art name="journey" /></div>
          <ol className="hiw-grid">
            {HIW_STEPS.map((st, i) => (
              <li key={st.title} className="hiw-step reveal" style={{ '--d': `${i * 110}ms` } as CSSVars}>
                <span className="hiw-icon"><Icon name={st.icon} /></span>
                <h3><span className="hiw-no">0{i + 1}</span>{t(st.title)}</h3>
                <p>{t(st.text)}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ---------------- for hospitals: partner onboarding teaser ---------------- */
const PARTNER_STEPS = [1, 2, 3, 4] as const;

function PartnerTeaser() {
  return (
    <section className="container section" aria-labelledby="home-partner-title">
      <div className="home-partner reveal" id="home-partner">
        <div>
          <span className="kicker">{t('home.partnerKicker')}</span>
          <h2 id="home-partner-title">{t('home.partnerTitleA')} <em className="serif">{t('home.partnerTitleB')}</em></h2>
          <p>{t('home.partnerText')}</p>
          <div className="hero-actions">
            <Link className="btn btn-primary btn-lg" href="/partner#apply" id="home-partner-cta"><Roll>{t('home.partnerCta')}</Roll></Link>
            <Link className="btn btn-outline btn-lg" href="/partner#steps">{t('home.partnerHow')}</Link>
          </div>
        </div>
        <ol aria-label={t('partner.steps.kicker')}>
          {PARTNER_STEPS.map((n) => (
            <li key={n}><span className="hiw-no">0{n}</span><div>{t(`partner.step${n}.title`)}<small>{t(`partner.step${n}.text`)}</small></div></li>
          ))}
        </ol>
      </div>
    </section>
  );
}
