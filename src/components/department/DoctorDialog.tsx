/* Add a doctor to a department: look the NMC number up first; link an approved profile, or create a new draft profile. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ApiError, api } from '@/api';
import type { DepartmentDto, DoctorProfileDto } from '@/dto';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/errors';
import { useHospitalId } from '@/lib/hospital-data';
import { bad } from '../admin/form';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';

export default function DoctorDialog({ department, onClose }: { department: DepartmentDto; onClose: () => void }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [nmc, setNmc] = useState('');
  const [found, setFound] = useState<DoctorProfileDto | null>(null);
  const [looked, setLooked] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [qualifications, setQualifications] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
    queryClient.invalidateQueries({ queryKey: ['public'] });
  };
  const find = useMutation({
    mutationFn: () => api.doctor.findByNmc({ nmcNumber: nmc.trim() }),
    onSuccess: (p) => {
      setFound(p);
      setLooked(true);
      setLookupError(null);
    },
    onError: (e) => {
      setFound(null);
      if (e instanceof ApiError && e.code === 'NOT_FOUND') {
        setLooked(true);
        setLookupError(null);
      } else {
        setLookupError(errorMessage(e));
      }
    },
  });
  const link = useMutation({
    mutationFn: (profileId: string) => api.doctor.linkExisting({ departmentId: department.id }, { doctorProfileId: profileId }),
    onSuccess: (r) => {
      toast(t('doctor.linked', { name: r.profile.name }), 'success');
      refresh();
      onClose();
    },
  });
  const create = useMutation({
    mutationFn: () => api.doctor.createProfile({ departmentId: department.id }, {
      name: name.trim(),
      nmcNumber: nmc.trim(),
      qualifications: qualifications.trim(),
      specialty: specialty.trim() || undefined,
      photoUrl: photoUrl.trim() || undefined,
    }),
    onSuccess: (r) => {
      toast(t('doctor.created', { name: r.profile.name }), 'success');
      refresh();
      onClose();
    },
  });

  const onFind = (e: FormEvent) => {
    e.preventDefault();
    setLooked(false);
    find.mutate();
  };
  const onCreate = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <Modal title={t('doctor.addTitle', { dept: department.name })}>
      <form id="nmc-form" onSubmit={onFind} noValidate>
        <label className="field"><span>{t('doctor.findByNmc')}</span>
          <div className="btn-row">
            <input className="input" name="nmc" value={nmc} onChange={(e) => { setNmc(e.target.value); setLooked(false); setFound(null); }} style={{ flex: 1 }} />
            <button type="submit" id="nmc-find" className="btn btn-outline" disabled={!nmc.trim() || find.isPending}>{t('doctor.find')}</button>
          </div>
        </label>
        {lookupError && <p className="form-error" role="alert">{lookupError}</p>}
      </form>

      {found && (
        <div className="panel" id="nmc-found" style={{ marginTop: 14 }}>
          <h3 style={{ margin: 0 }}>{found.name}</h3>
          <p className="muted">{found.qualifications}{found.specialty ? ` · ${found.specialty}` : ''}</p>
          <p><span className="badge b-outline">{t(`dprofile.${found.status}`)}</span></p>
          {found.status === 'APPROVED' ? (
            <>
              <p>{t('doctor.nmcApproved')}</p>
              <ErrorText error={link.error} />
              <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" id="doctor-link" className="btn btn-primary" disabled={link.isPending} onClick={() => link.mutate(found.id)}>{t('doctor.link')}</button>
              </div>
            </>
          ) : (
            <p className="form-error" role="alert">{t('doctor.nmcNotApproved', { status: t(`dprofile.${found.status}`) })}</p>
          )}
        </div>
      )}

      {looked && !found && (
        <form id="doctor-form" onSubmit={onCreate} noValidate style={{ marginTop: 14 }}>
          <p className="muted">{t('doctor.nmcNotFound')}</p>
          <label className="field"><span>{t('doctor.name')}</span>
            <input className="input" name="name" value={name} onChange={(e) => setName(e.target.value)} {...bad(create.error, 'name')} />
          </label>
          <label className="field"><span>{t('doctors.qualifications')}</span>
            <input className="input" name="qualifications" value={qualifications} onChange={(e) => setQualifications(e.target.value)} {...bad(create.error, 'qualifications')} />
          </label>
          <label className="field"><span>{t('doctor.specialty')}</span>
            <input className="input" name="specialty" value={specialty} onChange={(e) => setSpecialty(e.target.value)} />
          </label>
          <label className="field"><span>{t('doctor.photoUrl')}</span>
            <input className="input" name="photoUrl" value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} />
          </label>
          <p className="muted small">{t('doctor.draftNote')}</p>
          <ErrorText error={create.error} />
          <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" id="doctor-save" className="btn btn-primary" disabled={create.isPending}>{t('doctor.createBtn')}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
