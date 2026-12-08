/* Record the outstanding balance of an invoice as paid (cash or a wallet). */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { InvoiceDto, PaymentMethod } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { formatNpr } from '@/lib/money';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { DESK_METHODS } from '../patient/PaymentStep';
import { useToast } from '../Toast';

export default function PaymentDialog({ invoice, patientName, onClose }: { invoice: InvoiceDto; patientName: string; onClose: () => void }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const due = invoice.totalPaisa - invoice.paidPaisa;
  const pay = useMutation({
    mutationFn: () => api.billing.recordPayment({ invoiceId: invoice.id }, { method, amountPaisa: due }),
    onSuccess: () => {
      toast(t('billing.recorded', { amount: formatNpr(due), name: patientName }), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      onClose();
    },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    pay.mutate();
  };
  return (
    <Modal title={t('billing.recordTitle', { name: patientName })}>
      <form id="payment-form" onSubmit={onSubmit} noValidate>
        <p>{t('billing.due')} <b>{formatNpr(due)}</b></p>
        <fieldset className="field pay-method">
          <legend><span>{t('pay.method')}</span></legend>
          <div className="seg" role="radiogroup">
            {DESK_METHODS.map((m) => (
              <label key={m}>
                <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} />
                <span>{t(`pay.${m}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <ErrorText error={pay.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="payment-save" className="btn btn-primary" disabled={pay.isPending}>{t('billing.record')}</button>
        </div>
      </form>
    </Modal>
  );
}
