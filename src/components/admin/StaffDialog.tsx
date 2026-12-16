/* Create or edit a staff login. DEPT_HEAD is never offered: it comes only from appointing a head. */
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { AddressDto, DepartmentDto, ReceptionDeskDto, Position, StaffDto } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import AddressFields, { addressBlank, EMPTY_ADDRESS, trimAddress } from '../AddressFields';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import { bad } from './form';

const ASSIGNABLE: Position[] = ['CLIENT_ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST'];

/** Approved doctors with an assignment in one of this hospital's departments (what the API needs for a doctor login). */
function useAssignableDoctors(departments: DepartmentDto[]) {
  const lists = useQueries({
    queries: departments.map((d) => ({ queryKey: ['hospital', d.hospitalId, 'department-doctors', d.id], queryFn: () => api.doctor.listForDepartment({ departmentId: d.id }) })),
  });
  const seen = new Map<string, { id: string; name: string; license: string }>();
  for (const l of lists) {
    for (const x of l.data ?? []) if (x.approval.status === 'APPROVED') seen.set(x.profile.id, { id: x.profile.id, name: x.profile.name, license: x.profile.licenseNumber });
  }
  return [...seen.values()];
}

export default function StaffDialog({ person, departments, desks, onClose }: { person?: StaffDto; departments: DepartmentDto[]; desks: ReceptionDeskDto[]; onClose: () => void }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const editing = !!person;
  const [name, setName] = useState(person?.name ?? '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState(person?.phone ?? '');
  const [email, setEmail] = useState(person?.email ?? '');
  const [address, setAddress] = useState<AddressDto>(person?.address ?? EMPTY_ADDRESS);
  const [positions, setPositions] = useState<Position[]>(person?.positions.filter((r) => r !== 'DEPT_HEAD') ?? []);
  const [deskIds, setDeskIds] = useState<string[]>([]);
  const [doctorProfileId, setDoctorProfileId] = useState('');
  const [outcome, setOutcome] = useState<{ attached: boolean; name: string; username: string } | null>(null);
  const doctors = useAssignableDoctors(editing ? [] : departments);
  const heads = person?.positions.includes('DEPT_HEAD') ?? false;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
  const save = useMutation({
    mutationFn: async () => {
      if (person) {
        const body = {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          positions: heads ? [...positions, 'DEPT_HEAD' as Position] : positions,
          // An address is sent once one was entered (older logins may have none).
          address: person.address || !addressBlank(address) ? trimAddress(address) : undefined,
        };
        return { staff: await api.hospital.updateStaff({ hospitalId, userId: person.id }, body), created: true };
      }
      return api.hospital.createStaff({ hospitalId }, {
        name: name.trim(),
        username: username.trim(),
        password,
        positions,
        email: email.trim(),
        phone: phone.trim() || undefined,
        address: trimAddress(address),
        deskIds: positions.includes('RECEPTIONIST') ? deskIds : undefined,
        doctorProfileId: positions.includes('DOCTOR') ? doctorProfileId || undefined : undefined,
      });
    },
    onSuccess: ({ staff: s, created }) => {
      refresh();
      if (editing) {
        toast(t('staff.updated', { name: s.name }), 'success');
        onClose();
        return;
      }
      // The server attaches an existing doctor login to this hospital instead of creating one (created=false).
      toast(t(created ? 'staff.createdToast' : 'staff.attachedToast', { name: s.name }), 'success');
      setOutcome({ attached: !created, name: s.name, username: s.username });
    },
  });

  const toggle = <T,>(list: T[], v: T, on: boolean): T[] => (on ? [...list, v] : list.filter((x) => x !== v));
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  if (outcome) {
    return (
      <Modal title={t(outcome.attached ? 'staff.attachedTitle' : 'staff.createdTitle')}>
        <p id="staff-outcome">{t(outcome.attached ? 'staff.attachedBody' : 'staff.createdBody', { name: outcome.name, username: outcome.username })}</p>
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>{t('common.done')}</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={t(editing ? 'staff.editTitle' : 'staff.newTitle')} wide>
      <form id="staff-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 12 }}>
        <label className="field"><span>{t('platform.f.name')}</span>
          <input className="input" name="name" value={name} onChange={(e) => setName(e.target.value)} {...bad(save.error, 'name')} />
        </label>
        {!editing && (
          <>
            <label className="field"><span>{t('login.username')}</span>
              <input className="input" name="username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" {...bad(save.error, 'username')} />
            </label>
            <label className="field"><span>{t('login.password')}</span>
              <input className="input" name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" {...bad(save.error, 'password')} />
            </label>
          </>
        )}
        <label className="field"><span>{t('contact.email')}</span>
          <input className="input" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" {...bad(save.error, 'email')} />
        </label>
        <label className="field"><span>{t('platform.f.phone')}</span>
          <input className="input" name="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <AddressFields field="address" value={address} onChange={setAddress} error={save.error} />
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <span>{t('staff.positions')}</span>
          <div className="btn-row">
            {ASSIGNABLE.map((r) => (
              <label key={r} className="chip" style={{ cursor: 'pointer' }}>
                <input type="checkbox" name="position" value={r} checked={positions.includes(r)} disabled={editing && r === 'DOCTOR' && !person?.doctorProfileId} onChange={(e) => setPositions((l) => toggle(l, r, e.target.checked))} /> {t(`position.${r}`)}
              </label>
            ))}
            {heads && <span className="chip"><input type="checkbox" checked disabled readOnly /> {t('position.DEPT_HEAD')}</span>}
          </div>
          <small className="muted">{t('staff.headHint')}</small>
        </fieldset>
        {!editing && positions.includes('RECEPTIONIST') && (
          <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
            <span>{t('desks.worksAt')}</span>
            <div className="btn-row">
              {desks.map((d) => (
                <label key={d.id} className="chip" style={{ cursor: 'pointer' }}>
                  <input type="checkbox" checked={deskIds.includes(d.id)} onChange={(e) => setDeskIds((l) => toggle(l, d.id, e.target.checked))} /> {d.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {!editing && positions.includes('DOCTOR') && (
          <label className="field"><span>{t('staff.doctorProfile')}</span>
            <select className="input" name="doctorProfileId" value={doctorProfileId} onChange={(e) => setDoctorProfileId(e.target.value)} {...bad(save.error, 'doctorProfileId')}>
              <option value="">{t('staff.chooseDoctor')}</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} ({t('doctors.license')} {d.license})</option>)}
            </select>
            <small className="muted">{t('staff.doctorHint')}</small>
          </label>
        )}
        <ErrorText error={save.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="staff-save" className="btn btn-primary" disabled={save.isPending}>{t('common.save')}</button>
        </div>
      </form>
    </Modal>
  );
}
