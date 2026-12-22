/* Client admin: report for a period, and this hospital's audit log. */
import AdminPage from '@/components/admin/AdminPage';
import HospitalReport from '@/components/admin/HospitalReport';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';

export default function HospitalReports() {
  const hospitalId = useHospitalId();
  return (
    <AdminPage position="CLIENT_ADMIN" title={t('hospital.nav.reports')}>
      <HospitalReport hospitalId={hospitalId} />
    </AdminPage>
  );
}
