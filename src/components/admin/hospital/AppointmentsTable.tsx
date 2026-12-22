import Link from 'next/link';
import { useRouter } from 'next/router';
import { SourceBadge, StatusBadge } from '@/components/ui';
import type { AppointmentDto } from '@/dto';
import { t } from '@/i18n';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';

/** Appointments; `patientLinks` makes each row open the patient's page. */
export default function AppointmentsTable({ rows, patientLinks = false, loaded }: { rows: AppointmentDto[]; patientLinks?: boolean; loaded: boolean }) {
  const router = useRouter();
  return (
    <div className="table-wrap">
      <table className="table" data-table="appointments">
        <thead><tr><th>{t('slip.date')}</th>{patientLinks && <th>{t('slip.patient')}</th>}<th>{t('slip.doctor')}</th><th>{t('pdoctors.department')}</th><th>{t('slip.reference')}</th><th>{t('appointments.source')}</th><th>{t('consents.status')}</th></tr></thead>
        <tbody>
          {rows.map((a) => {
            const href = `/platform/hospitals/${a.hospitalId}/patients/${a.patientId}`;
            return (
              <tr key={a.id} data-appt={a.id} className={patientLinks ? 'row-link' : undefined}
                onClick={patientLinks ? (e) => { if (!(e.target as HTMLElement).closest('a')) router.push(href); } : undefined}>
                <td>{formatDateBoth(nptDate(a.start))}<br /><small className="muted">{nptTime(a.start)}{a.tokenNo !== undefined ? ` · ${t('slip.token')} ${a.tokenNo}` : ''}</small></td>
                {patientLinks && <td><Link href={href}><b>{a.patientName ?? a.patientId}</b></Link></td>}
                <td>{a.doctorName}</td>
                <td>{a.departmentName}</td>
                <td>{a.ref}</td>
                <td><SourceBadge source={a.source} /></td>
                <td><StatusBadge status={a.status} /></td>
              </tr>
            );
          })}
          {loaded && rows.length === 0 && <tr><td colSpan={7} className="muted">{t('phospital.noAppointments')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
