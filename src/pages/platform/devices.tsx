/* Platform admin: every hospital's staff devices, blocking, registering, and the change-request queue. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import ConfirmAction from '@/components/admin/ConfirmAction';
import { ChangeTable, DeviceTable } from '@/components/admin/DeviceTables';
import NoteDialog from '@/components/admin/NoteDialog';
import RegisterDeviceDialog from '@/components/admin/RegisterDeviceDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import type { DeviceChangeDecision } from '@/dto';
import { t } from '@/i18n';

export default function PlatformDevices() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const devices = useQuery({ queryKey: ['platform', 'devices'], queryFn: () => api.devices.listAll() });
  const changes = useQuery({ queryKey: ['platform', 'device-changes'], queryFn: () => api.devices.listAllChangeRequests() });
  const hospitals = useQuery({ queryKey: ['platform', 'hospitals'], queryFn: () => api.hospital.list() });
  const hospitalName = (id: string) => hospitals.data?.find((h) => h.id === id)?.name ?? id;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['platform', 'devices'] });
    queryClient.invalidateQueries({ queryKey: ['platform', 'device-changes'] });
  };
  // Block, unblock and Reject run inside dialogs that show their own errors; Approve and Unblock show theirs on the page.
  const block = useMutation({
    mutationFn: (deviceId: string) => api.devices.block({ deviceId }),
    onSuccess: () => {
      toast(t('devices.blocked'), 'success');
      refresh();
    },
  });
  const unblock = useMutation({
    mutationFn: (deviceId: string) => api.devices.unblock({ deviceId }),
    onSuccess: () => {
      toast(t('devices.unblocked'), 'success');
      refresh();
    },
  });
  const reviewWith = (decision: DeviceChangeDecision) => ({
    mutationFn: (v: { id: string; note?: string }) => api.devices.reviewChange({ requestId: v.id }, { decision, note: v.note || undefined }),
    onSuccess: () => {
      toast(t(decision === 'APPROVE' ? 'devices.approved' : 'devices.rejected'), 'success');
      refresh();
    },
  });
  const approve = useMutation(reviewWith('APPROVE'));
  const reject = useMutation(reviewWith('REJECT'));
  const pending = (changes.data ?? []).filter((r) => r.status === 'PENDING');
  const rejectAsk = (id: string) => modal.open((close) => (
    <NoteDialog title={t('devices.rejectTitle')} label={t('devices.note')} required={false} danger submitLabel={t('doctors.reject')}
      onSubmit={(note) => reject.mutateAsync({ id, note })} onClose={close} />
  ));

  return (
    <AdminPage position="PLATFORM_ADMIN" title={t('platform.nav.devices')}>
      <div className="stats">
        <div className="stat"><b>{(devices.data ?? []).filter((d) => d.status === 'ACTIVE').length}</b><span>{t('devices.stat.active')}</span></div>
        <div className="stat"><b>{pending.length}</b><span>{t('devices.stat.pending')}</span></div>
      </div>
      <div className="toolbar">
        <button className="btn btn-primary" id="register-device" disabled={!hospitals.data} onClick={() => modal.open((close) => <RegisterDeviceDialog hospitals={hospitals.data ?? []} onClose={close} />)}>{t('devices.register')}</button>
      </div>
      <ErrorText error={devices.error ?? changes.error ?? unblock.error ?? approve.error} />
      <h3 className="list-title">{t('devices.title')}</h3>
      <div className="panel">
        <DeviceTable
          devices={devices.data ?? []}
          hospitalName={hospitalName}
          actions={(d) => d.status === 'BLOCKED' ? (
            <button className="btn btn-outline btn-sm" data-unblock disabled={unblock.isPending} onClick={() => unblock.mutate(d.id)}>{t('devices.unblock')}</button>
          ) : d.status === 'ACTIVE' && (
            <button className="btn btn-danger-ghost btn-sm" data-block onClick={() => modal.open((close) => (
              <ConfirmAction title={t('devices.blockTitle')} message={t('devices.blockMessage', { label: d.label })} confirmLabel={t('devices.block')} confirmId="block-confirm"
                onConfirm={() => block.mutateAsync(d.id)} onClose={close} />
            ))}>{t('devices.block')}</button>
          )}
        />
      </div>
      <h3 className="list-title">{t('devices.changesTitle')}</h3>
      <div className="panel">
        <ChangeTable
          requests={changes.data ?? []}
          hospitalName={hospitalName}
          actions={(r) => r.status === 'PENDING' && (
            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-primary btn-sm" data-approve disabled={approve.isPending} onClick={() => approve.mutate({ id: r.id })}>{t('doctors.approve')}</button>
              <button className="btn btn-danger-ghost btn-sm" data-reject onClick={() => rejectAsk(r.id)}>{t('doctors.reject')}</button>
            </div>
          )}
        />
      </div>
    </AdminPage>
  );
}
