/* Walk-in / phone registration: patient details plus automatic or manual slot allocation. */
import { useRef, useState, type FormEvent } from 'react';
import * as Store from '@/lib/store';
import { useStore } from '@/lib/hooks';
import { fmtTime, formData, relDate } from '@/lib/format';
import type { Pick } from '@/lib/types';
import { useShowSlip } from '../Slip';
import SlotPicker, { type SlotValue } from '../SlotPicker';
import { useToast } from '../Toast';
import { Roll } from '../ui';
import type { StaffCtx } from './StaffPortal';

export default function WalkinTab({ me, hid }: StaffCtx) {
  useStore();
  const toast = useToast();
  const showSlip = useShowSlip();
  const form = useRef<HTMLFormElement>(null);
  const [source, setSource] = useState<'walk-in' | 'phone'>('walk-in');
  const [deptId, setDeptId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const [formKey, setFormKey] = useState(0); // bump to clear the patient fields
  const picked = useRef<SlotValue | null>(null);

  const depts = Store.departments(hid);
  const docs = Store.doctors(hid, { departmentId: deptId });
  const docValue = docs.some((d) => d.id === doctorId) ? doctorId : '';
  const autoPick = (): Pick | null => (docValue ? Store.nextAvailable(docValue) : Store.earliestAvailable(hid, deptId));
  const preview = mode === 'auto' ? autoPick() : null;

  // Returning patients are filled in from their last booking.
  const onPhoneChange = () => {
    const f = form.current!;
    const field = (n: string) => f.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement;
    const p = Store.lastPatientByPhone(field('phone').value);
    if (p && !field('name').value) {
      field('name').value = p.name;
      field('age').value = p.age ? String(p.age) : '';
      field('gender').value = p.gender || '';
      field('email').value = p.email || '';
      toast(`Returning patient: ${p.name}`, 'success');
    }
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = formData(e.currentTarget);
    let slot: { doctorId: string; date: string; time: string } | null;
    if (mode === 'manual') {
      const v = picked.current;
      if (!v || !v.date || !v.time) return toast('Choose a time slot.', 'error');
      slot = { doctorId: v.doctorId, date: v.date, time: v.time };
    } else {
      slot = autoPick();
      if (!slot) return toast('No free slots available for this selection.', 'error');
    }
    try {
      const a = Store.createAppointment({
        doctorId: slot.doctorId, date: slot.date, time: slot.time, source,
        status: f.checkin ? 'checked-in' : 'booked',
        patient: { name: f.name, phone: f.phone, age: f.age, gender: f.gender, email: f.email }, reason: f.reason,
      }, me.name);
      showSlip(a, `Registered — token #${a.token}`);
      // Clear the patient but keep the booking type; department, doctor and mode reset like a fresh form.
      setFormKey((k) => k + 1);
      setDeptId('');
      setDoctorId('');
      setMode('auto');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <>
      <div className="page-head"><div><h2>Register patient &amp; allocate time</h2><p className="muted">For patients who walk in or call the hospital.</p></div></div>
      <form id="wi" className="grid-2" noValidate ref={form} onSubmit={onSubmit} key={formKey}>
        <div className="panel">
          <h3>Patient</h3>
          <div className="seg" role="radiogroup" aria-label="Booking type">
            <label><input type="radio" name="source" value="walk-in" checked={source === 'walk-in'} onChange={() => setSource('walk-in')} /><span>Walk-in</span></label>
            <label><input type="radio" name="source" value="phone" checked={source === 'phone'} onChange={() => setSource('phone')} /><span>Phone call</span></label>
          </div>
          <div className="form-grid">
            <label className="field"><span>Mobile number *</span>
              <input className="input" name="phone" type="tel" required maxLength={20} placeholder="Returning patients are filled in" onBlur={onPhoneChange} /></label>
            <label className="field"><span>Full name *</span><input className="input" name="name" required maxLength={80} /></label>
            <label className="field"><span>Age</span><input className="input" name="age" type="number" min={0} max={120} /></label>
            <label className="field"><span>Gender</span>
              <select className="input" name="gender" defaultValue=""><option value="">—</option><option>Female</option><option>Male</option><option>Other</option></select></label>
            <label className="field span-2"><span>Email</span><input className="input" name="email" type="email" maxLength={100} /></label>
            <label className="field span-2"><span>Reason for visit</span><textarea className="input" name="reason" rows={2} maxLength={300} /></label>
          </div>
        </div>
        <div className="panel">
          <h3>Doctor &amp; time</h3>
          <div className="form-grid">
            <label className="field"><span>Department</span>
              <select className="input" name="dept" id="wi-dept" value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                <option value="">Any department</option>
                {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Doctor</span>
              <select className="input" name="doctor" id="wi-doc" value={docValue} onChange={(e) => setDoctorId(e.target.value)}>
                <option value="">Any available doctor</option>
                {docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
          </div>
          <div className="seg" role="radiogroup" aria-label="Allocation">
            <label><input type="radio" name="mode" value="auto" checked={mode === 'auto'} onChange={() => setMode('auto')} /><span>Next free slot</span></label>
            <label><input type="radio" name="mode" value="manual" checked={mode === 'manual'} onChange={() => setMode('manual')} /><span>Choose a slot</span></label>
          </div>
          <div id="wi-alloc">
            {mode === 'manual' ? (
              docValue
                ? <div id="wi-picker"><SlotPicker key={docValue} doctorId={docValue} onChange={(v) => (picked.current = v)} /></div>
                : <div className="empty small">Pick a specific doctor to choose a slot manually.</div>
            ) : preview ? (
              <div className="alloc-preview"><div className="token big">#{preview.token}</div><div>
                <b>{Store.doctor(preview.doctorId)!.name}</b> · {Store.department(Store.doctor(preview.doctorId)!.departmentId)?.name}<br />
                {relDate(preview.date)}, <b>{fmtTime(preview.time)}</b>
                {preview.date !== Store.today() && <> <span className="badge b-amber">No free slot left today</span></>}</div></div>
            ) : (
              <div className="empty small">No free slots in the next 14 days for this selection.</div>
            )}
          </div>
          <label className="check"><input type="checkbox" name="checkin" defaultChecked /> Patient is here — check in now (today only)</label>
          <button className="btn btn-primary btn-block btn-lg" type="submit"><Roll>Register &amp; allocate</Roll></button>
        </div>
      </form>
    </>
  );
}
