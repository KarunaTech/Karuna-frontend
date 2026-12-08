/* Clinical note: every save appends a version; earlier versions are listed read-only. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import { t } from '@/i18n';
import { useReportDirty, type DirtyReporter } from './dirty';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';
import ErrorText from '../ErrorText';
import { useVisitAction } from './useVisitAction';

export default function NoteEditor({ hospitalId, visitId, closed, onDirty }: { hospitalId: string; visitId: string; closed: boolean; onDirty?: DirtyReporter }) {
  const versions = useQuery({ queryKey: ['hospital', hospitalId, 'visit', visitId, 'notes'], queryFn: () => api.clinical.noteVersions({ visitId }) });
  const list = versions.data ?? [];
  const latest = list[0];
  // The draft starts from the latest version and is then the doctor's own until a save.
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? latest?.text ?? '';
  const save = useVisitAction(hospitalId, (body: string) => api.clinical.saveNote({ visitId }, { text: body }), (n) => t('visit.noteSaved', { n: n.version }), (n) => setDraft((d) => (d === n.text ? null : d))); // text typed while the save was pending stays
  useReportDirty(onDirty, !closed && draft !== null && draft !== (latest?.text ?? ''));

  return (
    <div>
      {!closed && (
        <form id="note-form" onSubmit={(e) => { e.preventDefault(); save.mutate(text); }} noValidate>
          <label className="field"><span>{t('visit.note')}</span>
            <textarea className="input" id="note-text" name="text" rows={5} value={text} onChange={(e) => setDraft(e.target.value)} />
          </label>
          <ErrorText error={save.error} />
          <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="submit" id="note-save" className="btn btn-primary btn-sm" disabled={save.isPending || !text.trim() || text === latest?.text}>{t('visit.noteSave')}</button>
          </div>
        </form>
      )}
      <h4>{t('visit.noteVersions')}</h4>
      <p className="muted small">{t('visit.noteVersionsHint')}</p>
      <ErrorText error={versions.error} />
      <ul className="history" id="note-versions">
        {list.map((n) => (
          <li key={n.id} data-note-version={n.version}>
            <b>{t('visit.noteVersion', { n: n.version })}</b>
            <span>{formatDateBoth(nptDate(n.createdAt))} · {nptTime(n.createdAt)}</span>
            <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{n.text}</p>
          </li>
        ))}
        {versions.isSuccess && list.length === 0 && <li className="muted">{t('visit.noteNone')}</li>}
      </ul>
    </div>
  );
}
