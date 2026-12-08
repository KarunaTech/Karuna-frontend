/* Hospital admin: this hospital's staff devices and device change requests. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import ChangeRequestDialog from '@/components/admin/ChangeRequestDialog';
import { ChangeTable, DeviceTable } from '@/components/admin/DeviceTables';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { t } from '@/i18n';
import DeviceUsersDialog from '@/components/admin/DeviceUsersDialog';
import { useHospitalId, useStaff } from '@/lib/hospital-data';

export default function HospitalDevices() {
  const hospitalId = useHospitalId();
  const modal = useModal();
  const staff = useStaff();
  const devices = useQuery({ queryKey: ['hospital', hospitalId, 'devices'], queryFn: () => api.devices.list({ hospitalId }), enabled: !!hospitalId });
  const changes = useQuery({ queryKey: ['hospital', hospitalId, 'device-changes'], queryFn: () => api.devices.listChangeRequests({ hospitalId }), enabled: !!hospitalId });

  return (
    <AdminPage role="HOSPITAL_ADMIN" title={t('hospital.nav.devices')}>
      <p className="muted">{t('devices.hospitalIntro')}</p>
      <div className="toolbar">
        <button className="btn btn-primary" id="request-change" disabled={!staff.data || !devices.data} onClick={() => modal.open((close) => <ChangeRequestDialog staff={staff.data ?? []} devices={devices.data ?? []} onClose={close} />)}>{t('devices.requestChange')}</button>
      </div>
      <ErrorText error={devices.error ?? changes.error ?? staff.error} />
      <h3 className="list-title">{t('devices.title')}</h3>
      <div className="panel"><DeviceTable
        devices={devices.data ?? []}
        actions={(d) => d.status === 'ACTIVE' && (
          <button className="btn btn-ghost btn-sm" data-edit-users onClick={() => modal.open((close) => <DeviceUsersDialog device={d} onClose={close} />)}>{t('devices.editUsersBtn')}</button>
        )}
      /></div>
      <h3 className="list-title">{t('devices.changesTitle')}</h3>
      <div className="panel"><ChangeTable requests={changes.data ?? []} /></div>
    </AdminPage>
  );
}
