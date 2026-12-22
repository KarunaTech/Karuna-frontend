/* Platform admin: one patient as this hospital knows them — personal details, visits with their medical records,
   appointments and invoices. Read-only, only this hospital's data, and every opening is audited. */
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import AppointmentsTable from '@/components/admin/hospital/AppointmentsTable';
import InvoicesTable from '@/components/admin/hospital/InvoicesTable';
import Row from '@/components/admin/hospital/Row';
import Pager from '@/components/admin/Pager';
import VisitCard from '@/components/clinical/VisitCard';
import ErrorText from '@/components/ErrorText';
import { t } from '@/i18n';
import { formatAddress } from '@/lib/address';
import { formatDateBoth } from '@/lib/time';

const SIZE = 10;

export default function PlatformPatient() {
  const router = useRouter();
  const id = typeof router.query.id === 'string' ? router.query.id : '';
  const patientId = typeof router.query.patientId === 'string' ? router.query.patientId : '';
  const enabled = !!id && !!patientId;
  const [apptPage, setApptPage] = useState(0);
  const [invPage, setInvPage] = useState(0);
  const hospital = useQuery({ queryKey: ['platform', 'hospitals', id], queryFn: () => api.hospital.get({ hospitalId: id }), enabled });
  const history = useQuery({ queryKey: ['hospital', id, 'patient-history', patientId], queryFn: () => api.clinical.patientHistory({ hospitalId: id, patientId }), enabled });
  const appointments = useQuery({ queryKey: ['hospital', id, 'patient-appointments', patientId, apptPage], queryFn: () => api.booking.hospitalAppointments({ hospitalId: id }, { patientId, page: apptPage, size: SIZE }), enabled });
  const invoices = useQuery({ queryKey: ['hospital', id, 'patient-invoices', patientId, invPage], queryFn: () => api.billing.listInvoices({ hospitalId: id }, { patientId, page: invPage, size: SIZE }), enabled });
  const p = history.data?.patient;
  const visits = history.data?.visits ?? [];

  return (
    <AdminPage position="PLATFORM_ADMIN" title={p?.name ?? t('phospital.patient')}>
      <div className="toolbar">
        <Link className="btn btn-ghost btn-sm" href={`/platform/hospitals/${id}?tab=patients`}>← {t('phospital.backToPatients', { name: hospital.data?.name ?? '' })}</Link>
      </div>
      <ErrorText error={history.error ?? hospital.error ?? appointments.error ?? invoices.error} />
      {p && (
        <div id="patient-detail" data-patient={p.id}>
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>{t('phospital.personal')}</h3>
            <dl className="kv-grid">
              <Row label={t('platform.f.name')}>{p.name}</Row>
              <Row label={t('contact.mobile')}><a href={`tel:${p.phone}`}>{p.phone}</a></Row>
              <Row label={t('phospital.dob')}>{p.dob && formatDateBoth(p.dob)}</Row>
              <Row label={t('phospital.gender')}>{p.gender && t(`gender.${p.gender}`)}</Row>
              <Row label={t('address.title')}>{p.address && formatAddress(p.address)}</Row>
            </dl>
          </div>
          <h3 className="list-title">{t('history.here')}</h3>
          {visits.map((v) => <VisitCard key={v.visit.id} v={v} />)}
          {visits.length === 0 && <div className="empty">{t('history.none')}</div>}
          <h3 className="list-title">{t('phospital.tab.appointments')}</h3>
          <div className="panel">
            <AppointmentsTable rows={appointments.data?.items ?? []} loaded={appointments.isSuccess} />
            <Pager page={apptPage} size={SIZE} total={appointments.data?.total ?? 0} onPage={setApptPage} />
          </div>
          <h3 className="list-title">{t('phospital.invoices')}</h3>
          <div className="panel">
            <InvoicesTable hospital={hospital.data} rows={invoices.data?.items ?? []} loaded={invoices.isSuccess} />
            <Pager page={invPage} size={SIZE} total={invoices.data?.total ?? 0} onPage={setInvPage} />
          </div>
        </div>
      )}
    </AdminPage>
  );
}
