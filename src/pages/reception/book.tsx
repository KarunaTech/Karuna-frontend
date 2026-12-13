/* Reception: book a walk-in or phone patient. Find or register the patient, choose doctor and time, take payment. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import PaymentStep, { DESK_METHODS } from '@/components/patient/PaymentStep';
import ErrorText from '@/components/ErrorText';
import PatientPicker from '@/components/reception/PatientPicker';
import ReceptionPage from '@/components/reception/ReceptionPage';
import { SlipLoader } from '@/components/Slip';
import SlotPicker, { type SlotChoice } from '@/components/SlotPicker';
import { useToast } from '@/components/Toast';
import { Avatar } from '@/components/ui';
import type { AppointmentDto, AppointmentSource, InvoiceDto, PatientDto, PaymentMethod, ReceptionDeskDto } from '@/dto';
import { t } from '@/i18n';
import { useAvailability } from '@/lib/availability';
import { useHospitalId } from '@/lib/hospital-data';
import { formatNpr } from '@/lib/money';
import { scheduleText } from '@/lib/patient';

interface Booked {
  appointment: AppointmentDto;
  invoice: InvoiceDto;
}

function Book({ desk, departments }: { desk: ReceptionDeskDto; departments: { id: string; name: string }[] }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [patient, setPatient] = useState<PatientDto | null>(null);
  const [deptId, setDeptId] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [choice, setChoice] = useState<SlotChoice>({ date: null, start: null });
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [source, setSource] = useState<Exclude<AppointmentSource, 'ONLINE'>>('WALK_IN');
  const [booked, setBooked] = useState<Booked | null>(null);
  const [partial, setPartial] = useState(false);

  const doctors = useQuery({
    queryKey: ['hospital', hospitalId, 'department-doctors', deptId],
    queryFn: () => api.doctor.listForDepartment({ departmentId: deptId }),
    enabled: !!deptId,
  });
  const bookable = (doctors.data ?? []).filter((d) => d.assignment.active && d.approval.status === 'APPROVED');
  const selected = bookable.find((d) => d.assignment.id === assignmentId);
  const avail = useAvailability(selected?.assignment.id);

  const book = useMutation({
    mutationFn: async (): Promise<Booked> => {
      if (!patient || !selected || !choice.start) throw new Error('incomplete');
      const hold = await api.booking.createHold({ assignmentId: selected.assignment.id, start: choice.start, patientId: patient.id });
      let result;
      try {
        result = await api.booking.confirm({ holdId: hold.id, payment: { method }, source });
      } catch (e) {
        await api.booking.releaseHold({ holdId: hold.id }).catch(() => undefined);
        throw e;
      }
      if (method !== 'CASH') return { appointment: result.appointment, invoice: result.invoice };
      // Cash is taken at the desk: the invoice stays unpaid until the payment is recorded.
      try {
        const detail = await api.billing.recordPayment({ invoiceId: result.invoice.id }, { method: 'CASH', amountPaisa: result.invoice.totalPaisa });
        return { appointment: result.appointment, invoice: detail.invoice };
      } catch (e) {
        queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
        queryClient.invalidateQueries({ queryKey: ['public'] });
        setBooked({ appointment: result.appointment, invoice: result.invoice });
        setPartial(true);
        throw e;
      }
    },
    onSuccess: (r) => {
      setBooked({ appointment: r.appointment, invoice: r.invoice });
      setPartial(false);
      toast(t('book.booked', { ref: r.appointment.ref }), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      queryClient.invalidateQueries({ queryKey: ['public'] });
    },
    onError: () => {
      queryClient.invalidateQueries({ queryKey: ['public', 'availability'] });
    },
  });

  const reset = () => {
    setPatient(null);
    setDeptId('');
    setAssignmentId('');
    setChoice({ date: null, start: null });
    setMethod('CASH');
    setSource('WALK_IN');
    setBooked(null);
    setPartial(false);
    book.reset();
  };

  if (booked) {
    return (
      <div className="panel" id="book-done">
        <h3>{t(partial ? 'book.bookedUnpaid' : 'book.bookedTitle')}</h3>
        <ErrorText error={book.error} />
        <div className="slip-wrap"><SlipLoader appt={booked.appointment} invoice={booked.invoice} /></div>
        <div className="btn-row" style={{ justifyContent: 'center', marginTop: 16 }}>
          <button className="btn btn-outline" id="print-slip" onClick={() => window.print()}>{t('slip.print')}</button>
          <button className="btn btn-primary" id="book-another" onClick={reset}>{t('reception.bookAnother')}</button>
        </div>
      </div>
    );
  }

  const ready = !!patient && !!selected && !!choice.start;
  return (
    <>
      <div className="panel">
        <h3>{t('book.step.patient')}</h3>
        {patient ? (
          <div className="btn-row" style={{ alignItems: 'center' }} id="chosen-patient">
            <Avatar name={patient.name} small />
            <div><b>{patient.name}</b><br /><small className="muted">{patient.phone}</small></div>
            <button className="btn btn-ghost btn-sm" onClick={() => setPatient(null)}>{t('book.change')}</button>
          </div>
        ) : <PatientPicker onPick={setPatient} />}
      </div>

      <div className="panel">
        <h3>{t('book.step.doctor')}</h3>
        <label className="field"><span>{t('book.department')}</span>
          <select className="input" id="book-dept" value={deptId} onChange={(e) => { setDeptId(e.target.value); setAssignmentId(''); setChoice({ date: null, start: null }); }}>
            <option value="">{t('book.chooseDepartment')}</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <p className="muted small">{t('book.deskServes', { desk: desk.name })}</p>
        <ErrorText error={doctors.error} />
        {deptId && (
          <div className="grid cards" id="doc-list">
            {bookable.map((d) => (
              <button key={d.assignment.id} type="button" data-assignment={d.assignment.id} aria-pressed={d.assignment.id === assignmentId}
                className="card card-click doc-card" style={d.assignment.id === assignmentId ? { borderColor: 'var(--blue)' } : undefined}
                onClick={() => { setAssignmentId(d.assignment.id); setChoice({ date: null, start: null }); }}>
                <div className="doc-top"><Avatar name={d.profile.name} />
                  <div><h3>{d.profile.name}</h3><p className="muted small">{d.profile.qualifications}</p></div></div>
                <p className="small">{scheduleText(d.assignment.schedule)}<br /><b>{t('finder.fee')}:</b> {formatNpr(d.assignment.feePaisa)}</p>
              </button>
            ))}
            {doctors.isSuccess && bookable.length === 0 && <div className="empty">{t('book.noDoctors')}</div>}
          </div>
        )}
      </div>

      {selected && (
        <div className="panel">
          <h3>{t('book.step.time')}</h3>
          <ErrorText error={avail.error} />
          <div id="picker">
            <SlotPicker days={avail.days} today={avail.today} date={choice.date} start={choice.start} onChange={setChoice} />
          </div>
        </div>
      )}

      {selected && (
        <div className="panel">
          <h3>{t('book.step.payment')}</h3>
          <fieldset className="field pay-method">
            <legend><span>{t('book.source')}</span></legend>
            <div className="seg" role="radiogroup">
              {(['WALK_IN', 'PHONE'] as const).map((s) => (
                <label key={s}>
                  <input type="radio" name="source" value={s} checked={source === s} onChange={() => setSource(s)} />
                  <span>{t(`source.${s}`)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <PaymentStep feePaisa={selected.assignment.feePaisa} method={method} onChange={setMethod} methods={DESK_METHODS} />
          <ErrorText error={book.error} />
          <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" id="book-confirm" disabled={!ready || book.isPending} onClick={() => book.mutate()}>{t(method === 'CASH' ? 'book.confirmCash' : 'book.confirmOnline')}</button>
          </div>
        </div>
      )}
    </>
  );
}

export default function ReceptionBook() {
  return (
    <ReceptionPage title={t('reception.nav.book')}>
      {(desk, departments) => <Book key={desk.id} desk={desk} departments={departments} />}
    </ReceptionPage>
  );
}
