import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import Art from '@/components/Art';
import HospitalCard from '@/components/patient/HospitalCard';
import { Slip } from '@/components/Slip';
import SlotPicker from '@/components/SlotPicker';
import { useToast } from '@/components/Toast';
import { Avatar, Roll } from '@/components/ui';
import { fmtDate, fmtDays, fmtSessions, fmtTime, formData, relDate } from '@/lib/format';
import { useStore } from '@/lib/hooks';
import { deptByName, hospitalsFor } from '@/lib/search';
import { booking, type BookingState } from '@/lib/state';
import * as Store from '@/lib/store';

const STEPS = ['Hospital', 'Doctor', 'Date & time', 'Your details', 'Confirmed'];

type Go = (step: number, patch?: Partial<BookingState>) => void;

export default function BookPage() {
  useStore();
  const [bk] = booking.use();

  // Data may have changed in another tab; step back if a selection disappeared.
  let step = bk.step;
  if (step > 1 && !Store.hospital(bk.hospitalId)) step = 1;
  else if (step > 2 && !Store.doctor(bk.doctorId)) step = 2;
  useEffect(() => {
    if (step === bk.step) return;
    if (step === 1) booking.reset();
    else booking.set({ step });
  }, [step, bk.step]);

  const go: Go = (next, patch = {}) => {
    booking.set({ ...patch, step: next });
    window.scrollTo(0, 0);
  };

  return (
    <section className="container narrow-top">
      <ol className="stepper">
        {STEPS.map((s, i) => (
          <li key={s} className={`${i + 1 < step ? 'done' : ''} ${i + 1 === step ? 'current' : ''}`}>
            <span>{i + 1 < step ? '✓' : i + 1}</span><em>{s}</em>
          </li>
        ))}
      </ol>
      <div id="bk-body">
        {step === 1 && <StepHospital bk={bk} go={go} />}
        {step === 2 && <StepDoctor bk={bk} go={go} />}
        {step === 3 && <StepSlot bk={bk} go={go} />}
        {step === 4 && <StepDetails bk={bk} go={go} />}
        {step === 5 && <StepDone bk={bk} go={go} />}
      </div>
    </section>
  );
}

interface StepProps {
  bk: BookingState;
  go: Go;
}

function StepHospital({ bk, go }: StepProps) {
  const [q, setQ] = useState('');
  const cn = bk.concern;
  const needle = q.trim().toLowerCase();
  const hs = (cn ? hospitalsFor(cn.dept) : Store.hospitals()).filter((h) => {
    const hay = [h.name, h.city, h.address, ...Store.departments(h.id).map((d) => d.name)].join(' ').toLowerCase();
    return hay.includes(needle);
  });

  const select = (id: string) =>
    go(2, { hospitalId: id, deptId: (cn && deptByName(id, cn.dept)?.id) || '', doctorId: null });

  return (
    <>
      <div className="section-head"><h2>Choose a <em className="serif">hospital</em></h2>
        <input type="search" id="h-q" className="input search" placeholder="Search by hospital, city or department…" aria-label="Search hospitals"
          value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {cn && (
        <div className="filter-banner"><span className="fb-art"><Art name={cn.key} /></span>
          <div><b>{cn.title}</b><span>Showing hospitals with a <b>{cn.dept}</b> department</span></div>
          <button type="button" className="btn btn-ghost btn-sm" id="clear-concern" onClick={() => go(1, { concern: null })}>Show all hospitals</button></div>
      )}
      <div id="h-list" className="grid cards">
        {hs.length ? hs.map((h) => <HospitalCard key={h.id} h={h} onSelect={select} />) : <div className="empty">No hospitals match your search.</div>}
      </div>
    </>
  );
}

function StepDoctor({ bk, go }: StepProps) {
  const h = Store.hospital(bk.hospitalId)!;
  const depts = Store.departments(h.id);
  const docs = Store.doctors(h.id, { departmentId: bk.deptId });
  return (
    <>
      <div className="section-head">
        <div><button className="btn btn-ghost btn-sm" onClick={() => go(1)}>← Change hospital</button><h2>{h.name}</h2><p className="muted">Choose a department and doctor</p></div>
      </div>
      <div className="chips chips-filter" id="dept-chips">
        <button type="button" className={`chip ${!bk.deptId ? 'active' : ''}`} onClick={() => booking.set({ deptId: '' })}>All departments</button>
        {depts.map((d) => (
          <button key={d.id} type="button" className={`chip ${bk.deptId === d.id ? 'active' : ''}`} onClick={() => booking.set({ deptId: d.id })}>{d.name}</button>
        ))}
      </div>
      <div className="grid cards" id="doc-list">
        {docs.length ? docs.map((d) => {
          const next = Store.nextAvailable(d.id);
          return (
            <button key={d.id} type="button" className="card card-click doc-card" disabled={!next}
              onClick={() => go(3, { doctorId: d.id, date: null, time: null })}>
              <div className="doc-top"><Avatar name={d.name} />
                <div><h3>{d.name}</h3><p className="muted small">{d.qualification}</p><span className="chip">{Store.department(d.departmentId)?.name}</span></div></div>
              <p className="small"><b>Days:</b> {fmtDays(d.days)}<br /><b>Hours:</b> {fmtSessions(d.sessions)}</p>
              <div className="card-foot">
                {next
                  ? <><span className="ok">Next free: {relDate(next.date)}, {fmtTime(next.time)}</span><span className="link">Choose →</span></>
                  : <span className="warn">Fully booked for the next 2 weeks</span>}
              </div>
            </button>
          );
        }) : <div className="empty">No doctors in this department yet.</div>}
      </div>
    </>
  );
}

