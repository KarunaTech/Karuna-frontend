import { useRouter } from 'next/router';
import StaffPortal from '@/components/staff/StaffPortal';

/** /staff/appointments, /staff/walkin, /staff/queue, /staff/doctors, /staff/admin */
export default function StaffTabPage() {
  const { query, isReady } = useRouter();
  if (!isReady) return null;
  return <StaffPortal tab={String(query.tab || 'appointments')} />;
}
