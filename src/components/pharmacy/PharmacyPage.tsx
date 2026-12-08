/* Shell of the pharmacy screens: role gate and sidebar. */
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { api } from '@/api';
import { useHospitalId } from '@/lib/hospital-data';
import PortalLayout from '../PortalLayout';
import RequireRole from '../RequireRole';
import { pharmacyNav } from './nav';

/** The hospital's medicine list; every pharmacy screen and the prescription builder share it. */
export function useMedicines() {
  const hospitalId = useHospitalId();
  return useQuery({ queryKey: ['hospital', hospitalId, 'medicines'], queryFn: () => api.pharmacy.listMedicines({ hospitalId }), enabled: !!hospitalId });
}

/** Batches including empty ones, so movements and dispense results can always name their batch. */
export function useBatches() {
  const hospitalId = useHospitalId();
  return useQuery({ queryKey: ['hospital', hospitalId, 'batches'], queryFn: () => api.pharmacy.listBatches({ hospitalId }, { includeEmpty: true }), enabled: !!hospitalId });
}

export default function PharmacyPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <RequireRole roles={['PHARMACIST']}>
      <PortalLayout title={title} nav={pharmacyNav()}>{children}</PortalLayout>
    </RequireRole>
  );
}
