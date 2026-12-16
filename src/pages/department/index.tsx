/* Department head: monitor the department. Today's queue, appointments per day, each doctor's load and revenue. Read only. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import DeptPage from '@/components/department/DeptPage';
import ErrorText from '@/components/ErrorText';
import type { DepartmentDayDto, DepartmentDto, StatusCountsDto } from '@/dto';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import { formatNpr } from '@/lib/money';
import { addDaysNpt, formatDateShort, nptToday } from '@/lib/time';

const PERIODS = [7, 14, 30] as const;

/** Appointments per day: one series, so one hue and no legend; the table below is the accessible view. */
function DayChart({ days }: { days: DepartmentDayDto[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.counts.total));
  const h = 140;
  const label = (i: number) => i === 0 || i === days.length - 1 || i === Math.floor((days.length - 1) / 2);
  const shown = hover !== null ? days[hover] : null;
  return (
    <figure style={{ margin: 0, position: 'relative' }} aria-label={t('overview.chartTitle')}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: h, borderBottom: '1px solid var(--line)', paddingTop: 18 }} onMouseLeave={() => setHover(null)}>
        {days.map((d, i) => (
          <div
            key={d.date}
            data-day={d.date}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            tabIndex={0}
            aria-label={`${formatDateShort(d.date)}: ${d.counts.total}`}
            style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'flex-end', cursor: 'default' }}
          >
            <div style={{
              width: '100%',
              height: `${(d.counts.total / max) * (h - 18)}px`,
              minHeight: d.counts.total > 0 ? 2 : 0,
              background: 'var(--blue)',
              opacity: hover === null || hover === i ? 1 : 0.55,
              borderRadius: '4px 4px 0 0',
              transition: 'opacity .2s',
            }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 2, marginTop: 4 }}>
        {days.map((d, i) => <div key={d.date} className="small muted" style={{ flex: 1, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'visible' }}>{label(i) ? formatDateShort(d.date) : ''}</div>)}
      </div>
      <span className="small muted" style={{ position: 'absolute', top: 0, left: 0 }}>{t('overview.max', { n: max })}</span>
      {shown && hover !== null && (
        <div role="status" className="panel" style={{
          position: 'absolute', top: 0, left: `${((hover + 0.5) / days.length) * 100}%`, transform: 'translateX(-50%)',
          padding: '8px 10px', margin: 0, pointerEvents: 'none', whiteSpace: 'nowrap', zIndex: 2, boxShadow: 'var(--shadow)',
        }}>
          <b>{formatDateShort(shown.date)}</b> · {t('overview.total', { n: shown.counts.total })}<br />
          <small className="muted">{t('status.COMPLETED')} {shown.counts.completed} · {t('status.NO_SHOW')} {shown.counts.noShow} · {t('status.CANCELLED')} {shown.counts.cancelled} · {t('status.BOOKED')} {shown.counts.booked}</small>
        </div>
      )}
    </figure>
  );
}

const waiting = (c: StatusCountsDto) => c.booked + c.checkedIn;

