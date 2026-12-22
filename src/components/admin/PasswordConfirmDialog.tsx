/* Asks the signed-in admin for their password (and optionally a reason) before a serious action such as
   deactivating a hospital or a subscription plan. A wrong password keeps the dialog open with the error. */
import { useState, type FormEvent } from 'react';
import { ApiError } from '@/api';
import { t } from '@/i18n';
import { fullErrorMessage } from '@/lib/errors';
import { Modal } from '../Modal';

export default function PasswordConfirmDialog({ title, message, confirmLabel, confirmId, withReason = false, onConfirm, onClose }: {
  title: string;
  message: string;
  confirmLabel: string;
  confirmId: string;
  /** Also ask for an optional reason, kept with the change. */
  withReason?: boolean;
  onConfirm: (password: string, reason: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password) {
      setPasswordError(t('confirmPassword.required'));
      return;
    }
    setPasswordError(null);
    setBusy(true);
    try {
      await onConfirm(password, reason.trim());
      onClose();
    } catch (err) {
      const field = err instanceof ApiError ? err.fieldErrors?.password : undefined;
      if (field) setPasswordError(field);
      else setError(fullErrorMessage(err));
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <Modal title={title}>
      <form id="password-confirm" onSubmit={submit} noValidate style={{ display: 'grid', gap: 12 }}>
        <p className="notice notice-warn" style={{ margin: 0 }}>{message}</p>
        {withReason && (
          <label className="field"><span>{t('confirmPassword.reason')} <small className="muted">({t('org.optional')})</small></span>
            <textarea className="input" name="reason" rows={2} value={reason} placeholder={t('confirmPassword.reasonPh')} onChange={(e) => setReason(e.target.value)} />
          </label>
        )}
        <label className="field"><span>{t('confirmPassword.label')}<b className="req" aria-hidden="true"> *</b></span>
          <input className="input" name="password" type="password" autoComplete="current-password" autoFocus value={password}
            onChange={(e) => setPassword(e.target.value)} aria-invalid={passwordError ? true : undefined} />
          {passwordError ? <small className="field-error">{passwordError}</small> : <small className="field-hint">{t('confirmPassword.hint')}</small>}
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id={confirmId} className="btn btn-danger" disabled={busy}>{confirmLabel}</button>
        </div>
      </form>
    </Modal>
  );
}
