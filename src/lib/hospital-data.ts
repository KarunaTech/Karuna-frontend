/* Queries the client admin screens share; every key starts with ['hospital', hospitalId] so one invalidation refreshes them all.
   Pass a hospital id on platform admin pages; without one they read the signed-in staff member's hospital. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { useSession } from './session';

export function useHospitalId(): string {
  // The admin pages sit behind RequirePosition, so a hospital is always chosen by the time data is read.
  return useSession().hospitalId ?? '';
}

export function useDepartments(ofHospital?: string) {
  const own = useHospitalId();
  const hospitalId = ofHospital ?? own;
  return useQuery({ queryKey: ['hospital', hospitalId, 'departments'], queryFn: () => api.hospital.listDepartments({ hospitalId }), enabled: !!hospitalId });
}

export function useDesks(ofHospital?: string) {
  const own = useHospitalId();
  const hospitalId = ofHospital ?? own;
  return useQuery({ queryKey: ['hospital', hospitalId, 'desks'], queryFn: () => api.hospital.listDesks({ hospitalId }), enabled: !!hospitalId });
}

export function useStaff(ofHospital?: string) {
  const own = useHospitalId();
  const hospitalId = ofHospital ?? own;
  return useQuery({ queryKey: ['hospital', hospitalId, 'staff'], queryFn: () => api.hospital.listStaff({ hospitalId }), enabled: !!hospitalId });
}