function Overview({ department }: { department: DepartmentDto }) {
  const today = nptToday(now());
  const [days, setDays] = useState<(typeof PERIODS)[number]>(14);
  const from = addDaysNpt(today, -(days - 1));
  const data = useQuery({
    queryKey: ['hospital', department.hospitalId, 'department-overview', department.id, from, today],
    queryFn: () => api.admin.departmentOverview({ departmentId: department.id }, { from, to: today }),
    refetchInterval: 30000,
  });
  const o = data.data;
  return (
    <>
      <p className="muted">{t('overview.intro')}</p>
      <ErrorText error={data.error} />
      {o && (
        <>
          <h3 className="list-title">{t('overview.today')}</h3>
          <div className="stats" id="overview-today">
            <div className="stat"><b data-kpi="today-total">{o.today.total}</b><span>{t('overview.kpi.total')}</span></div>
            <div className="stat"><b data-kpi="today-waiting">{waiting(o.today)}</b><span>{t('overview.kpi.waiting')}</span></div>
            <div className="stat"><b data-kpi="today-with-doctor">{o.today.inConsultation}</b><span>{t('overview.kpi.withDoctor')}</span></div>
            <div className="stat"><b data-kpi="today-completed">{o.today.completed}</b><span>{t('overview.kpi.completed')}</span></div>
            <div className="stat"><b>{o.today.noShow}</b><span>{t('overview.kpi.noShow')}</span></div>
            <div className="stat"><b>{o.today.cancelled}</b><span>{t('overview.kpi.cancelled')}</span></div>
          </div>

          <div className="toolbar" style={{ justifyContent: 'space-between' }}>
            <h3 className="list-title" style={{ margin: 0 }}>{t('overview.period', { n: days })}</h3>
            <div className="btn-row" role="group" aria-label={t('overview.periodPick')}>
              {PERIODS.map((n) => (
                <button key={n} type="button" className={`btn btn-sm ${n === days ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={n === days} onClick={() => setDays(n)}>{t('overview.days', { n })}</button>
              ))}
            </div>
          </div>
          <div className="stats">
            <div className="stat"><b data-kpi="period-total">{o.period.total}</b><span>{t('overview.kpi.appointments')}</span></div>
            <div className="stat"><b>{o.period.completed}</b><span>{t('overview.kpi.completed')}</span></div>
            <div className="stat"><b>{t('reports.percent', { n: Math.round(o.noShowRate * 1000) / 10 })}</b><span>{t('reports.noShow')}</span></div>
            <div className="stat"><b>{o.period.cancelled}</b><span>{t('overview.kpi.cancelled')}</span></div>
            <div className="stat"><b data-kpi="period-revenue">{formatNpr(o.revenuePaisa)}</b><span>{t('overview.kpi.revenue')}</span></div>
            <div className="stat"><b>{o.byDoctor.length}</b><span>{t('overview.kpi.doctors')}</span></div>
          </div>

          <div className="panel">
            <h4 style={{ marginTop: 0 }}>{t('overview.chartTitle')}</h4>
            <DayChart days={o.byDay} />
            <details style={{ marginTop: 12 }}>
              <summary className="small">{t('overview.tableView')}</summary>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>{t('slip.date')}</th><th>{t('overview.kpi.appointments')}</th><th>{t('status.COMPLETED')}</th><th>{t('status.NO_SHOW')}</th><th>{t('status.CANCELLED')}</th></tr></thead>
                  <tbody>
                    {o.byDay.map((d) => <tr key={d.date}><td>{formatDateShort(d.date)}</td><td>{d.counts.total}</td><td>{d.counts.completed}</td><td>{d.counts.noShow}</td><td>{d.counts.cancelled}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </details>
          </div>

          <h3 className="list-title">{t('overview.byDoctor')}</h3>
          <div className="panel">
            <div className="table-wrap">
              <table className="table" id="overview-doctors">
                <thead><tr><th>{t('slip.doctor')}</th><th>{t('overview.todayShort')}</th><th>{t('overview.kpi.appointments')}</th><th>{t('status.COMPLETED')}</th><th>{t('status.NO_SHOW')}</th><th>{t('overview.kpi.revenue')}</th></tr></thead>
                <tbody>
                  {o.byDoctor.map((d) => (
                    <tr key={d.doctorProfileId} data-overview-doctor={d.doctorProfileId}>
                      <td><b>{d.name}</b></td>
                      <td>{d.today.total}{waiting(d.today) > 0 && <small className="muted"> · {t('overview.waitingN', { n: waiting(d.today) })}</small>}</td>
                      <td>{d.counts.total}</td>
                      <td>{d.counts.completed}</td>
                      <td>{d.counts.noShow}</td>
                      <td>{formatNpr(d.revenuePaisa)}</td>
                    </tr>
                  ))}
                  {o.byDoctor.length === 0 && <tr><td colSpan={6} className="muted">{t('doctor.none')}</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}

export default function DepartmentOverview() {
  return <DeptPage title={t('department.nav.overview')}>{(department) => <Overview key={department.id} department={department} />}</DeptPage>;
}
