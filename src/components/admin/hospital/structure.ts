/* Who works where in a hospital, worked out from its departments, desks, staff and doctors. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import type { DepartmentDto, StaffDto } from '@/dto';
import { useDepartments, useDesks, useStaff } from '@/lib/hospital-data';

export function useHospitalDoctors(hospitalId: string) {
  return useQuery({ queryKey: ['hospital', hospitalId, 'doctors'], queryFn: () => api.doctor.hospitalDoctors({ hospitalId }) });
}

export function useStructure(hospitalId: string) {
  const departments = useDepartments(hospitalId);
  const desks = useDesks(hospitalId);
  const staff = useStaff(hospitalId);
  const doctors = useHospitalDoctors(hospitalId);
  const people = staff.data ?? [];
  const doctorsIn = (departmentId: string) => (doctors.data ?? []).filter((d) => d.assignments.some((a) => a.departmentId === departmentId));
  const desksOf = (departmentId: string) => (desks.data ?? []).filter((d) => d.departmentIds.includes(departmentId));
  /** The head, the doctors assigned here and the receptionists of the desks that serve it. */
  const staffIn = (d: DepartmentDto): StaffDto[] => {
    const profiles = new Set(doctorsIn(d.id).map((x) => x.profile.id));
    const deskIds = new Set(desksOf(d.id).map((x) => x.id));
    return people.filter((s) => s.id === d.headUserId || (!!s.doctorProfileId && profiles.has(s.doctorProfileId)) || s.deskIds.some((x) => deskIds.has(x)));
  };
  const departmentsOf = (s: StaffDto) => (departments.data ?? []).filter((d) => staffIn(d).includes(s));
  return {
    departments: departments.data ?? [],
    desks: desks.data ?? [],
    staff: people,
    doctors: doctors.data ?? [],
    doctorsIn, desksOf, staffIn, departmentsOf,
    staffName: (id?: string) => people.find((s) => s.id === id)?.name,
    ready: departments.isSuccess && desks.isSuccess && staff.isSuccess && doctors.isSuccess,
    error: departments.error ?? desks.error ?? staff.error ?? doctors.error,
  };
}

export type HospitalStructure = ReturnType<typeof useStructure>;
