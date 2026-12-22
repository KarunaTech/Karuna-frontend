/* Client admin: cancellation window and refund percent; registration and licensing details. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import { bad } from '@/components/admin/form';
import RegistrationSettings from '@/components/admin/RegistrationSettings';
import ErrorText from '@/components/ErrorText';
import { useToast } from '@/components/Toast';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';

export default function HospitalSettings() {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const hospital = useQuery({ queryKey: ['hospital', hospitalId], queryFn: () => api.hospital.get({ hospitalId }), enabled: !!hospitalId });
  const [hours, setHours] = useState('');
  const [percent, setPercent] = useState('');
  const settings = hospital.data?.settings;
  const savedHours = settings?.cancelBeforeHours;
  const savedPercent = settings?.refundPercent;
  // Fill the form when the saved values arrive or change (primitives, so a refetch of the same values keeps the user's edits).
  useEffect(() => {
    if (savedHours !== undefined) setHours(String(savedHours));
    if (savedPercent !== undefined) setPercent(String(savedPercent));
  }, [savedHours, savedPercent]);

  const save = useMutation({
    mutationFn: () => api.hospital.updateSettings({ hospitalId }, { cancelBeforeHours: hours.trim() === '' ? NaN : Number(hours), refundPercent: percent.trim() === '' ? NaN : Number(percent) }),
    onSuccess: () => {
      toast(t('settings.saved'), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      queryClient.invalidateQueries({ queryKey: ['public'] });
    },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <AdminPage position="CLIENT_ADMIN" title={t('hospital.nav.settings')}>
      <ErrorText error={hospital.error} />
      <form className="panel" id="settings-form" onSubmit={onSubmit} noValidate style={{ maxWidth: 560, display: 'grid', gap: 14 }}>
        <p className="muted">{t('settings.intro')}</p>
        <label className="field"><span>{t('settings.cancelBeforeHours')}</span>
          <input className="input" name="cancelBeforeHours" type="number" min={0} step={1} value={hours} onChange={(e) => setHours(e.target.value)} {...bad(save.error, 'cancelBeforeHours')} />
        </label>
        <label className="field"><span>{t('settings.refundPercent')}</span>
          <input className="input" name="refundPercent" type="number" min={0} max={100} step={1} value={percent} onChange={(e) => setPercent(e.target.value)} {...bad(save.error, 'refundPercent')} />
        </label>
        <label className="field"><span>{t('settings.holdMinutes')}</span>
          <input className="input" name="slotHoldMinutes" value={settings?.slotHoldMinutes ?? ''} readOnly disabled />
          <small className="muted">{t('settings.holdFixed')}</small>
        </label>
        <ErrorText error={save.error} />
        <div><button className="btn btn-primary" id="settings-save" type="submit" disabled={save.isPending || !settings}>{t('common.save')}</button></div>
      </form>
      <p className="muted" style={{ margin: '28px 0 10px', maxWidth: 760 }}>{t('settings.registrationsIntro')}</p>
      {hospital.data && <RegistrationSettings key={hospital.data.id} hospital={hospital.data} />}
    </AdminPage>
  );
}
