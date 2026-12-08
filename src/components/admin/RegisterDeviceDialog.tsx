import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { HospitalDto } from '@/dto';
import { t } from '@/i18n';
import { getDeviceId } from '@/lib/device';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import { bad } from './form';

export default function RegisterDeviceDialog({ hospitals, onClose }: { hospitals: HospitalDto[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [hospitalId, setHospitalId] = useState(hospitals[0]?.id ?? '');
  const [deviceId, setDeviceId] = useState(() => getDeviceId());
  const [label, setLabel] = useState('');
  const [users, setUsers] = useState('');
  const register = useMutation({
    mutationFn: () => api.devices.register({ hospitalId }, { deviceId: deviceId.trim(), label: label.trim(), userIds: users.split(/[\s,]+/).filter(Boolean) }),
    onSuccess: () => {
      toast(t('devices.registered'), 'success');
      queryClient.invalidateQueries({ queryKey: ['platform', 'devices'] });
      onClose();
    },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    register.mutate();
  };
  return (
    <Modal title={t('devices.register')}>
      <form id="register-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 12 }}>
        <label className="field"><span>{t('devices.hospital')}</span>
          <select className="input" name="hospitalId" value={hospitalId} onChange={(e) => setHospitalId(e.target.value)}>
            {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </label>
        <label className="field"><span>{t('devices.deviceId')}</span>
          <input className="input" name="deviceId" value={deviceId} onChange={(e) => setDeviceId(e.target.value)} {...bad(register.error, 'deviceId')} />
          <small className="muted">{t('devices.thisBrowser')}</small>
        </label>
        <label className="field"><span>{t('devices.label')}</span>
          <input className="input" name="label" value={label} onChange={(e) => setLabel(e.target.value)} {...bad(register.error, 'label')} />
        </label>
        <label className="field"><span>{t('devices.users')}</span>
          <textarea className="input" name="userIds" rows={2} value={users} onChange={(e) => setUsers(e.target.value)} {...bad(register.error, 'userIds')} />
          <small className="muted">{t('devices.usersHint')}</small>
        </label>
        <ErrorText error={register.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="register-submit" className="btn btn-primary" disabled={register.isPending}>{t('devices.register')}</button>
        </div>
      </form>
    </Modal>
  );
}
