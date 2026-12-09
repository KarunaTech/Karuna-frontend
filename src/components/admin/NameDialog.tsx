import { useState, type FormEvent } from 'react';
import { t } from '@/i18n';
import { fullErrorMessage } from '@/lib/errors';
import { Modal } from '../Modal';

/** Asks for one line of text (e.g. a desk name) and runs an action with it. */
export default function NameDialog({ title, label, initial = '', submitLabel, onSubmit, onClose }: {
  title: string;
  label: string;
  initial?: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(name.trim());
      onClose();
    } catch (err) {
      setError(fullErrorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={title}>
      <form id="name-form" onSubmit={submit} noValidate>
        <label className="field"><span>{label}</span>
          <input className="input" name="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={error ? true : undefined} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="name-submit" className="btn btn-primary" disabled={busy}>{submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}