function DoctorSummary({ bk, step }: { bk: BookingState; step: number }) {
  const d = Store.doctor(bk.doctorId)!;
  const h = Store.hospital(bk.hospitalId)!;
  return (
    <div className="summary">
      <Avatar name={d.name} />
      <div><b>{d.name}</b><br /><span className="muted small">{Store.department(d.departmentId)?.name} · {h.name}</span></div>
      {bk.date && bk.time && step >= 4 && <div className="summary-when"><b>{fmtDate(bk.date, 'short')}</b><br />{fmtTime(bk.time)}</div>}
    </div>
  );
}

function StepSlot({ bk, go }: StepProps) {
  return (
    <>
      <div className="section-head"><div><button className="btn btn-ghost btn-sm" onClick={() => go(2)}>← Change doctor</button><h2>Pick a <em className="serif">date &amp; time</em></h2></div></div>
      <div className="panel">
        <DoctorSummary bk={bk} step={3} />
        <div id="picker">
          <SlotPicker doctorId={bk.doctorId!} date={bk.date} time={bk.time} onChange={(v) => booking.set({ date: v.date, time: v.time })} />
        </div>
      </div>
      <div className="wizard-foot">
        <button className="btn btn-primary btn-lg" id="to-details" disabled={!bk.time} onClick={() => go(4)}><Roll>Continue</Roll></button>
      </div>
    </>
  );
}

function StepDetails({ bk, go }: StepProps) {
  const toast = useToast();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = formData(e.currentTarget);
    try {
      const last = Store.createAppointment({
        doctorId: bk.doctorId!, date: bk.date!, time: bk.time!, source: 'online',
        patient: { name: f.name, phone: f.phone, age: f.age, gender: f.gender, email: f.email }, reason: f.reason,
      });
      go(5, { last });
    } catch (err) {
      const msg = (err as Error).message;
      toast(msg, 'error');
      if (/slot|passed|available/i.test(msg)) go(3);
    }
  };
  return (
    <>
      <div className="section-head"><div><button className="btn btn-ghost btn-sm" onClick={() => go(3)}>← Change time</button><h2>Your <em className="serif">details</em></h2></div></div>
      <div className="panel"><DoctorSummary bk={bk} step={4} /></div>
      <form className="panel" id="pt-form" noValidate onSubmit={onSubmit}>
        <div className="form-grid">
          <label className="field"><span>Full name *</span><input className="input" name="name" required maxLength={80} autoComplete="name" /></label>
          <label className="field"><span>Mobile number *</span><input className="input" name="phone" type="tel" required maxLength={20} autoComplete="tel" placeholder="Used to find or cancel your booking" /></label>
          <label className="field"><span>Age</span><input className="input" name="age" type="number" min={0} max={120} /></label>
          <label className="field"><span>Gender</span>
            <select className="input" name="gender" defaultValue=""><option value="">Prefer not to say</option><option>Female</option><option>Male</option><option>Other</option></select></label>
          <label className="field span-2"><span>Email</span><input className="input" name="email" type="email" maxLength={100} autoComplete="email" /></label>
          <label className="field span-2"><span>Reason for visit</span><textarea className="input" name="reason" rows={3} maxLength={300} placeholder="Briefly describe your symptoms or the purpose of the visit" /></label>
        </div>
        <div className="wizard-foot"><button className="btn btn-primary btn-lg" type="submit"><Roll>Confirm booking</Roll></button></div>
      </form>
    </>
  );
}

function StepDone({ bk, go }: StepProps) {
  const a = bk.last && Store.appointment(bk.last.id);
  useEffect(() => {
    if (!a) go(1);
  });
  if (!a) return null;
  return (
    <>
      <div className="confirm-head"><div className="tick">✓</div><h2>Your appointment is <em className="serif">booked</em></h2>
        <p className="muted">Keep your booking reference. You&apos;ll need it with your phone number to view or cancel the booking.</p></div>
      <div className="panel slip-wrap"><Slip appt={a} /></div>
      <div className="wizard-foot center">
        <button className="btn btn-ghost" id="print" onClick={() => window.print()}>Print / save as PDF</button>
        <Link className="btn btn-ghost" href="/my-appointments">View my bookings</Link>
        <button className="btn btn-primary" id="again" onClick={() => {
          booking.reset();
          window.scrollTo(0, 0);
        }}>Book another</button>
      </div>
    </>
  );
}
