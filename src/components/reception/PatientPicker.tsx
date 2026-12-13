/* Find a patient by phone or name, or register a new one at the desk. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { AddressDto, Gender, PatientDto } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { bad } from '../admin/form';
import AddressFields, { addressBlank, EMPTY_ADDRESS, trimAddress } from '../AddressFields';
import ErrorText from '../ErrorText';
import { useToast } from '../Toast';

/** `allowNew` shows the registration form; only desks may register patients. */
export default function PatientPicker({ onPick, allowNew = true }: { onPick: (p: PatientDto) => void; allowNew?: boolean }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PatientDto[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [dob, setDob] = useState('');
  const [address, setAddress] = useState<AddressDto>(EMPTY_ADDRESS);

  const find = useMutation({
    mutationFn: () => {
      const q = query.trim();
      return api.patients.search({ hospitalId }, /^\d+$/.test(q) ? { phone: q, size: 10 } : { q, size: 10 });
    },
    onSuccess: (page) => setResults(page.items),
  });
  const create = useMutation({
    mutationFn: () => api.patients.create({ hospitalId }, { name: name.trim(), phone: phone.trim(), gender: gender || undefined, dob: dob || undefined, address: addressBlank(address) ? undefined : trimAddress(address) }),
    onSuccess: (p) => {
      toast(t('patient.registered', { name: p.name }), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId, 'patient'] });
      onPick(p);
    },
  });

  const onFind = (e: FormEvent) => {
    e.preventDefault();
    setResults(null);
    find.mutate();
  };
  const onCreate = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };
  const startCreate = () => {
    if (/^\d+$/.test(query.trim())) setPhone(query.trim());
    else if (query.trim()) setName(query.trim());
    setCreating(true);
  };

  return (
    <div>
      <form id="patient-search" className="inline-form" onSubmit={onFind} noValidate>
        <input className="input" name="query" aria-label={t('patient.search')} placeholder={t('patient.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="submit" id="patient-find" className="btn btn-primary" disabled={!query.trim() || find.isPending}>{t('patient.find')}</button>
        {allowNew && <button type="button" id="new-patient" className="btn btn-ghost" onClick={startCreate}>{t('patient.new')}</button>}
      </form>
      <p className="muted small">{t('patient.searchHint')}</p>
      <ErrorText error={find.error} />
      {results && (
        <div className="chips" id="patient-results">
          {results.map((p) => (
            <button key={p.id} type="button" className="chip" data-patient={p.id} style={{ cursor: 'pointer', fontSize: '.9rem', padding: '8px 14px' }} onClick={() => onPick(p)}>
              <b>{p.name}</b> · {p.phone}
            </button>
          ))}
          {results.length === 0 && <span className="muted">{t('patient.noMatch')}</span>}
        </div>
      )}
      {creating && (
        <form id="patient-form" className="panel" onSubmit={onCreate} noValidate style={{ marginTop: 14 }}>
          <label className="field"><span>{t('patient.name')}</span>
            <input className="input" name="name" value={name} onChange={(e) => setName(e.target.value)} {...bad(create.error, 'name')} />
          </label>
          <label className="field"><span>{t('login.phone')}</span>
            <input className="input" name="phone" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} {...bad(create.error, 'phone')} />
          </label>
          <div className="btn-row">
            <label className="field"><span>{t('patient.gender')}</span>
              <select className="input" name="gender" value={gender} onChange={(e) => setGender(e.target.value as Gender | '')}>
                <option value="">{t('patient.genderNone')}</option>
                {(['MALE', 'FEMALE', 'OTHER'] as Gender[]).map((g) => <option key={g} value={g}>{t(`gender.${g}`)}</option>)}
              </select>
            </label>
            <label className="field"><span>{t('patient.dob')}</span>
              <input className="input" type="date" name="dob" value={dob} onChange={(e) => setDob(e.target.value)} {...bad(create.error, 'dob')} />
            </label>
          </div>
          <AddressFields field="address" value={address} onChange={setAddress} error={create.error} title={t('address.optional')} />
          <ErrorText error={create.error} />
          <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>{t('common.cancel')}</button>
            <button type="submit" id="patient-save" className="btn btn-primary" disabled={create.isPending}>{t('patient.register')}</button>
          </div>
        </form>
      )}
    </div>
  );
}
