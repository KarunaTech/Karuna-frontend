/* Hospital admin asks, for a staff member (who may have lost their device), to move their login to a new device. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { DeviceDto, StaffDto } from '@/dto';
import { t } from '@/i18n';
import { getDeviceId } from '@/lib/device';
import { useHospitalId } from '@/lib/hospital-data';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import { bad } from './form';

export default function ChangeRequestDialog({ staff, devices, onClose }: { staff: StaffDto[]; devices: DeviceDto[]; onClose: () => void }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const withDevice = staff.filter((s) => devices.some((d) => d.status === 'ACTIVE' && d.userIds.includes(s.id)));
  const [userId, setUserId] = useState(withDevice[0]?.id ?? '');
  const oldChoices = devices.filter((d) => d.status === 'ACTIVE' && d.userIds.includes(userId));
  const [oldDeviceId, setOldDeviceId] = useState('');
  const [newDeviceId, setNewDeviceId] = useState(() => getDeviceId());
  const [newDeviceLabel, setNewDeviceLabel] = useState('');
  const [reason, setReason] = useState('');
  const send = useMutation({
    mutationFn: () => api.devices.requestChange({ hospitalId }, { userId, oldDeviceId: oldDeviceId || oldChoices[0]?.id || '', newDeviceId: newDeviceId.trim(), newDeviceLabel: newDeviceLabel.trim(), reason: reason.trim() }),
    onSuccess: () => {
      toast(t('devices.requested'), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      onClose();
    },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send.mutate();
  };
  return (
    <Modal title={t('devices.requestChange')}>
      <form id="change-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 12 }}>
        <label className="field"><span>{t('devices.staff')}</span>
          <select className="input" name="userId" value={userId} onChange={(e) => { setUserId(e.target.value); setOldDeviceId(''); }} {...bad(send.error, 'userId')}>
            {withDevice.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field"><span>{t('devices.oldDevice')}</span>
          <select className="input" name="oldDeviceId" value={oldDeviceId || oldChoices[0]?.id || ''} onChange={(e) => setOldDeviceId(e.target.value)} {...bad(send.error, 'oldDeviceId')}>
            {oldChoices.map((d) => <option key={d.id} value={d.id}>{d.label} ({d.id})</option>)}
          </select>
        </label>
        <label className="field"><span>{t('devices.newDevice')}</span>
          <input className="input" name="newDeviceId" value={newDeviceId} onChange={(e) => setNewDeviceId(e.target.value)} {...bad(send.error, 'newDeviceId')} />
          <small className="muted">{t('devices.thisBrowser')}</small>
        </label>
        <label className="field"><span>{t('devices.label')}</span>
          <input className="input" name="newDeviceLabel" value={newDeviceLabel} onChange={(e) => setNewDeviceLabel(e.target.value)} {...bad(send.error, 'newDeviceLabel')} />
        </label>
        <label className="field"><span>{t('devices.reason')}</span>
          <textarea className="input" name="reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} {...bad(send.error, 'reason')} />
        </label>
        <ErrorText error={send.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="change-submit" className="btn btn-primary" disabled={send.isPending || !userId}>{t('devices.send')}</button>
        </div>
      </form>
    </Modal>
  );
}
