/* Platform admin: everything about one hospital, one tab per area (?tab=): its profile, departments, doctors, staff,
   patients, appointments, billing, pharmacy, lab tests, devices, and reports with the audit log. Only the profile can be
   changed here (Edit, Verify contacts, Change subscription, Deactivate with a password or Activate); the rest is read-only. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import ContactVerificationDialog from '@/components/admin/ContactVerificationDialog';
import HospitalDialog from '@/components/admin/HospitalDialog';
import HospitalReport from '@/components/admin/HospitalReport';
import AppointmentsTab from '@/components/admin/hospital/AppointmentsTab';
import BillingTab from '@/components/admin/hospital/BillingTab';
import DepartmentsTab from '@/components/admin/hospital/DepartmentsTab';
import DevicesTab from '@/components/admin/hospital/DevicesTab';
import DoctorsTab from '@/components/admin/hospital/DoctorsTab';
import LabTestsTab from '@/components/admin/hospital/LabTestsTab';
import PatientsTab from '@/components/admin/hospital/PatientsTab';
import PharmacyTab from '@/components/admin/hospital/PharmacyTab';
import ProfileTab from '@/components/admin/hospital/ProfileTab';
import StaffTab from '@/components/admin/hospital/StaffTab';
import PasswordConfirmDialog from '@/components/admin/PasswordConfirmDialog';
import { useToast } from '@/components/Toast';
import { fullErrorMessage } from '@/lib/errors';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { t } from '@/i18n';
import { formatDateBoth, nptDate } from '@/lib/time';

const TABS = ['profile', 'departments', 'doctors', 'staff', 'patients', 'appointments', 'billing', 'pharmacy', 'lab', 'devices', 'reports'] as const;
type Tab = (typeof TABS)[number];

export default function PlatformHospital() {
  const router = useRouter();
  const modal = useModal();
  const id = typeof router.query.id === 'string' ? router.query.id : '';
  const tab: Tab = TABS.find((x) => x === router.query.tab) ?? 'profile';
  const q = useQuery({ queryKey: ['platform', 'hospitals', id], queryFn: () => api.hospital.get({ hospitalId: id }), enabled: !!id });
  const h = q.data;
  const queryClient = useQueryClient();
  const toast = useToast();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['platform', 'hospitals'] });
    queryClient.invalidateQueries({ queryKey: ['public'] });
  };
  // Switching off asks for the admin's password (and an optional reason); switching back on does not.
  const deactivate = () => h && modal.open((close) => (
    <PasswordConfirmDialog title={t('platform.deactivateTitle', { name: h.name })} message={t('platform.deactivateMessage', { name: h.name })}
      confirmLabel={t('platform.deactivate')} confirmId="confirm-deactivate-hospital" withReason onClose={close}
      onConfirm={async (password, reason) => {
        await api.hospital.deactivate({ hospitalId: h.id }, { password, reason: reason || undefined });
        refresh();
        toast(t('platform.deactivated', { name: h.name }), 'success');
      }} />
  ));
  const activate = useMutation({
    mutationFn: () => api.hospital.activate({ hospitalId: id }),
    onSuccess: (r) => { refresh(); toast(t('platform.activated', { name: r.name }), 'success'); },
    onError: (e) => toast(fullErrorMessage(e), 'error'),
  });
  // A hospital that has never been live needs its primary contact's email verified first.
  const canActivate = !!h && (!!h.activatedAt || h.primaryContact.verification.email.status === 'VERIFIED');
  const unverified = h ? [h.primaryContact, h.secondaryContact].some((c) => c && (c.verification.email.status !== 'VERIFIED' || c.verification.mobile.status !== 'VERIFIED')) : false;

  return (
    <AdminPage position="PLATFORM_ADMIN" title={h?.name ?? t('platform.nav.hospitals')}>
      <div className="toolbar">
        <Link className="btn btn-ghost btn-sm" href="/platform">← {t('platform.nav.hospitals')}</Link>
        {h && tab === 'profile' && (
          <>
            <button className="btn btn-primary" id="edit-hospital" onClick={() => modal.open((close) => <HospitalDialog hospital={h} onClose={close} />)}>{t('platform.edit')}</button>
            {unverified && <button className="btn btn-outline" data-verify-contact onClick={() => modal.open((close) => <ContactVerificationDialog hospitalId={h.id} onClose={close} />)}>{t('platform.verifyContact')}</button>}
            <span style={{ flex: 1 }} />
            {h.active
              ? <button className="btn btn-danger-ghost" id="deactivate-hospital" onClick={deactivate}>{t('platform.deactivate')}</button>
              : <button className="btn btn-primary" id="activate-hospital" disabled={!canActivate || activate.isPending} title={canActivate ? undefined : t('platform.activeNeedsVerification')}
                  onClick={() => activate.mutate()}>{t('platform.activate')}</button>}
          </>
        )}
      </div>
      <ErrorText error={q.error} />
      {h && !h.active && h.deactivatedAt && (
        <p className="notice notice-warn deactivated-note" data-deactivated>
          {t('platform.deactivatedOn', { date: formatDateBoth(nptDate(h.deactivatedAt)) })}
          {h.deactivationReason && <> {t('platform.deactivatedReason', { reason: h.deactivationReason })}</>}
        </p>
      )}
      {h && (
        <>
          <nav className="chips chips-filter" id="hospital-tabs" aria-label={t('phospital.tabs')}>
            {TABS.map((x) => (
              <Link key={x} href={`/platform/hospitals/${id}?tab=${x}`} shallow scroll={false} className={`chip ${x === tab ? 'active' : ''}`} aria-current={x === tab ? 'page' : undefined} data-tab={x}>
                {t(`phospital.tab.${x}`)}
              </Link>
            ))}
          </nav>
          {tab === 'profile' && <ProfileTab h={h} />}
          {tab === 'departments' && <DepartmentsTab key={id} hospitalId={id} />}
          {tab === 'doctors' && <DoctorsTab hospitalId={id} />}
          {tab === 'staff' && <StaffTab hospitalId={id} />}
          {tab === 'patients' && <PatientsTab key={id} hospitalId={id} />}
          {tab === 'appointments' && <AppointmentsTab key={id} hospitalId={id} />}
          {tab === 'billing' && <BillingTab key={id} hospital={h} />}
          {tab === 'pharmacy' && <PharmacyTab key={id} hospitalId={id} />}
          {tab === 'lab' && <LabTestsTab hospitalId={id} />}
          {tab === 'devices' && <DevicesTab hospitalId={id} />}
          {tab === 'reports' && <HospitalReport key={id} hospitalId={id} />}
        </>
      )}
    </AdminPage>
  );
}
