/* A yes/no dialog for an action that may fail; the error stays in the dialog. */
import { useState } from 'react';
import { t } from '@/i18n';
import { fullErrorMessage } from '@/lib/errors';
import { Modal } from '../Modal';

export default function ConfirmAction({ title, message, confirmLabel, confirmId, danger = true, onConfirm, onClose }: {
  title: string;
  message: string;
  confirmLabel: string;
  confirmId: string;
  danger?: boolean;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(fullErrorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={title}>
      <p>{message}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
        <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
        <button type="button" id={confirmId} className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy} onClick={run}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}
