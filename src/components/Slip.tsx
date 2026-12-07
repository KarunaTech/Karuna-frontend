/* Printable appointment slip, inline or in a dialog. */
import { useCallback } from 'react';
import * as Store from '@/lib/store';
import { fmtDate, fmtTime } from '@/lib/format';
import type { Appointment } from '@/lib/types';
import { Modal, useModal } from './Modal';
import { SourceBadge, StatusBadge } from './ui';

export function Slip({ appt: a }: { appt: Appointment }) {
  const h = Store.hospital(a.hospitalId);
  const d = Store.doctor(a.doctorId);
  const dept = Store.department(a.departmentId);
  return (
    <div className="slip print-area">
      <div className="slip-head">
        <div>
          <strong>{h?.name}</strong>
          <br />
          <small>{h?.address} · {h?.phone}</small>
        </div>
        <div className="slip-token"><small>Token</small><b>{a.token}</b></div>
      </div>
      <div className="slip-ref">Booking reference <b>{a.ref}</b></div>
      <dl className="slip-grid">
        <dt>Patient</dt>
        <dd>{a.patient.name}{a.patient.age ? `, ${a.patient.age} yrs` : ''}{a.patient.gender ? ` · ${a.patient.gender}` : ''}</dd>
        <dt>Phone</dt><dd>{a.patient.phone}</dd>
        <dt>Doctor</dt><dd>{d?.name}<br /><small>{dept?.name}</small></dd>
        <dt>Date</dt><dd>{fmtDate(a.date)}</dd>
        <dt>Time</dt><dd>{fmtTime(a.time)}</dd>
        <dt>Status</dt><dd><StatusBadge status={a.status} /> <SourceBadge source={a.source} /></dd>
      </dl>
      <p className="slip-note">Please arrive 15 minutes before your time and show this reference at the front desk.</p>
    </div>
  );
}

export function useShowSlip() {
  const { open } = useModal();
  return useCallback((a: Appointment | null, title = 'Appointment slip') => {
    if (!a) return;
    open(() => (
      <Modal
        title={title}
        actions={[
          { label: 'Close', cls: 'btn-ghost' },
          { label: 'Print', cls: 'btn-primary', onClick: () => { window.print(); return false; } },
        ]}
      >
        <Slip appt={a} />
      </Modal>
    ));
  }, [open]);
}
