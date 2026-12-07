/* Departments, doctors, their working hours and leave. */
import { useRef, useState, type FormEvent } from 'react';
import * as Store from '@/lib/store';
import { useStore } from '@/lib/hooks';
import { DAY_SHORT, fmtDate, fmtDays, fmtSessions, parseSessions, relDate, sessionsToText } from '@/lib/format';
import { Modal, useModal } from '../Modal';
import { useToast } from '../Toast';
import type { StaffCtx } from './StaffPortal';

export default function DoctorsTab({ hid }: StaffCtx) {
  useStore();
  const toast = useToast();
  const { open } = useModal();
  const [deptName, setDeptName] = useState('');
  const depts = Store.departments(hid);
  const docs = Store.doctors(hid, { includeInactive: true });

  const addDept = (e: FormEvent) => {
    e.preventDefault();
    try {
      Store.addDepartment(hid, deptName);
      setDeptName('');
      toast('Department added.', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };
  const removeDept = (id: string) => {
    try {
      Store.removeDepartment(id);
      toast('Department removed.');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };
  const editDoctor = (id: string | null) => open(() => <DoctorModal id={id} hid={hid} />);
  const editLeave = (id: string) => open(() => <LeaveModal doctorId={id} />);

  return (
    <>
      <div className="page-head"><div><h2>Doctors &amp; schedules</h2><p className="muted">{Store.hospital(hid)?.name}</p></div>
        <button className="btn btn-primary" id="add-doc" disabled={!depts.length} onClick={() => editDoctor(null)}>+ Add doctor</button></div>
      <div className="panel">
        <h3>Departments</h3>
        <div className="chips">
          {depts.length ? depts.map((d) => (
            <span key={d.id} className="chip chip-x">{d.name} <small>({docs.filter((x) => x.departmentId === d.id).length})</small>
              <button type="button" aria-label={`Remove ${d.name}`} onClick={() => removeDept(d.id)}>✕</button></span>
          )) : <span className="muted">No departments yet.</span>}
        </div>
        <form id="dept-form" className="inline-form" onSubmit={addDept}>
          <input className="input" name="name" placeholder="New department name" maxLength={50} value={deptName} onChange={(e) => setDeptName(e.target.value)} />
          <button className="btn btn-secondary" type="submit">Add department</button>
        </form>
      </div>
      {docs.length ? (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Doctor</th><th>Department</th><th>Days</th><th>Hours</th><th>Slot</th><th>Upcoming leave</th><th>Status</th><th className="right">Actions</th></tr></thead>
          <tbody>
            {docs.map((d) => {
              const lv = Store.leaves(d.id).filter((l) => l.date >= Store.today());
              return (
                <tr key={d.id} className={d.active === false ? 'dim' : ''}>
                  <td><b>{d.name}</b><br /><small className="muted">{d.qualification}</small></td>
                  <td>{Store.department(d.departmentId)?.name}</td>
                  <td>{fmtDays(d.days)}</td>
                  <td className="small">{fmtSessions(d.sessions)}</td>
                  <td>{d.slotMinutes} min</td>
                  <td className="small">{lv.slice(0, 2).map((l) => relDate(l.date)).join(', ') || '—'}{lv.length > 2 ? ` +${lv.length - 2}` : ''}</td>
                  <td>{d.active === false ? <span className="badge b-gray">Inactive</span> : <span className="badge b-green">Active</span>}</td>
                  <td className="right nowrap">
                    <button className="btn btn-sm btn-ghost" onClick={() => editDoctor(d.id)}>Edit</button>{' '}
                    <button className="btn btn-sm btn-ghost" onClick={() => editLeave(d.id)}>Leave</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      ) : <div className="empty">No doctors yet. Add a department, then add doctors.</div>}
    </>
  );
}

const NEW_DOCTOR = {
  name: '', qualification: '', departmentId: '', days: [1, 2, 3, 4, 5],
  sessions: [{ start: '09:00', end: '13:00' }], slotMinutes: 15, active: true,
};

function DoctorModal({ id, hid }: { id: string | null; hid: string }) {
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const [d] = useState(() => (id && Store.doctor(id)) || NEW_DOCTOR);
  const depts = Store.departments(hid);

  const save = () => {
    const f = form.current!;
    const val = (n: string) => (f.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement).value;
    try {
      Store.saveDoctor({
        id, hospitalId: hid, name: val('name'), qualification: val('qualification'), departmentId: val('departmentId'),
        slotMinutes: val('slotMinutes'),
        days: [...f.querySelectorAll<HTMLInputElement>('[name=days]:checked')].map((c) => +c.value),
        sessions: parseSessions(val('sessions')),
        active: (f.elements.namedItem('active') as HTMLInputElement).checked,
      });
      toast(id ? 'Doctor updated.' : 'Doctor added.', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
      return false;
    }
  };

  return (
    <Modal title={id ? `Edit ${d.name}` : 'Add doctor'} wide actions={[{ label: 'Cancel', cls: 'btn-ghost' }, { label: id ? 'Save changes' : 'Add doctor', cls: 'btn-primary', onClick: save }]}>
      <form id="doc-form" className="form-grid" noValidate ref={form} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>Full name *</span><input className="input" name="name" defaultValue={d.name} placeholder="Dr. …" maxLength={80} /></label>
        <label className="field"><span>Qualification</span><input className="input" name="qualification" defaultValue={d.qualification} maxLength={100} /></label>
        <label className="field"><span>Department *</span>
          <select className="input" name="departmentId" defaultValue={d.departmentId || depts[0]?.id}>
            {depts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Slot length</span>
          <select className="input" name="slotMinutes" defaultValue={String(d.slotMinutes)}>
            {[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
          </select>
        </label>
        <div className="field span-2"><span>Working days *</span>
          <div className="day-picks">
            {[1, 2, 3, 4, 5, 6, 0].map((n) => (
              <label key={n}><input type="checkbox" name="days" value={n} defaultChecked={d.days.includes(n)} /><span>{DAY_SHORT[n]}</span></label>
            ))}
          </div>
        </div>
        <label className="field span-2"><span>Working hours * <small className="muted">(24-hour, separate sessions with commas)</small></span>
          <input className="input" name="sessions" defaultValue={sessionsToText(d.sessions)} placeholder="09:00-13:00, 16:00-19:00" /></label>
        <label className="check span-2"><input type="checkbox" name="active" defaultChecked={d.active !== false} /> Accepting appointments</label>
        {id && <p className="small muted span-2">Changing hours does not move existing bookings. Check the appointments list for affected patients.</p>}
      </form>
    </Modal>
  );
}

function LeaveModal({ doctorId }: { doctorId: string }) {
  useStore();
  const toast = useToast();
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const d = Store.doctor(doctorId);
  if (!d) return null;
  const lv = Store.leaves(doctorId).filter((l) => l.date >= Store.today());

  const add = (e: FormEvent) => {
    e.preventDefault();
    try {
      const affected = Store.addLeave(doctorId, date, reason);
      toast(affected ? `Leave added. ${affected} existing appointment(s) that day need rescheduling.` : 'Leave added.', affected ? 'error' : 'success');
      setDate('');
      setReason('');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <Modal title={`Leave — ${d.name}`} actions={[{ label: 'Done', cls: 'btn-primary' }]}>
      <form id="lv-form" className="inline-form" onSubmit={add}>
        <input className="input" type="date" name="date" min={Store.today()} required value={date} onChange={(e) => setDate(e.target.value)} />
        <input className="input grow" name="reason" placeholder="Reason (optional)" maxLength={80} value={reason} onChange={(e) => setReason(e.target.value)} />
        <button className="btn btn-secondary" type="submit">Add</button>
      </form>
      <p className="small muted">Patients cannot book on leave days. Existing bookings on that day are not cancelled automatically.</p>
      <div id="lv-list">
        {lv.length ? (
          <ul className="leave-list">
            {lv.map((l) => (
              <li key={l.id}><b>{fmtDate(l.date, 'short')}</b> {l.reason}
                <button className="btn btn-xs btn-ghost" onClick={() => Store.removeLeave(l.id)}>Remove</button></li>
            ))}
          </ul>
        ) : <p className="muted small">No upcoming leave.</p>}
      </div>
    </Modal>
  );
}
