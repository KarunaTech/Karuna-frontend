import type { PaymentMethod } from '@/dto';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';

type Online = Exclude<PaymentMethod, 'CASH'>;

/** Online payments are wallets only; cash is taken at the hospital desk. */
export const ONLINE_METHODS: Online[] = ['ESEWA', 'KHALTI', 'FONEPAY'];
/** What a receptionist can take: cash first, then the wallets. */
export const DESK_METHODS: PaymentMethod[] = ['CASH', ...ONLINE_METHODS];

export default function PaymentStep<M extends PaymentMethod = Online>({ feePaisa, method, onChange, methods }: {
  feePaisa: number;
  method: M;
  onChange: (m: M) => void;
  /** Methods offered; wallets only unless the caller is staff. */
  methods?: M[];
}) {
  const offered = methods ?? (ONLINE_METHODS as M[]);
  return (
    <fieldset className="field pay-method">
      <legend><span>{t('pay.method')}</span></legend>
      <div className="seg" role="radiogroup">
        {offered.map((m) => (
          <label key={m}>
            <input type="radio" name="method" value={m} checked={method === m} onChange={() => onChange(m)} />
            <span>{t(`pay.${m}`)}</span>
          </label>
        ))}
      </div>
      <p className="muted small">{t('pay.total')} <b>{formatNpr(feePaisa)}</b> · {t(method === 'CASH' ? 'pay.cashNote' : 'pay.simulated')}</p>
    </fieldset>
  );
}
