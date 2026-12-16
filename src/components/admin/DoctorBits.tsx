/* Small pieces shared by the platform doctor list and profile pages. */
import type { DoctorApprovalStatus, DoctorProfileDto } from '@/dto';
import { t } from '@/i18n';
import { Avatar } from '../ui';

export const APPROVAL_CLASS: Record<DoctorApprovalStatus, string> = { DRAFT: 'b-gray', PENDING: 'b-amber', APPROVED: 'b-green', REJECTED: 'b-red', SUSPENDED: 'b-red' };

export function ApprovalBadge({ status }: { status: DoctorApprovalStatus }) {
  return <span className={`badge ${APPROVAL_CLASS[status]}`} data-approval={status}>{t(`dprofile.${status}`)}</span>;
}

export function DoctorPhoto({ profile, size = 50 }: { profile: DoctorProfileDto; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (profile.photoUrl) return <img src={profile.photoUrl} alt={profile.name} width={size} height={size} style={{ borderRadius: '50%', objectFit: 'cover' }} />;
  return <Avatar name={profile.name} />;
}
