/* Edit a doctor profile. Changing an identity field of an approved profile sends it back for approval: say so before saving. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { DoctorApprovalStatus, DoctorProfileDto } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { bad } from '../admin/form';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';

/** `status` is the doctor's approval at this hospital; an identity change sends every hospital's approval back for review. */
export default function ProfileDialog({ profile, status, onClose }: { profile: DoctorProfileDto; status: DoctorApprovalStatus; onClose: () => void }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(profile.name);
  const [license, setLicense] = useState(profile.licenseNumber);
  const [qualifications, setQualifications] = useState(profile.qualifications);
  const [specialty, setSpecialty] = useState(profile.specialty ?? '');
  const [photoUrl, setPhotoUrl] = useState(profile.photoUrl ?? '');

  const identityChanged = name.trim() !== profile.name || license.trim() !== profile.licenseNumber || qualifications.trim() !== profile.qualifications || photoUrl.trim() !== (profile.photoUrl ?? '');
  const reapproval = identityChanged && status === 'APPROVED';

  const save = useMutation({
    mutationFn: () => api.doctor.updateProfile({ doctorProfileId: profile.id }, {
      name: name.trim(),
      licenseNumber: license.trim(),
      qualifications: qualifications.trim(),
      specialty: specialty.trim() || undefined,
      photoUrl: photoUrl.trim() || undefined,
    }),
    onSuccess: (p) => {
      toast(t(reapproval ? 'doctor.savedReapproval' : 'doctor.saved', { name: p.name }), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      queryClient.invalidateQueries({ queryKey: ['public'] });
      queryClient.invalidateQueries({ queryKey: ['platform', 'doctors'] });
      onClose();
    },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Modal title={t('doctor.editTitle', { name: profile.name })}>
      <form id="profile-form" onSubmit={onSubmit} noValidate>
        <label className="field"><span>{t('doctor.name')}</span>
          <input className="input" name="name" value={name} onChange={(e) => setName(e.target.value)} {...bad(save.error, 'name')} />
        </label>
        <label className="field"><span>{t('doctors.license')}</span>
          <input className="input" name="licenseNumber" value={license} onChange={(e) => setLicense(e.target.value)} {...bad(save.error, 'licenseNumber')} />
        </label>
        <label className="field"><span>{t('doctors.qualifications')}</span>
          <input className="input" name="qualifications" value={qualifications} onChange={(e) => setQualifications(e.target.value)} {...bad(save.error, 'qualifications')} />
        </label>
        <label className="field"><span>{t('doctor.specialty')}</span>
          <input className="input" name="specialty" value={specialty} onChange={(e) => setSpecialty(e.target.value)} />
        </label>
        <label className="field"><span>{t('doctor.photoUrl')}</span>
          <input className="input" name="photoUrl" value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} />
        </label>
        {reapproval && <div className="alloc-preview warn" id="reapproval-warning" role="alert"><span>{t('doctor.reapprovalWarning')}</span></div>}
        <ErrorText error={save.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="profile-save" className={`btn ${reapproval ? 'btn-danger' : 'btn-primary'}`} disabled={save.isPending}>{t(reapproval ? 'doctor.saveReapproval' : 'common.save')}</button>
        </div>
      </form>
    </Modal>
  );
}
