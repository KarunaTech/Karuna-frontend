/* Choose which staff of the hospital use an existing, active device. Adds no new machine. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { DeviceDto } from '@/dto';
import { t } from '@/i18n';
import { useSession } from '@/lib/session';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import StaffPicker from './StaffPicker';

export default function DeviceUsersDialog({ device, onClose }: { device: DeviceDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { session } = useSession();
  const staff = useQuery({ queryKey: ['hospital', device.hospitalId, 'staff'], queryFn: () => api.hospital.listStaff({ hospitalId: device.hospitalId }) });
  const [ids, setIds] = useState<string[]>(device.userIds);
  const platform = session?.user.globalPositions?.includes('PLATFORM_ADMIN') ?? false;
  const save = useMutation({
    // A client admin may only name members of the hospital; platform admins on the device stay untouched by the server.
    mutationFn: () => {
      const members = new Set((staff.data ?? []).map((s) => s.id));
      return api.devices.setUsers({ hospitalId: device.hospitalId, deviceId: device.id }, { userIds: platform ? ids : ids.filter((id) => members.has(id)) });
    },
    onSuccess: () => {
      toast(t('devices.usersSaved'), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', device.hospitalId] });
      queryClient.invalidateQueries({ queryKey: ['platform', 'devices'] });
      onClose();
    },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <Modal title={t('devices.editUsers', { label: device.label })}>
      <form id="device-users-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 12 }}>
        <p className="muted">{t('devices.editUsersHint')}</p>
        <StaffPicker hospitalId={device.hospitalId} selected={ids} onChange={setIds} />
        <ErrorText error={save.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="device-users-save" className="btn btn-primary" disabled={save.isPending || !staff.data}>{t('common.save')}</button>
        </div>
      </form>
    </Modal>
  );
}
