/* A doctor's fee, booking mode, weekly sessions and whether patients can book them. Changes go live at once. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { BookingMode, DepartmentDoctorDto, ScheduleSessionDto, Weekday } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { formatNpr, toPaisa } from '@/lib/money';
import { bad } from '../admin/form';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';

const WEEKDAYS: Weekday[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

interface Row {
  start: string;
  end: string;
  slotMinutes: string;
  tokenLimit: string;
}

const blankRow = (): Row => ({ start: '09:00', end: '13:00', slotMinutes: '15', tokenLimit: '20' });
const fromSession = (s: ScheduleSessionDto): Row => ({ start: s.start, end: s.end, slotMinutes: String(s.slotMinutes ?? 15), tokenLimit: String(s.tokenLimit ?? 20) });

export default function ScheduleDialog({ entry, onClose }: { entry: DepartmentDoctorDto; onClose: () => void }) {
  const { profile, approval, assignment } = entry;
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [fee, setFee] = useState(String(assignment.feePaisa / 100));
  const [mode, setMode] = useState<BookingMode>(assignment.mode);
  const [active, setActive] = useState(assignment.active);
  const [days, setDays] = useState<Record<Weekday, Row[]>>(() => {
    const out = Object.fromEntries(WEEKDAYS.map((d) => [d, [] as Row[]])) as Record<Weekday, Row[]>;
    for (const d of assignment.schedule.days) out[d.weekday] = d.sessions.map(fromSession);
    return out;
  });
  const [invalid, setInvalid] = useState(false);

  const setRow = (d: Weekday, i: number, patch: Partial<Row>) => setDays((all) => ({ ...all, [d]: all[d].map((r, j) => (j === i ? { ...r, ...patch } : r)) }));

  let feePaisa: number | null = null;
  try {
    feePaisa = toPaisa(fee);
    if (feePaisa < 0) feePaisa = null;
  } catch {
    feePaisa = null;
  }

  const save = useMutation({
    mutationFn: (body: Parameters<typeof api.doctor.upsertAssignment>[1]) => api.doctor.upsertAssignment({ departmentId: assignment.departmentId, doctorProfileId: profile.id }, body),
    onSuccess: () => {
      toast(t('schedule.saved'), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      queryClient.invalidateQueries({ queryKey: ['public'] });
      onClose();
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const sessions = (r: Row): ScheduleSessionDto => (mode === 'SLOT' ? { start: r.start, end: r.end, slotMinutes: Number(r.slotMinutes) } : { start: r.start, end: r.end, tokenLimit: Number(r.tokenLimit) });
    const chosen = WEEKDAYS.filter((d) => days[d].length > 0);
    const rows = chosen.flatMap((d) => days[d]);
    const ok = feePaisa !== null && rows.every((r) => r.start && r.end && r.start < r.end && Number.isInteger(Number(mode === 'SLOT' ? r.slotMinutes : r.tokenLimit)) && Number(mode === 'SLOT' ? r.slotMinutes : r.tokenLimit) > 0);
    setInvalid(!ok);
    if (!ok || feePaisa === null) return;
    save.mutate({ feePaisa, mode, active, schedule: { days: chosen.map((d) => ({ weekday: d, sessions: days[d].map(sessions) })) } });
  };

  return (
    <Modal title={t('schedule.title', { name: profile.name })} wide>
      <form id="schedule-form" onSubmit={onSubmit} noValidate>
        <div className="btn-row" style={{ alignItems: 'flex-end' }}>
          <label className="field"><span>{t('schedule.fee')}</span>
            <input className="input" name="fee" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} aria-invalid={feePaisa === null ? true : undefined} {...bad(save.error, 'feePaisa')} />
          </label>
          <p className="muted small" style={{ margin: '0 0 10px' }}>{feePaisa !== null ? formatNpr(feePaisa) : ''}</p>
        </div>
        <fieldset className="field pay-method">
          <legend><span>{t('schedule.mode')}</span></legend>
          <div className="seg" role="radiogroup">
            {(['SLOT', 'TOKEN'] as BookingMode[]).map((m) => (
              <label key={m}>
                <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} />
                <span>{t(`schedule.mode.${m}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="table-wrap">
          <table className="table">
            <tbody>
              {WEEKDAYS.map((d) => (
                <tr key={d} data-weekday={d}>
                  <td style={{ width: 150 }}>
                    <label style={{ cursor: 'pointer' }}>
                      <input type="checkbox" name={`day-${d}`} checked={days[d].length > 0} onChange={(e) => setDays((all) => ({ ...all, [d]: e.target.checked ? [blankRow()] : [] }))} /> {t(`weekday.${d}`)}
                    </label>
                  </td>
                  <td>
                    {days[d].length === 0 && <span className="muted">{t('schedule.off')}</span>}
                    {days[d].map((r, i) => (
                      <div key={i} className="btn-row" style={{ alignItems: 'center', marginBottom: 6 }}>
                        <input className="input" type="time" aria-label={t('schedule.start')} value={r.start} onChange={(e) => setRow(d, i, { start: e.target.value })} style={{ width: 'auto' }} />
                        <span>–</span>
                        <input className="input" type="time" aria-label={t('schedule.end')} value={r.end} onChange={(e) => setRow(d, i, { end: e.target.value })} style={{ width: 'auto' }} />
                        {mode === 'SLOT' ? (
                          <input className="input" type="number" min={1} aria-label={t('schedule.slotMinutes')} placeholder={t('schedule.slotMinutes')} value={r.slotMinutes} onChange={(e) => setRow(d, i, { slotMinutes: e.target.value })} style={{ width: 110 }} />
                        ) : (
                          <input className="input" type="number" min={1} aria-label={t('schedule.tokenLimit')} placeholder={t('schedule.tokenLimit')} value={r.tokenLimit} onChange={(e) => setRow(d, i, { tokenLimit: e.target.value })} style={{ width: 110 }} />
                        )}
                        <small className="muted">{t(mode === 'SLOT' ? 'schedule.minutesEach' : 'schedule.tokensMax')}</small>
                        <button type="button" className="btn btn-ghost btn-sm" aria-label={t('schedule.removeSession')} onClick={() => setDays((all) => ({ ...all, [d]: all[d].filter((_, j) => j !== i) }))}>✕</button>
                      </div>
                    ))}
                    {days[d].length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDays((all) => ({ ...all, [d]: [...all[d], blankRow()] }))}>{t('schedule.addSession')}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <label className="chip" style={{ cursor: 'pointer', marginTop: 14 }}>
          <input type="checkbox" name="active" checked={active} onChange={(e) => setActive(e.target.checked)} /> {t('schedule.active')}
        </label>
        {approval.status !== 'APPROVED' && <p className="muted small">{t('schedule.notApproved', { status: t(`dprofile.${approval.status}`) })}</p>}
        {invalid && <p className="form-error" role="alert">{t('schedule.invalid')}</p>}
        <ErrorText error={save.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="schedule-save" className="btn btn-primary" disabled={save.isPending}>{t('common.save')}</button>
        </div>
      </form>
    </Modal>
  );
}
