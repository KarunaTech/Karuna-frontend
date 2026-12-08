/* Device and device-change-request tables shared by the platform and hospital admin screens. */
import type { ReactNode } from 'react';
import type { DeviceChangeRequestDto, DeviceDto } from '@/dto';
import { t } from '@/i18n';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';

const DEVICE_BADGE = { ACTIVE: 'b-green', BLOCKED: 'b-red', RETIRED: 'b-gray' } as const;
const CHANGE_BADGE = { PENDING: 'b-amber', APPROVED: 'b-green', REJECTED: 'b-red' } as const;

export const when = (instant: string) => `${formatDateBoth(nptDate(instant))} ${nptTime(instant)}`;

/** Rows are keyed by hospital and id: the same browser id is registered at several hospitals. */
export function DeviceTable({ devices, hospitalName, userName, actions }: {
  devices: DeviceDto[];
  hospitalName?: (id: string) => string;
  userName: (id: string) => string;
  actions?: (d: DeviceDto) => ReactNode;
}) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr>
          {hospitalName && <th>{t('devices.hospital')}</th>}
          <th>{t('devices.label')}</th><th>{t('devices.deviceId')}</th><th>{t('devices.users')}</th><th>{t('devices.registeredAt')}</th><th>{t('consents.status')}</th>{actions && <th />}
        </tr></thead>
        <tbody>
          {devices.map((d) => (
            <tr key={`${d.hospitalId}:${d.id}`} data-device={`${d.hospitalId}:${d.id}`}>
              {hospitalName && <td>{hospitalName(d.hospitalId)}</td>}
              <td>{d.label}</td>
              <td><code>{d.id}</code></td>
              <td title={d.userIds.map(userName).join(', ')}>{d.userIds.length > 4 ? t('devices.userCount', { n: d.userIds.length }) : d.userIds.map(userName).join(', ')}</td>
              <td>{when(d.registeredAt)}</td>
              <td><span className={`badge ${DEVICE_BADGE[d.status]}`}>{t(`device.${d.status}`)}</span></td>
              {actions && <td className="right">{actions(d)}</td>}
            </tr>
          ))}
          {devices.length === 0 && <tr><td colSpan={7} className="muted">{t('devices.none')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export function ChangeTable({ requests, hospitalName, userName, actions }: {
  requests: DeviceChangeRequestDto[];
  hospitalName?: (id: string) => string;
  userName: (id: string) => string;
  actions?: (r: DeviceChangeRequestDto) => ReactNode;
}) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr>
          {hospitalName && <th>{t('devices.hospital')}</th>}
          <th>{t('devices.staff')}</th><th>{t('devices.oldDevice')}</th><th>{t('devices.newDevice')}</th><th>{t('devices.reason')}</th><th>{t('devices.requestedAt')}</th><th>{t('consents.status')}</th>{actions && <th />}
        </tr></thead>
        <tbody>
          {requests.map((r) => (
            <tr key={r.id} data-change={r.id}>
              {hospitalName && <td>{hospitalName(r.hospitalId)}</td>}
              <td>{userName(r.userId)}</td>
              <td><code>{r.oldDeviceId}</code></td>
              <td>{r.newDeviceLabel} <code>{r.newDeviceId}</code></td>
              <td>{r.reason}{r.reviewNote ? ` — ${r.reviewNote}` : ''}</td>
              <td>{when(r.createdAt)}</td>
              <td><span className={`badge ${CHANGE_BADGE[r.status]}`}>{t(`change.${r.status}`)}</span></td>
              {actions && <td className="right">{actions(r)}</td>}
            </tr>
          ))}
          {requests.length === 0 && <tr><td colSpan={8} className="muted">{t('devices.noChanges')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
