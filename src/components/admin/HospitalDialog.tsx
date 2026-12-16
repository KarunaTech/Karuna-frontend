/* Platform admin: create a hospital (with its client admin login) or edit an existing one. The code is fixed after creation. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import { HOSPITAL_TYPES, type AddressDto, type ContactPersonDto, type CreateHospitalResultDto, type HospitalDto, type HospitalType } from '@/dto';
import { t, type MessageKey } from '@/i18n';
import AddressFields, { EMPTY_ADDRESS, trimAddress } from '../AddressFields';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import { bad } from './form';

const EMPTY_CONTACT: ContactPersonDto = { name: '', phone: '', email: '' };
const trimContact = (c: ContactPersonDto): ContactPersonDto => ({ name: c.name.trim(), phone: c.phone.trim(), email: c.email.trim() });

const legend = { fontWeight: 600, marginBottom: 6 } as const;
const grid = { display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' } as const;
const plain = { border: 0, padding: 0, margin: 0 } as const;

function ContactFields({ field, title, value, onChange, error, action }: {
  field: string; title: MessageKey; value: ContactPersonDto; onChange: (c: ContactPersonDto) => void; error: unknown; action?: React.ReactNode;
}) {
  const set = (k: keyof ContactPersonDto) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  return (
    <fieldset className="field" style={plain} data-contact={field}>
      <legend style={{ ...legend, display: 'flex', gap: 10, alignItems: 'center' }}>{t(title)}{action}</legend>
      <div style={grid}>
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

/** Without `hospital` the dialog creates a new one; with it, it edits that hospital. */
export default function HospitalDialog({ hospital, onClose }: { hospital?: HospitalDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const editing = !!hospital;
  const [form, setForm] = useState({
    code: hospital?.code ?? '',
    name: hospital?.name ?? '',
    phone: hospital?.phone ?? '',
    adminName: '',
    adminEmail: '',
  });
  const [type, setType] = useState<HospitalType | ''>(hospital?.type ?? '');
  const [active, setActive] = useState(hospital?.active ?? true);
  const [address, setAddress] = useState<AddressDto>(hospital?.address ?? EMPTY_ADDRESS);
  const [primary, setPrimary] = useState<ContactPersonDto>(hospital?.primaryContact ?? EMPTY_CONTACT);
  const [secondary, setSecondary] = useState<ContactPersonDto | null>(hospital?.secondaryContact ?? null);
  const [result, setResult] = useState<CreateHospitalResultDto | null>(null);

  const details = () => ({
    name: form.name.trim(),
    type: type as HospitalType,
    address: trimAddress(address),
    phone: form.phone.trim(),
    primaryContact: trimContact(primary),
    secondaryContact: secondary ? trimContact(secondary) : undefined,
  });
  const save = useMutation({
    mutationFn: async () => {
      if (hospital) return { updated: await api.hospital.update({ hospitalId: hospital.id }, { ...details(), active }) };
      return { created: await api.hospital.create({ ...details(), code: form.code.trim(), adminName: form.adminName.trim(), adminEmail: form.adminEmail.trim() }) };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['platform', 'hospitals'] });
      queryClient.invalidateQueries({ queryKey: ['public'] });
      if (r.updated) {
        toast(t('platform.updated', { name: r.updated.name }), 'success');
        onClose();
        return;
      }
      toast(t('platform.created', { name: r.created!.hospital.name }), 'success');
      setResult(r.created!);
    },
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  if (result) {
    return (
      <Modal title={t('platform.createdTitle')}>
        <p>{t('platform.adminCreated', { name: result.admin.name })}</p>
        <div className="panel" id="initial-credentials">
          <p><b>{t('login.email')}:</b> {result.admin.email}</p>
          <p><b>{t('login.password')}:</b> <code>{result.initialPassword}</code></p>
          <p className="muted small">{t('platform.shownOnce')}</p>
        </div>
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>{t('common.done')}</button>
        </div>
      </Modal>
    );
  }

  const input = (key: keyof typeof form, label: MessageKey, inputType = 'text', disabled = false) => (
    <label key={key} className="field"><span>{t(label)}</span>
      <input className="input" name={key} type={inputType} value={form[key]} onChange={set(key)} disabled={disabled} {...bad(save.error, key)} />
    </label>
  );
  return (
    <Modal title={hospital ? t('platform.editTitle', { name: hospital.name }) : t('platform.newHospital')} wide>
      <form id="hospital-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 14 }}>
        <fieldset className="field" style={plain}>
          <legend style={legend}>{t('platform.section.hospital')}</legend>
          <div style={grid}>
            {input('code', 'platform.f.code', 'text', editing)}
            {input('name', 'platform.f.name')}
            <label className="field"><span>{t('platform.f.type')}</span>
              <select className="input" name="type" value={type} onChange={(e) => setType(e.target.value as HospitalType | '')} {...bad(save.error, 'type')}>
                <option value="">{t('platform.f.chooseType')}</option>
                {HOSPITAL_TYPES.map((x) => <option key={x} value={x}>{t(`hospitalType.${x}`)}</option>)}
              </select>
            </label>
            {input('phone', 'platform.f.phone', 'tel')}
          </div>
          {editing && (
            <label className="chip" style={{ cursor: 'pointer', marginTop: 10 }}>
              <input type="checkbox" name="active" checked={active} onChange={(e) => setActive(e.target.checked)} /> {t('platform.f.active')}
            </label>
          )}
        </fieldset>
        <AddressFields field="address" value={address} onChange={setAddress} error={save.error} title={t('platform.section.address')} />
        <ContactFields field="primaryContact" title="platform.section.primary" value={primary} onChange={setPrimary} error={save.error} />
        {secondary ? (
          <ContactFields
            field="secondaryContact"
            title="platform.section.secondary"
            value={secondary}
            onChange={setSecondary}
            error={save.error}
            action={<button type="button" id="remove-secondary" className="btn btn-ghost btn-sm" onClick={() => setSecondary(null)}>{t('platform.removeSecondary')}</button>}
          />
        ) : (
          <div>
            <button type="button" id="add-secondary" className="btn btn-outline btn-sm" onClick={() => setSecondary(EMPTY_CONTACT)}>+ {t('platform.addSecondary')}</button>
          </div>
        )}
        {!editing && (
          <fieldset className="field" style={plain}>
            <legend style={legend}>{t('platform.section.admin')}</legend>
            <div style={grid}>
              {input('adminName', 'platform.f.adminName')}
              {input('adminEmail', 'platform.f.adminEmail', 'email')}
            </div>
          </fieldset>
        )}
        <ErrorText error={save.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="hospital-create" className="btn btn-primary" disabled={save.isPending}>{t(editing ? 'common.save' : 'platform.create')}</button>
        </div>
      </form>
    </Modal>
  );
}
