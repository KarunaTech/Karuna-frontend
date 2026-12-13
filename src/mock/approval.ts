// A doctor's approval at one hospital; shared by the doctor, booking and staff handlers.
import type { DoctorApprovalDto } from '../dto';
import type { MockDb } from './db';

/** The doctor's approval at `hospitalId`, if any. */
export function approvalAt(db: MockDb, profileId: string, hospitalId: string): DoctorApprovalDto | undefined {
  return db.doctorApprovals.find((a) => a.doctorProfileId === profileId && a.hospitalId === hospitalId);
}

/** True when the doctor is APPROVED at `hospitalId`. */
export function approvedAt(db: MockDb, profileId: string, hospitalId: string): boolean {
  return approvalAt(db, profileId, hospitalId)?.status === 'APPROVED';
}
