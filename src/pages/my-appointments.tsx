import { useState, type FormEvent } from 'react';
import { useConfirm } from '@/components/Modal';
import { useShowSlip } from '@/components/Slip';
import { useToast } from '@/components/Toast';
import { StatusBadge } from '@/components/ui';
import { fmtTime, relDate } from '@/lib/format';
import { useStore } from '@/lib/hooks';
import { lookup } from '@/lib/state';
import * as Store from '@/lib/store';
import type { Appointment } from '@/lib/types';

export default function MyAppointmentsPage() {
  useStore();
  const [applied, setApplied] = lookup.use();
  const [phone, setPhone] = useState(applied.phone);
  const [ref, setRef] = useState(applied.ref);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setApplied({ phone, ref });
  };

  return (
    <section className="container narrow-top">
      <div className="section-head"><div><h2>My <em className="serif">appointments</em></h2>
        <p className="muted">Enter the mobile number you booked with. Add your booking reference to see just one booking.</p></div></div>
      <form className="panel lookup" id="lk-form" onSubmit={onSubmit}>
        <label className="field"><span>Mobile number *</span><input className="input" name="phone" type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="field"><span>Booking reference</span><input className="input" name="ref" placeholder="e.g. RCH-AB12CD" value={ref} onChange={(e) => setRef(e.target.value)} /></label>
        <button className="btn btn-primary" type="submit">Find</button>
      </form>
      <div id="lk-results">{applied.phone && <Results phone={applied.phone} bookingRef={applied.ref} />}</div>
    </section>
  );
}

function Results({ phone, bookingRef }: { phone: string; bookingRef: string }) {
  const toast = useToast();
  const confirm = useConfirm();
  const showSlip = useShowSlip();

  if (Store.normPhone(phone).length < 7) {
    return <div className="empty">Please enter the mobile number you used when booking.</div>;
  }
  const list = Store.findByPhone(phone, bookingRef);
  if (!list.length) return <div className="empty">No appointments found for these details.</div>;

  const t = Store.today();
  const upcoming = list.filter((a) => a.date >= t && ['booked', 'checked-in', 'in-consultation'].includes(a.status)).reverse();
  const past = list.filter((a) => !upcoming.includes(a));

  const cancel = (id: string) => confirm({
    title: 'Cancel appointment?',
    message: 'Your time slot will be released for other patients. This cannot be undone.',
    confirmLabel: 'Yes, cancel it',
    danger: true,
    onConfirm: () => {
      Store.cancelByPatient(id, phone);
      toast('Appointment cancelled.', 'success');
    },
  });

  const card = (a: Appointment) => {
    const h = Store.hospital(a.hospitalId);
    const d = Store.doctor(a.doctorId);
    return (
      <div className="appt-card" key={a.id}>
        <div className="appt-when"><b>{relDate(a.date)}</b><span>{fmtTime(a.time)}</span><small>Token #{a.token}</small></div>
        <div className="appt-info"><b>{d?.name}</b> · {Store.department(a.departmentId)?.name}<br />
          <span className="muted small">{h?.name} · Ref <b>{a.ref}</b> · {a.patient.name}</span></div>
        <div className="appt-actions">
          <StatusBadge status={a.status} />
          <button className="btn btn-ghost btn-sm" onClick={() => showSlip(Store.appointment(a.id))}>Slip</button>
          {a.status === 'booked' && <button className="btn btn-danger-ghost btn-sm" onClick={() => cancel(a.id)}>Cancel</button>}
        </div>
      </div>
    );
  };

  return (
    <>
      <h3 className="list-title">Upcoming ({upcoming.length})</h3>
      {upcoming.length ? upcoming.map(card) : <div className="empty small">No upcoming appointments.</div>}
      {past.length > 0 && (
        <>
          <h3 className="list-title">Past &amp; cancelled ({past.length})</h3>
          {past.map(card)}
        </>
      )}
    </>
  );
}
