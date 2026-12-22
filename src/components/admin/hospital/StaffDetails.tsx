/* One staff member's details, in a dialog. */
import { Modal } from '@/components/Modal';
import type { StaffDto } from '@/dto';
import { t } from '@/i18n';
import { formatAddress } from '@/lib/address';
import Row from './Row';
import type { HospitalStructure } from './structure';

export default function StaffDetails({ person: s, data }: { person: StaffDto; data: HospitalStructure }) {
  const doctor = data.doctors.find((d) => d.profile.id === s.doctorProfileId)?.profile;
  const heads = data.departments.filter((d) => d.headUserId === s.id);
  return (
    <Modal title={s.name} actions={[{ label: t('common.close'), cls: 'btn-ghost' }]}>
      <dl className="kv-grid" id="staff-details">
        <Row label={t('staff.positions')}>{s.positions.map((r) => t(`position.${r}`)).join(', ')}</Row>
        <Row label={t('contact.designation')}>{s.designation}</Row>
        <Row label={t('hospital.nav.departments')}>{data.departmentsOf(s).map((d) => d.name).join(', ')}</Row>
        {heads.length > 0 && <Row label={t('phospital.headOf')}>{heads.map((d) => d.name).join(', ')}</Row>}
        <Row label={t('hospital.nav.desks')}>{s.deskIds.map((id) => data.desks.find((d) => d.id === id)?.name ?? id).join(', ')}</Row>
        {doctor && <Row label={t('doctors.license')}>{doctor.licenseNumber}</Row>}
        {doctor && <Row label={t('doctor.specialty')}>{doctor.specialty}</Row>}
        <Row label={t('contact.email')}>{s.email && <a href={`mailto:${s.email}`}>{s.email}</a>}</Row>
        <Row label={t('contact.phone')}>{s.phone && <a href={`tel:${s.phone.replace(/\s/g, '')}`}>{s.phone}</a>}</Row>
        <Row label={t('contact.language')}>{s.preferredLanguage && t(`language.${s.preferredLanguage}`)}</Row>
        <Row label={t('address.title')}>{s.address && formatAddress(s.address)}</Row>
        <Row label={t('consents.status')}>{s.active ? t('common.active') : t('common.inactive')}</Row>
      </dl>
    </Modal>
  );
}
