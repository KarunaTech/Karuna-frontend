import type { AuditLogDto } from '@/dto';
import { t } from '@/i18n';
import { when } from './DeviceTables';

export default function AuditTable({ rows, hospitalName }: { rows: AuditLogDto[]; hospitalName?: (id: string) => string }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr>
          <th>{t('audit.at')}</th><th>{t('audit.user')}</th>{hospitalName && <th>{t('devices.hospital')}</th>}
          <th>{t('audit.action')}</th><th>{t('audit.entity')}</th><th>{t('audit.patient')}</th><th>{t('devices.deviceId')}</th>
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{when(r.at)}</td>
              <td>{r.userName ?? (r.userId || '—')}{r.userName && <><br /><small className="muted">{r.userId}</small></>}</td>
              {hospitalName && <td>{r.hospitalId ? hospitalName(r.hospitalId) : '—'}</td>}
              <td><span className="badge b-outline">{r.action}</span></td>
              <td>{r.entity} <small className="muted">{r.entityId}</small></td>
              <td>{r.patientName ?? r.patientId ?? '—'}</td>
              <td>{r.deviceId ? <code>{r.deviceId}</code> : '—'}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={7} className="muted">{t('audit.none')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
