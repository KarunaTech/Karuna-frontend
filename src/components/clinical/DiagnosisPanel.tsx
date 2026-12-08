/* Diagnoses of the visit; each is added once and not edited. */
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { DiagnosisDto } from '@/dto';
import { t } from '@/i18n';
import { useReportDirty, type DirtyReporter } from './dirty';
import { bad } from '../admin/form';
import ErrorText from '../ErrorText';
import { useVisitAction } from './useVisitAction';

export default function DiagnosisPanel({ hospitalId, visitId, diagnoses, closed, onDirty }: { hospitalId: string; visitId: string; diagnoses: DiagnosisDto[]; closed: boolean; onDirty?: DirtyReporter }) {
  const [code, setCode] = useState('');
  const [text, setText] = useState('');
  const add = useVisitAction(hospitalId, () => api.clinical.addDiagnosis({ visitId }, { code: code.trim() || undefined, text: text.trim() }), () => t('visit.dxAdded'), () => {
    setCode('');
    setText('');
  });
  useReportDirty(onDirty, !closed && (!!text.trim() || !!code.trim()));
  return (
    <div>
      <ul className="history" id="dx-list">
        {diagnoses.map((d) => <li key={d.id} data-dx={d.id}><b>{d.text}</b>{d.code && <span>{d.code}</span>}</li>)}
        {diagnoses.length === 0 && <li className="muted">{t('visit.dxNone')}</li>}
      </ul>
      {!closed && (
        <form id="dx-form" onSubmit={(e: FormEvent) => { e.preventDefault(); add.mutate(undefined); }} noValidate>
          <div className="form-grid">
            <label className="field"><span>{t('visit.dxText')}</span>
              <input className="input" name="text" value={text} onChange={(e) => setText(e.target.value)} {...bad(add.error, 'text')} />
            </label>
            <label className="field"><span>{t('visit.dxCode')}</span>
              <input className="input" name="code" value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
          </div>
          <ErrorText error={add.error} />
          <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="submit" id="dx-add" className="btn btn-primary btn-sm" disabled={add.isPending || !text.trim()}>{t('visit.dxAdd')}</button>
          </div>
        </form>
      )}
    </div>
  );
}
