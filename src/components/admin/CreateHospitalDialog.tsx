import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { CreateHospitalResultDto } from '@/dto';
import { t } from '@/i18n';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import { bad } from './form';

const EMPTY = { code: '', name: '', city: '', address: '', phone: '', adminName: '', adminUsername: '' };

export default function CreateHospitalDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [result, setResult] = useState<CreateHospitalResultDto | null>(null);
  const create = useMutation({
    mutationFn: () => api.hospital.create({ ...form, code: form.code.trim(), name: form.name.trim(), city: form.city.trim(), address: form.address.trim(), phone: form.phone.trim(), adminName: form.adminName.trim(), adminUsername: form.adminUsername.trim() }),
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

  const fields: { key: keyof typeof EMPTY; label: Parameters<typeof t>[0] }[] = [
    { key: 'code', label: 'platform.f.code' },
    { key: 'name', label: 'platform.f.name' },
    { key: 'city', label: 'platform.f.city' },
    { key: 'address', label: 'platform.f.address' },
    { key: 'phone', label: 'platform.f.phone' },
    { key: 'adminName', label: 'platform.f.adminName' },
    { key: 'adminUsername', label: 'platform.f.adminUsername' },
  ];
  return (
    <Modal title={t('platform.newHospital')}>
      <form id="hospital-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 12 }}>
        {fields.map((f) => (
          <label key={f.key} className="field"><span>{t(f.label)}</span>
            <input className="input" name={f.key} value={form[f.key]} onChange={set(f.key)} {...bad(create.error, f.key)} />
          </label>
        ))}
        <ErrorText error={create.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="hospital-create" className="btn btn-primary" disabled={create.isPending}>{t('platform.create')}</button>
        </div>
      </form>
    </Modal>
  );
}
