/* Client admin: report for a period, and this hospital's audit log. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import AuditTable from '@/components/admin/AuditTable';
import Pager from '@/components/admin/Pager';
import ErrorText from '@/components/ErrorText';
import type { PaymentMethod, ReportCountDto } from '@/dto';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { useHospitalId } from '@/lib/hospital-data';
import { formatNpr } from '@/lib/money';
import { addDaysNpt, formatDateBoth, nptToday } from '@/lib/time';

const METHODS: PaymentMethod[] = ['ESEWA', 'KHALTI', 'FONEPAY', 'CASH'];
const SIZE = 20;

function Counts({ title, rows }: { title: string; rows: ReportCountDto[] }) {
  return (
    <div className="panel">
      <h3>{title}</h3>
      <div className="table-wrap">
        <table className="table">
          <tbody>
            {rows.map((r) => <tr key={r.key}><td>{r.label}</td><td className="right"><b>{r.count}</b></td></tr>)}
            {rows.length === 0 && <tr><td className="muted">{t('reports.none')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function HospitalReports() {
  const hospitalId = useHospitalId();
  const today = nptToday(now());
  const [from, setFrom] = useState(() => addDaysNpt(today, -30));
  const [to, setTo] = useState(today);
  const [action, setAction] = useState('');
  const [page, setPage] = useState(0);
  const report = useQuery({
    queryKey: ['hospital', hospitalId, 'report', from, to],
    queryFn: () => api.admin.report({ hospitalId }, { from, to }),
    enabled: !!hospitalId && !!from && !!to,
  });
  const q = { action: action.trim() || undefined, page, size: SIZE };
  const log = useQuery({ queryKey: ['hospital', hospitalId, 'audit', q], queryFn: () => api.admin.auditLog({ hospitalId }, q), enabled: !!hospitalId });
  const r = report.data;
  const total = r ? METHODS.reduce((sum, m) => sum + r.revenueByMethodPaisa[m], 0) : 0;

  return (
    <AdminPage position="CLIENT_ADMIN" title={t('hospital.nav.reports')}>
      <div className="toolbar">
        <label className="field"><span>{t('reports.from')}</span><input className="input" type="date" name="from" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field"><span>{t('reports.to')}</span><input className="input" type="date" name="to" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        {from && to && <span className="muted small">{formatDateBoth(from)} – {formatDateBoth(to)}</span>}
      </div>
      <ErrorText error={report.error} />
      {r && (
        <div id="report-result">
          <div className="stats">
            <div className="stat"><b>{r.appointmentsByDepartment.reduce((n, x) => n + x.count, 0)}</b><span>{t('reports.appointments')}</span></div>
            <div className="stat"><b className="money">{formatNpr(total)}</b><span>{t('reports.revenue')}</span></div>
            <div className="stat"><b>{t('reports.percent', { n: Math.round(r.noShowRate * 1000) / 10 })}</b><span>{t('reports.noShow')}</span></div>
          </div>
          <div className="grid-2">
            <Counts title={t('reports.byDepartment')} rows={r.appointmentsByDepartment} />
            <Counts title={t('reports.byDoctor')} rows={r.appointmentsByDoctor} />
          </div>
          <div className="panel">
            <h3>{t('reports.byMethod')}</h3>
            <div className="table-wrap">
              <table className="table">
                <tbody>
                  {METHODS.map((m) => <tr key={m}><td>{t(`pay.${m}`)}</td><td className="right">{formatNpr(r.revenueByMethodPaisa[m])}</td></tr>)}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      <h3 className="list-title">{t('reports.auditTitle')}</h3>
      <div className="toolbar">
        <input className="input" aria-label={t('audit.action')} placeholder={t('audit.action')} value={action} onChange={(e) => { setAction(e.target.value.toUpperCase()); setPage(0); }} />
      </div>
      <ErrorText error={log.error} />
      <div className="panel">
        <AuditTable rows={log.data?.items ?? []} />
        <Pager page={page} size={SIZE} total={log.data?.total ?? 0} onPage={setPage} />
      </div>
    </AdminPage>
  );
}
