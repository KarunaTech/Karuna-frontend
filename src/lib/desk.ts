/* The reception desks of the signed-in receptionist and the desk they work at right now. */
import type { DepartmentDto, ReceptionDeskDto } from '@/dto';
import { useDepartments, useDesks, useHospitalId } from './hospital-data';
import { useStoredChoice } from './portal-choice';
import { useSession } from './session';

export function useMyDesk(): {
  desks: ReceptionDeskDto[];
  desk: ReceptionDeskDto | undefined;
  choose: (id: string) => void;
  /** Departments the chosen desk serves, as the server lists them. */
  departments: DepartmentDto[];
  error: unknown;
  ready: boolean;
} {
  const { membership } = useSession();
  const hospitalId = useHospitalId();
  const all = useDesks();
  const departments = useDepartments();
  const mine = (all.data ?? []).filter((d) => membership?.deskIds.includes(d.id));
  const [id, choose] = useStoredChoice(`karun_desk_${hospitalId}`, mine.map((d) => d.id));
  const desk = mine.find((d) => d.id === id);
  return {
    desks: mine,
    desk,
    choose,
    departments: (departments.data ?? []).filter((d) => desk?.departmentIds.includes(d.id)),
    error: all.error ?? departments.error,
    ready: all.isSuccess && departments.isSuccess,
  };
}
