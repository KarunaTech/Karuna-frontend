/* Administration (admins only): hospitals, staff accounts and data backup. */
import { useRouter } from 'next/router';
import { useRef, useState, type ChangeEvent } from 'react';
import * as Store from '@/lib/store';
import { useStore } from '@/lib/hooks';
import { formData } from '@/lib/format';
import { clearSession, setHospital } from '@/lib/session';
import type { Role } from '@/lib/types';
import { Modal, useConfirm, useModal } from '../Modal';
import { useToast } from '../Toast';
import type { StaffCtx } from './StaffPortal';

export default function AdminTab({ me, hid }: StaffCtx) {
  useStore();
  const router = useRouter();
  const toast = useToast();
  const { open } = useModal();
  const confirm = useConfirm();
  const hs = Store.hospitals({ includeInactive: true });
  const staff = Store.staffList();

  const removeStaff = (id: string) => {
    const u = Store.staffById(id)!;
    confirm({
      title: 'Remove staff account?', message: `${u.name} (${u.username}) will no longer be able to sign in.`, confirmLabel: 'Remove', danger: true,
      onConfirm: () => {
        Store.removeStaff(u.id, me.id);
        toast('Account removed.');
      },
    });
  };

  const exportBackup = () => {
    const blob = new Blob([Store.exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `medibook-backup-${Store.today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importBackup = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow importing the same file again
    if (!file) return;
    file.text().then((txt) => {
      try {
        Store.importData(txt);
        toast('Backup imported.', 'success');
        if (!Store.staffById(me.id)) {
          clearSession();
          router.push('/staff');
        }
      } catch (err) {
        toast(err instanceof SyntaxError ? 'That file is not valid JSON.' : (err as Error).message, 'error');
      }
    });
  };

  const resetAll = () => confirm({
    title: 'Reset all data?',
    message: 'This replaces every hospital, doctor, appointment and staff account in this browser with fresh demo data. Export a backup first if you need it.',
    confirmLabel: 'Reset everything', danger: true,
    onConfirm: () => {
      Store.reset();
      clearSession();
      toast('Demo data restored. Please sign in again.');
      router.push('/staff');
    },
  });

  return (
    <>
      <div className="page-head"><div><h2>Administration</h2><p className="muted">Hospitals, staff accounts and data backup</p></div></div>
      <div className="panel">
        <div className="panel-head"><h3>Hospitals</h3>
          <button className="btn btn-primary btn-sm" onClick={() => open(() => <HospitalModal id={null} />)}>+ Add hospital</button></div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Code</th><th>Name</th><th>City</th><th>Phone</th><th>Doctors</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {hs.map((h) => (
              <tr key={h.id} className={h.active === false ? 'dim' : ''}>
                <td><span className="token">{h.code}</span></td>
                <td><b>{h.name}</b><br /><small className="muted">{h.address}</small></td>
                <td>{h.city}</td>
                <td>{h.phone}</td>
                <td>{Store.doctors(h.id).length}</td>
                <td>{h.active === false ? <span className="badge b-gray">Inactive</span> : <span className="badge b-green">Active</span>}</td>
                <td className="right"><button className="btn btn-sm btn-ghost" onClick={() => open(() => <HospitalModal id={h.id} />)}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
      <div className="panel">
        <div className="panel-head"><h3>Staff accounts</h3>
          <button className="btn btn-primary btn-sm" onClick={() => open(() => <StaffModal hid={hid} />)}>+ Add staff</button></div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Hospital</th><th></th></tr></thead>
          <tbody>
            {staff.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td><code>{u.username}</code></td>
                <td>{u.role === 'admin' ? 'Administrator' : 'Front desk'}</td>
                <td>{u.role === 'admin' ? 'All' : Store.hospital(u.hospitalId)?.name || '—'}</td>
                <td className="right">{u.id === me.id
                  ? <small className="muted">You</small>
                  : <button className="btn btn-sm btn-danger-ghost" onClick={() => removeStaff(u.id)}>Remove</button>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
      <div className="panel">
        <h3>Data &amp; backup</h3>
        <p className="muted small">All data lives in this browser&apos;s local storage. Export a backup to move it to another computer or browser.</p>
        <div className="btn-row">
          <button className="btn btn-secondary" onClick={exportBackup}>Export backup (.json)</button>
          <label className="btn btn-secondary">Import backup<input type="file" accept="application/json,.json" hidden onChange={importBackup} /></label>
          <button className="btn btn-danger-ghost" onClick={resetAll}>Reset to demo data</button>
        </div>
      </div>
    </>
  );
}

const NEW_HOSPITAL = { name: '', code: '', city: '', address: '', phone: '', active: true };

function HospitalModal({ id }: { id: string | null }) {
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const [h] = useState(() => (id && Store.hospital(id)) || NEW_HOSPITAL);

  const save = () => {
    const f = form.current!;
    const v = formData(f);
    try {
      const saved = Store.saveHospital({
        id, name: v.name, code: v.code, city: v.city, address: v.address, phone: v.phone,
        active: (f.elements.namedItem('active') as HTMLInputElement).checked,
      });
      if (!id) setHospital(saved.id);
      toast(id ? 'Hospital updated.' : 'Hospital added with a General Medicine department. Add doctors next.', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
      return false;
    }
  };

  return (
    <Modal title={id ? `Edit ${h.name}` : 'Add hospital'} actions={[{ label: 'Cancel', cls: 'btn-ghost' }, { label: 'Save', cls: 'btn-primary', onClick: save }]}>
      <form id="h-form" className="form-grid" noValidate ref={form} onSubmit={(e) => e.preventDefault()}>
        <label className="field span-2"><span>Hospital name *</span><input className="input" name="name" defaultValue={h.name} maxLength={80} /></label>
        <label className="field"><span>Short code * <small className="muted">(used in references)</small></span>
          <input className="input" name="code" defaultValue={h.code} maxLength={5} style={{ textTransform: 'uppercase' }} /></label>
        <label className="field"><span>City</span><input className="input" name="city" defaultValue={h.city} maxLength={50} /></label>
        <label className="field span-2"><span>Address</span><input className="input" name="address" defaultValue={h.address} maxLength={120} /></label>
        <label className="field"><span>Phone</span><input className="input" name="phone" defaultValue={h.phone} maxLength={30} /></label>
        <label className="check"><input type="checkbox" name="active" defaultChecked={h.active !== false} /> Accepting bookings</label>
      </form>
    </Modal>
  );
}

function StaffModal({ hid }: { hid: string }) {
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const hs = Store.hospitals({ includeInactive: true });

  const save = () => {
    const v = formData(form.current!);
    try {
      Store.saveStaff({ name: v.name, username: v.username, password: v.password, role: v.role as Role, hospitalId: v.hospitalId });
      toast('Staff account created.', 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
      return false;
    }
  };

  return (
    <Modal title="Add staff account" actions={[{ label: 'Cancel', cls: 'btn-ghost' }, { label: 'Create account', cls: 'btn-primary', onClick: save }]}>
      <form id="s-form" className="form-grid" noValidate ref={form} onSubmit={(e) => e.preventDefault()}>
        <label className="field span-2"><span>Full name *</span><input className="input" name="name" maxLength={60} /></label>
        <label className="field"><span>Username *</span><input className="input" name="username" maxLength={30} autoComplete="off" /></label>
        <label className="field"><span>Password * <small className="muted">(min 6)</small></span><input className="input" name="password" type="password" autoComplete="new-password" /></label>
        <label className="field"><span>Role</span>
          <select className="input" name="role" defaultValue="staff"><option value="staff">Front desk</option><option value="admin">Administrator</option></select></label>
        <label className="field"><span>Hospital</span>
          <select className="input" name="hospitalId" defaultValue={hid}>
            {hs.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </label>
      </form>
    </Modal>
  );
}
