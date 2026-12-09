/* A dialog that asks for a note (required or optional) and runs an action with it. */
import { useState, type FormEvent } from 'react';
import { t } from '@/i18n';
import { fullErrorMessage } from '@/lib/errors';
import { Modal } from '../Modal';

export default function NoteDialog({ title, message, label, required, submitLabel, danger = false, onSubmit, onClose }: {
  title: string;
  message?: string;
  label: string;
  required: boolean;
  submitLabel: string;
  danger?: boolean;
  onSubmit: (note: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (required && !note.trim()) {
      setError(t('doctors.noteRequired'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(note.trim());
      onClose();
    } catch (err) {
      setError(fullErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={title}>
      <form onSubmit={submit} noValidate>
        {message && <p className="muted">{message}</p>}
        <label className="field"><span>{label}</span>
          <textarea className="input" name="note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" id="review-cancel" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="review-submit" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>{submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}
