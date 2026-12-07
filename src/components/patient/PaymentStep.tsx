import type { PaymentMethod } from '@/dto';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';

/** Online payments are wallets only; cash is taken at the hospital desk. */
export const ONLINE_METHODS: Exclude<PaymentMethod, 'CASH'>[] = ['ESEWA', 'KHALTI', 'FONEPAY'];

export default function PaymentStep({ feePaisa, method, onChange }: {
  feePaisa: number;
  method: Exclude<PaymentMethod, 'CASH'>;
  onChange: (m: Exclude<PaymentMethod, 'CASH'>) => void;
}) {
  return (
    <fieldset className="field pay-method">
      <legend><span>{t('pay.method')}</span></legend>
      <div className="seg" role="radiogroup">
        {ONLINE_METHODS.map((m) => (
          <label key={m}>
            <input type="radio" name="method" value={m} checked={method === m} onChange={() => onChange(m)} />
            <span>{t(`pay.${m}`)}</span>
          </label>
        ))}
      </div>
      <p className="muted small">{t('pay.total')} <b>{formatNpr(feePaisa)}</b> · {t('pay.simulated')}</p>
    </fieldset>
  );
}
