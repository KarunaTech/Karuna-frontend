/* Vitals of the visit; saving replaces the previous reading. */
import { useState, type FormEvent } from 'react';
import { useReportDirty, type DirtyReporter } from './dirty';
import { api } from '@/api';
import type { RecordVitalsRequest, VitalsDto } from '@/dto';
import { t, type MessageKey } from '@/i18n';
import { bad } from '../admin/form';
import ErrorText from '../ErrorText';
import { useVisitAction } from './useVisitAction';

const FIELDS = ['bpSys', 'bpDia', 'pulse', 'tempC', 'weightKg', 'spo2'] as const;

export default function VitalsForm({ hospitalId, visitId, vitals, closed, onDirty }: { hospitalId: string; visitId: string; vitals?: VitalsDto; closed: boolean; onDirty?: DirtyReporter }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f, vitals?.[f] === undefined ? '' : String(vitals[f])])));
  const save = useVisitAction(hospitalId, (body: RecordVitalsRequest) => api.clinical.recordVitals({ visitId }, body), () => t('visit.vitalsSaved'));

  useReportDirty(onDirty, !closed && FIELDS.some((f) => values[f].trim() !== (vitals?.[f] === undefined ? '' : String(vitals[f]))));

  if (closed) {
    return vitals ? (
      <dl className="slip-grid" id="vitals-readonly">
        {FIELDS.map((f) => vitals[f] !== undefined && <div key={f} style={{ display: 'contents' }}><dt>{t(`visit.${f}` as MessageKey)}</dt><dd>{vitals[f]}</dd></div>)}
      </dl>
    ) : <p className="muted">{t('visit.vitalsNone')}</p>;
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const body: RecordVitalsRequest = {};
    for (const f of FIELDS) if (values[f].trim() !== '') body[f] = Number(values[f]);
    save.mutate(body);
  };
  return (
    <form id="vitals-form" onSubmit={onSubmit} noValidate>
      <div className="form-grid">
        {FIELDS.map((f) => (
          <label className="field" key={f}><span>{t(`visit.${f}` as MessageKey)}</span>
            <input className="input" name={f} inputMode="decimal" value={values[f]} onChange={(e) => setValues({ ...values, [f]: e.target.value })} {...bad(save.error, f)} />
          </label>
        ))}
      </div>
      <ErrorText error={save.error} />
      <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button type="submit" id="vitals-save" className="btn btn-primary btn-sm" disabled={save.isPending}>{t('visit.vitalsSave')}</button>
      </div>
    </form>
  );
}
