import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import Art from '@/components/Art';
import Icon, { type IconName } from '@/components/Icon';
import DoctorFinder, { type DoctorFinderHandle } from '@/components/patient/DoctorFinder';
import HospitalCard from '@/components/patient/HospitalCard';
import NextSlotsDeck from '@/components/patient/NextSlotsDeck';
import { useStartBooking, type CSSVars } from '@/components/patient/nav';
import { CountUp, Roll } from '@/components/ui';
import { useStore } from '@/lib/hooks';
import { CONCERNS, deptByName, hospitalsFor, nextOpenSlots } from '@/lib/search';
import * as Store from '@/lib/store';

export default function Home() {
  useStore();
  const startBooking = useStartBooking();
  const finder = useRef<DoctorFinderHandle>(null);
  const [heroQ, setHeroQ] = useState('');

  const hs = Store.hospitals();
  const docs = hs.flatMap((h) => Store.doctors(h.id));
  const deptCount = hs.reduce((n, h) => n + Store.departments(h.id).length, 0);
  const t = Store.today();
  const openToday = docs.reduce((n, d) => n + Store.slots(d.id, t).filter((s) => s.available).length, 0);
  const nexts = nextOpenSlots(docs);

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
            <span className="eyebrow reveal"><span className="live-dot" />Booking open at {hs.length} hospitals</span>
            <h1 className="reveal">See the right doctor, <em className="serif">without the wait</em></h1>
            <p className="lead reveal">Book online at any of our partner hospitals in a few clicks, or walk in and our front desk will give you the next free slot.</p>
            <form className="hero-search reveal" role="search" id="hero-search" autoComplete="off" onSubmit={onHeroSearch}>
              <Icon name="search" />
              <input type="search" aria-label="Search doctors" placeholder="Doctor, speciality or symptom" value={heroQ} onChange={(e) => setHeroQ(e.target.value)} />
              <button className="btn btn-primary btn-sm" type="submit">Search</button>
            </form>
            <ul className="ticks reveal">
              <li><Icon name="check" />Book in 2 minutes</li>
              <li><Icon name="check" />No queue at the desk</li>
              <li><Icon name="check" />Instant token number</li>
            </ul>
            <div className="hero-actions reveal">
              <Link className="btn btn-primary btn-lg" href="/book"><Roll>Book an appointment</Roll></Link>
              <Link className="btn btn-outline btn-lg" href="/my-appointments">Find my booking</Link>
            </div>
            <p className="emergency reveal">
              <Icon name="alert" />
              <span><b>Medical emergency?</b> Don&apos;t book online — call your local emergency number or go to the nearest emergency department.</span>
            </p>
          </div>

          <div className="hero-visual reveal">
            <NextSlotsDeck
              nexts={nexts}
              onBook={(n) => {
                const d = Store.doctor(n.doctorId)!;
                startBooking({ hospitalId: d.hospitalId, deptId: '', doctorId: d.id, date: n.date, time: n.time, step: 4 });
              }}
              footer={
                <div className="float-card fc-2 stats-card" aria-label="Our network">
                  <div><CountUp value={hs.length} /><span>Hospitals</span></div>
                  <div><CountUp value={deptCount} /><span>Departments</span></div>
                  <div><CountUp value={docs.length} /><span>Doctors</span></div>
                </div>
              }
            />
            <div className="float-card fc-1"><Icon name="pulse" /><div><CountUp value={openToday} /><span>slots open today</span></div></div>
          </div>
        </div>
      </section>

      <DoctorFinder ref={finder} />

      <Concerns />

      <section className="section-cream">
        <div className="container section">
          <div className="section-title reveal"><span className="kicker">Our network</span><h2>Trusted hospitals, <em className="serif">close to home</em></h2></div>
          <div className="grid cards" id="home-hospitals">
            {hs.length
              ? hs.map((h) => <HospitalCard key={h.id} h={h} cta="Book here" onSelect={(id) => startBooking({ hospitalId: id, step: 2 })} />)
              : <div className="empty">No hospitals yet.</div>}
          </div>
          <div className="finder-more"><Link className="btn btn-outline" href="/hospitals"><Roll>View all hospitals</Roll></Link></div>
        </div>
      </section>

      <HowItWorks />

      <section className="container section">
        <div className="cta-band reveal">
          <div><h2>Hospital staff?</h2><p>Register walk-in patients, allocate times and run the live queue for your hospital.</p></div>
          <Link className="btn btn-light btn-lg" href="/staff"><Roll>Staff sign in</Roll></Link>
        </div>
      </section>
    </>
  );
}

/* ---------------- book by symptom ---------------- */
function Concerns() {
  const startBooking = useStartBooking();
  const [showAll, setShowAll] = useState(false);
  const list = CONCERNS.filter((c) => hospitalsFor(c.dept).length);
  if (!list.length) return null;
  const SHOWN = 6;

  const choose = (key: string) => {
    const concern = CONCERNS.find((x) => x.key === key)!;
    const hs = hospitalsFor(concern.dept);
    if (hs.length === 1) {
      // Only one choice: skip straight to its doctors.
      startBooking({ concern, hospitalId: hs[0].id, deptId: deptByName(hs[0].id, concern.dept)!.id, step: 2 });
    } else {
      startBooking({ concern });
    }
  };

  const label = showAll ? 'Show fewer' : 'View all specialities';
  return (
    <section className="container section concerns">
      <div className="concerns-head reveal">
        <div><span className="kicker">Book by symptom</span>
          <h2>Find the right specialist for <em className="serif">your concern</em></h2>
          <p className="muted">Choose what&apos;s bothering you and we&apos;ll show the hospitals and doctors who can help.</p></div>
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
            <span className="concern-title">{c.title}</span>
            <span className="concern-cta">Consult now <Icon name="arrow" /></span>
            <span className="sr-only"> — {c.dept}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---------------- how it works ---------------- */
const HIW_STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'search', title: 'Find your doctor', text: 'Search by name, speciality, symptom or city and compare hospitals near you.' },
  { icon: 'calendar', title: 'Pick a time', text: "See each doctor's real availability for the next two weeks and choose a free slot." },
  { icon: 'ticket', title: 'Get your token', text: 'Your booking reference and token number arrive instantly, ready to show on the day.' },
  { icon: 'stethoscope', title: 'Arrive and be seen', text: 'Check in at the front desk and follow the live queue until the doctor calls you.' },
];

function HowItWorks() {
  return (
    <section className="hiw" aria-labelledby="hiw-title">
      <div className="container">
        <div className="hiw-top">
          <div className="reveal">
            <span className="kicker">How it works</span>
            <h2 id="hiw-title">From search <span className="nowrap">to <em className="serif">check&#8209;in</em></span></h2>
          </div>
          <div className="hiw-intro reveal">
            <p>Four simple steps, the same at every partner hospital. Book in minutes and arrive knowing exactly when you&apos;ll be seen.</p>
            <Link className="btn btn-primary btn-lg hiw-btn" href="/book">Book an appointment <Icon name="arrow" /></Link>
          </div>
        </div>
        <div className="hiw-body">
          <div className="hiw-art reveal" aria-hidden="true"><Art name="journey" /></div>
          <ol className="hiw-grid">
            {HIW_STEPS.map((st, i) => (
              <li key={st.title} className="hiw-step reveal" style={{ '--d': `${i * 110}ms` } as CSSVars}>
                <span className="hiw-icon"><Icon name={st.icon} /></span>
                <h3><span className="hiw-no">0{i + 1}</span>{st.title}</h3>
                <p>{st.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
