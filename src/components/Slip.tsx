/* Printable appointment slip, inline or in a dialog. */
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from '@/api';
import type { AppointmentDto, HospitalDto, InvoiceDto } from '@/dto';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';
import { Modal, useModal } from './Modal';
import { SourceBadge, StatusBadge } from './ui';
import { formatAddress } from '@/lib/address';

export function Slip({ appt: a, hospital, invoice }: { appt: AppointmentDto; hospital?: HospitalDto; invoice?: InvoiceDto }) {
  return (
    <div className="slip print-area">
      <div className="slip-head">
        <div>
          <strong>{hospital?.name ?? a.hospitalName}</strong>
          <br />
          {hospital && <small>{formatAddress(hospital.address)} · {hospital.phone}</small>}
        </div>
        {a.tokenNo !== undefined && <div className="slip-token"><small>{t('slip.token')}</small><b>{a.tokenNo}</b></div>}
      </div>
      <div className="slip-ref">{t('slip.reference')} <b>{a.ref}</b></div>
      <dl className="slip-grid">
        <dt>{t('slip.patient')}</dt><dd>{a.patientName}</dd>
        <dt>{t('slip.doctor')}</dt><dd>{a.doctorName}<br /><small>{a.departmentName}</small></dd>
        <dt>{t('slip.date')}</dt><dd>{formatDateBoth(nptDate(a.start))}</dd>
        <dt>{t('slip.time')}</dt><dd>{nptTime(a.start)}</dd>
        {invoice && (
          <>
            <dt>{t('slip.fee')}</dt>
            <dd>{formatNpr(invoice.totalPaisa)} · {t(`invoice.${invoice.status}`)}</dd>
          </>
        )}
        <dt>{t('slip.status')}</dt><dd><StatusBadge status={a.status} /> <SourceBadge source={a.source} /></dd>
      </dl>
      <p className="slip-note">{t('slip.note')}</p>
    </div>
  );
}

/** A slip that looks up the hospital and the invoice it needs. */
export function SlipLoader({ appt, invoice }: { appt: AppointmentDto; invoice?: InvoiceDto }) {
  const hospital = useQuery({ queryKey: ['public', 'hospital', appt.hospitalId], queryFn: () => api.booking.getHospital({ hospitalId: appt.hospitalId }) });
  const inv = useQuery({
    queryKey: ['invoice', appt.invoiceId],
    queryFn: async () => (await api.billing.getInvoice({ invoiceId: appt.invoiceId })).invoice,
    enabled: !invoice,
  });
  return <Slip appt={appt} hospital={hospital.data} invoice={invoice ?? inv.data} />;
}

export function useShowSlip() {
  const { open } = useModal();
  return useCallback((a: AppointmentDto) => {
    open(() => (
      <Modal
        title={t('slip.title')}
        actions={[
          { label: t('common.close'), cls: 'btn-ghost' },
          { label: t('slip.print'), cls: 'btn-primary', onClick: () => { window.print(); return false; } },
        ]}
      >
        <SlipLoader appt={a} />
      </Modal>
    ));
  }, [open]);
}
