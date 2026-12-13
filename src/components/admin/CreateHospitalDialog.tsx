import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { AddressDto, ContactPersonDto, CreateHospitalResultDto } from '@/dto';
import { t, type MessageKey } from '@/i18n';
import AddressFields, { EMPTY_ADDRESS, trimAddress } from '../AddressFields';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import { bad } from './form';

const EMPTY = { code: '', name: '', phone: '', adminName: '', adminUsername: '', adminEmail: '' };
const EMPTY_CONTACT: ContactPersonDto = { name: '', phone: '', email: '' };
const trimContact = (c: ContactPersonDto): ContactPersonDto => ({ name: c.name.trim(), phone: c.phone.trim(), email: c.email.trim() });
const contactBlank = (c: ContactPersonDto) => !c.name.trim() && !c.phone.trim() && !c.email.trim();

function ContactFields({ field, title, value, onChange, error }: { field: string; title: MessageKey; value: ContactPersonDto; onChange: (c: ContactPersonDto) => void; error: unknown }) {
  const set = (k: keyof ContactPersonDto) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }} data-contact={field}>
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t(title)}</legend>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <label className="field"><span>{t('contact.name')}</span>
          <input className="input" name={`${field}.name`} value={value.name} onChange={set('name')} {...bad(error, `${field}.name`)} />
        </label>
        <label className="field"><span>{t('contact.phone')}</span>
          <input className="input" name={`${field}.phone`} type="tel" value={value.phone} onChange={set('phone')} {...bad(error, `${field}.phone`)} />
        </label>
        <label className="field"><span>{t('contact.email')}</span>
          <input className="input" name={`${field}.email`} type="email" value={value.email} onChange={set('email')} {...bad(error, `${field}.email`)} />
        </label>
      </div>
    </fieldset>
  );
}

export default function CreateHospitalDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [address, setAddress] = useState<AddressDto>(EMPTY_ADDRESS);
  const [primary, setPrimary] = useState<ContactPersonDto>(EMPTY_CONTACT);
  const [secondary, setSecondary] = useState<ContactPersonDto>(EMPTY_CONTACT);
  const [result, setResult] = useState<CreateHospitalResultDto | null>(null);
  const create = useMutation({
    mutationFn: () => api.hospital.create({
      code: form.code.trim(),
      name: form.name.trim(),
      address: trimAddress(address),
      phone: form.phone.trim(),
      primaryContact: trimContact(primary),
      secondaryContact: contactBlank(secondary) ? undefined : trimContact(secondary),
      adminName: form.adminName.trim(),
      adminUsername: form.adminUsername.trim(),
      adminEmail: form.adminEmail.trim(),
    }),
    onSuccess: (r) => {
      toast(t('platform.created', { name: r.hospital.name }), 'success');
      setResult(r);
      queryClient.invalidateQueries({ queryKey: ['platform', 'hospitals'] });
    },
  });
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  if (result) {
    return (
      <Modal title={t('platform.createdTitle')}>
        <p>{t('platform.adminCreated', { name: result.admin.name })}</p>
        <div className="panel" id="initial-credentials">
          <p><b>{t('login.username')}:</b> {result.admin.username}</p>
          <p><b>{t('login.password')}:</b> <code>{result.initialPassword}</code></p>
          <p className="muted small">{t('platform.shownOnce')}</p>
        </div>
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>{t('common.done')}</button>
        </div>
      </Modal>
    );
  }

  const input = (key: keyof typeof EMPTY, label: MessageKey, type = 'text') => (
    <label key={key} className="field"><span>{t(label)}</span>
      <input className="input" name={key} type={type} value={form[key]} onChange={set(key)} {...bad(create.error, key)} />
    </label>
  );
  return (
    <Modal title={t('platform.newHospital')} wide>
      <form id="hospital-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 14 }}>
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t('platform.section.hospital')}</legend>
          <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
            {input('code', 'platform.f.code')}
            {input('name', 'platform.f.name')}
            {input('phone', 'platform.f.phone', 'tel')}
          </div>
        </fieldset>
        <AddressFields field="address" value={address} onChange={setAddress} error={create.error} title={t('platform.section.address')} />
        <ContactFields field="primaryContact" title="platform.section.primary" value={primary} onChange={setPrimary} error={create.error} />
        <ContactFields field="secondaryContact" title="platform.section.secondary" value={secondary} onChange={setSecondary} error={create.error} />
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t('platform.section.admin')}</legend>
          <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
            {input('adminName', 'platform.f.adminName')}
            {input('adminUsername', 'platform.f.adminUsername')}
            {input('adminEmail', 'platform.f.adminEmail', 'email')}
          </div>
        </fieldset>
        <ErrorText error={create.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="hospital-create" className="btn btn-primary" disabled={create.isPending}>{t('platform.create')}</button>
        </div>
      </form>
    </Modal>
  );
}
