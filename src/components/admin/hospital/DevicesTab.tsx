import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { ChangeTable, DeviceTable } from '@/components/admin/DeviceTables';
import ErrorText from '@/components/ErrorText';
import { t } from '@/i18n';

/** Registered devices and device change requests; they are managed on the platform's Devices page. */
export default function DevicesTab({ hospitalId }: { hospitalId: string }) {
  const devices = useQuery({ queryKey: ['hospital', hospitalId, 'devices'], queryFn: () => api.devices.list({ hospitalId }) });
  const changes = useQuery({ queryKey: ['hospital', hospitalId, 'device-changes'], queryFn: () => api.devices.listChangeRequests({ hospitalId }) });
  return (
    <>
      <ErrorText error={devices.error ?? changes.error} />
      {devices.data && <div className="panel"><DeviceTable devices={devices.data} /></div>}
      <h3 className="list-title">{t('phospital.deviceChanges')}</h3>
      {changes.data && <div className="panel"><ChangeTable requests={changes.data} /></div>}
    </>
  );
}
