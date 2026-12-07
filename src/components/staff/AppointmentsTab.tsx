import Link from 'next/link';
import { useRef, useState } from 'react';
import * as Store from '@/lib/store';
import { useStore } from '@/lib/hooks';
import { STATUS, fmtDate, fmtStamp, fmtTime, relDate } from '@/lib/format';
import { staffView } from '@/lib/state';
import type { Appointment, Status } from '@/lib/types';
import { Modal, useConfirm, useModal, type ModalAction } from '../Modal';
import { useShowSlip } from '../Slip';
import SlotPicker, { type SlotValue } from '../SlotPicker';
import { useToast } from '../Toast';
import { SourceBadge, StatusBadge } from '../ui';
import type { StaffCtx } from './StaffPortal';

export default function AppointmentsTab({ me, hid }: StaffCtx) {
  useStore();
  const toast = useToast();
  const { open } = useModal();
  const [view, setView] = staffView.use();
  const docs = Store.doctors(hid, { includeInactive: true });
  const doctorId = view.doctorId && docs.some((d) => d.id === view.doctorId) ? view.doctorId : '';

  const all = Store.appointments((a) => a.hospitalId === hid && a.date === view.date);
  const q = view.q.trim().toLowerCase();
  const rows = all
    .filter((a) => (!doctorId || a.doctorId === doctorId) && (!view.status || a.status === view.status) &&
      (!q || [a.patient.name, a.patient.phone, a.ref].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => a.time.localeCompare(b.time) || (Store.doctor(a.doctorId)?.name || '').localeCompare(Store.doctor(b.doctorId)?.name || ''));
  const n = (f: (a: Appointment) => boolean) => all.filter(f).length;

  const act = (id: string, status: Status) => {
    try {
      Store.setStatus(id, status, me.name);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };
  const details = (id: string) => open(() => <DetailsModal id={id} me={me} hid={hid} />);

  return (
    <>
      <div className="page-head"><div><h2>Appointments</h2><p className="muted" id="ap-date-label">{fmtDate(view.date)}</p></div>
        <Link className="btn btn-primary" href="/staff/walkin">+ Register patient</Link></div>
      <div className="toolbar">
        <div className="date-nav">
          <button className="btn btn-ghost btn-sm" aria-label="Previous day" onClick={() => setView({ date: Store.addDays(view.date, -1) })}>‹</button>
          <input type="date" className="input" id="ap-date" value={view.date} onChange={(e) => e.target.value && setView({ date: e.target.value })} />
          <button className="btn btn-ghost btn-sm" aria-label="Next day" onClick={() => setView({ date: Store.addDays(view.date, 1) })}>›</button>
          <button className="btn btn-ghost btn-sm" id="ap-today" onClick={() => setView({ date: Store.today() })}>Today</button>
        </div>
        <select className="input" id="ap-doc" value={doctorId} onChange={(e) => setView({ doctorId: e.target.value })}>
          <option value="">All doctors</option>
          {docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="input" id="ap-status" value={view.status} onChange={(e) => setView({ status: e.target.value })}>
          <option value="">All statuses</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <input type="search" className="input grow" id="ap-q" placeholder="Search name, phone or reference…" value={view.q} onChange={(e) => setView({ q: e.target.value })} />
      </div>
      <div id="ap-results">
        <div className="stats">
          <div className="stat"><b>{n((a) => a.status !== 'cancelled')}</b><span>Total booked</span></div>
          <div className="stat s-amber"><b>{n((a) => a.status === 'checked-in')}</b><span>Waiting</span></div>
          <div className="stat s-purple"><b>{n((a) => a.status === 'in-consultation')}</b><span>With doctor</span></div>
          <div className="stat s-green"><b>{n((a) => a.status === 'completed')}</b><span>Completed</span></div>
          <div className="stat"><b>{n((a) => a.source !== 'online' && a.status !== 'cancelled')}</b><span>Walk-in / phone</span></div>
          <div className="stat s-gray"><b>{n((a) => a.status === 'cancelled' || a.status === 'no-show')}</b><span>Cancelled / no-show</span></div>
        </div>
        {rows.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Time</th><th>Token</th><th>Patient</th><th>Doctor</th><th>Source</th><th>Status</th><th className="right">Actions</th></tr></thead>
            <tbody>{rows.map((a) => <Row key={a.id} a={a} onAct={act} onDetails={details} />)}</tbody>
          </table></div>
        ) : (
          <div className="empty">No appointments match for {relDate(view.date).toLowerCase()}.</div>
        )}
      </div>
    </>
  );
}

function Row({ a, onAct, onDetails }: { a: Appointment; onAct: (id: string, s: Status) => void; onDetails: (id: string) => void }) {
  const d = Store.doctor(a.doctorId);
  const isToday = a.date === Store.today();
  let primary = null;
  if (a.status === 'booked' && isToday) primary = <button className="btn btn-sm btn-primary" onClick={() => onAct(a.id, 'checked-in')}>Check in</button>;
  else if (a.status === 'checked-in') primary = <button className="btn btn-sm btn-purple" onClick={() => onAct(a.id, 'in-consultation')}>Send to doctor</button>;
  else if (a.status === 'in-consultation') primary = <button className="btn btn-sm btn-green" onClick={() => onAct(a.id, 'completed')}>Complete</button>;
  return (
    <tr className={['cancelled', 'no-show'].includes(a.status) ? 'dim' : ''}>
      <td><b>{fmtTime(a.time)}</b></td>
      <td><span className="token">#{a.token}</span></td>
      <td><b>{a.patient.name}</b><br />
        <small className="muted">{a.patient.phone}{a.patient.age ? ` · ${a.patient.age}y` : ''}{a.patient.gender ? ` · ${a.patient.gender[0]}` : ''} · {a.ref}</small></td>
      <td>{d?.name}<br /><small className="muted">{Store.department(a.departmentId)?.name}</small></td>
      <td><SourceBadge source={a.source} /></td>
      <td><StatusBadge status={a.status} /></td>
      <td className="right nowrap">{primary} <button className="btn btn-sm btn-ghost" onClick={() => onDetails(a.id)}>Details</button></td>
    </tr>
  );
}

function DetailsModal({ id, me, hid }: { id: string } & StaffCtx) {
  useStore();
  const toast = useToast();
  const { open } = useModal();
  const confirm = useConfirm();
  const showSlip = useShowSlip();
  const a = Store.appointment(id);
  if (!a) return null;
  const d = Store.doctor(a.doctorId);
  const isOpen = ['booked', 'checked-in'].includes(a.status);

  const actions: ModalAction[] = [{ label: 'Print slip', cls: 'btn-ghost', onClick: () => { showSlip(Store.appointment(id)); return false; } }];
  if (isOpen) actions.push({ label: 'Reschedule', cls: 'btn-secondary', onClick: () => { open(() => <RescheduleModal id={id} me={me} hid={hid} />); } });
  if (a.status === 'booked' && a.date <= Store.today()) {
    actions.push({ label: 'Mark no-show', cls: 'btn-ghost', onClick: () => { Store.setStatus(id, 'no-show', me.name); } });
  }
  if (isOpen) {
    actions.push({
      label: 'Cancel appointment', cls: 'btn-danger',
      onClick: () => {
        confirm({
          title: 'Cancel this appointment?', message: `${a.patient.name} — ${fmtDate(a.date, 'short')} at ${fmtTime(a.time)}. The slot will be freed.`,
          confirmLabel: 'Cancel appointment', danger: true, withReason: true,
          onConfirm: (reason) => { Store.setStatus(id, 'cancelled', me.name, reason); toast('Appointment cancelled.', 'success'); },
        });
      },
    });
  }

  return (
    <Modal title={`Appointment ${a.ref}`} wide actions={actions}>
      <div className="detail-grid">
        <div><h4>Patient</h4>
          <p><b>{a.patient.name}</b><br />{a.patient.phone}{a.patient.email && <><br />{a.patient.email}</>}<br />
            <span className="muted">{a.patient.age ? `${a.patient.age} years` : 'Age not given'}{a.patient.gender ? ` · ${a.patient.gender}` : ''}</span></p>
          {a.reason && <><h4>Reason for visit</h4><p>{a.reason}</p></>}</div>
        <div><h4>Appointment</h4>
          <p><b>{d?.name}</b> · {Store.department(a.departmentId)?.name}<br />
            {fmtDate(a.date)}<br />{fmtTime(a.time)} · Token <b>#{a.token}</b></p>
          <p><StatusBadge status={a.status} /> <SourceBadge source={a.source} /></p></div>
      </div>
      <h4>History</h4>
      <ul className="history">
        {a.history.slice().reverse().map((x, i) => (
          <li key={i}><span>{fmtStamp(x.at)}</span>{x.action} <small className="muted">by {x.by}</small></li>
        ))}
      </ul>
    </Modal>
  );
}

function RescheduleModal({ id, me, hid }: { id: string } & StaffCtx) {
  const toast = useToast();
  // Keep showing the appointment as it was when the dialog opened.
  const [a] = useState(() => Store.appointment(id));
  const [doctorId, setDoctorId] = useState(a?.doctorId || '');
  const picked = useRef<SlotValue | null>(null);
  if (!a) return null;
  const docs = Store.doctors(hid);

  const save = () => {
    const v = picked.current;
    if (!v || !v.date || !v.time) {
      toast('Choose a time slot first.', 'error');
      return false;
    }
    try {
      Store.reschedule(id, { doctorId: v.doctorId, date: v.date, time: v.time }, me.name);
      toast(`Moved to ${fmtDate(v.date, 'short')} at ${fmtTime(v.time)}.`, 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
      return false;
    }
  };

  return (
    <Modal title={`Reschedule — ${a.patient.name}`} wide actions={[{ label: 'Back', cls: 'btn-ghost' }, { label: 'Save new time', cls: 'btn-primary', onClick: save }]}>
      <p className="muted small">Currently: {Store.doctor(a.doctorId)?.name}, {fmtDate(a.date, 'short')} at {fmtTime(a.time)}</p>
      <label className="field"><span>Doctor</span>
        <select className="input" id="rs-doc" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
          {docs.map((d) => <option key={d.id} value={d.id}>{d.name} — {Store.department(d.departmentId)?.name}</option>)}
        </select>
      </label>
      <div id="rs-picker">
        <SlotPicker doctorId={doctorId} date={a.date} ignoreApptId={a.id} onChange={(v) => (picked.current = v)} />
      </div>
    </Modal>
  );
}
