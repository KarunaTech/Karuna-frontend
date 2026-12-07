/* My consents: which hospitals may read my records. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import ErrorText from '@/components/ErrorText';
import PatientShell from '@/components/patient/PatientShell';
import { useToast } from '@/components/Toast';
import { t } from '@/i18n';
import { useCatalog } from '@/lib/directory';
import { formatDateBoth, nptDate } from '@/lib/time';

export default function ConsentsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const catalog = useCatalog();
  const [hospitalId, setHospitalId] = useState('');
  const list = useQuery({ queryKey: ['me', 'consents'], queryFn: () => api.clinical.listConsents() });
  const done = () => queryClient.invalidateQueries({ queryKey: ['me'] });
  const grant = useMutation({
    mutationFn: () => api.clinical.grantConsent({ hospitalId }),
    onSuccess: () => { toast(t('consents.granted'), 'success'); setHospitalId(''); done(); },
  });
  const revoke = useMutation({
    mutationFn: (consentId: string) => api.clinical.revokeConsent({ consentId }),
    onSuccess: () => { toast(t('consents.revoked'), 'success'); done(); },
  });
  const active = new Set((list.data ?? []).filter((c) => c.active).map((c) => c.grantedToHospitalId));
  const choices = catalog.hospitals.filter((h) => !active.has(h.id));

  return (
    <PatientShell title={t('patient.consents')}>
      <p className="muted">{t('consents.intro')}</p>
      <form className="panel inline-form" id="grant-form" onSubmit={(e) => { e.preventDefault(); if (hospitalId) grant.mutate(); }}>
        <select className="input" aria-label={t('consents.hospital')} value={hospitalId} onChange={(e) => setHospitalId(e.target.value)}>
          <option value="">{t('consents.choose')}</option>
          {choices.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <button className="btn btn-primary" type="submit" disabled={!hospitalId || grant.isPending}>{t('consents.grant')}</button>
      </form>
      <ErrorText error={list.error ?? grant.error ?? revoke.error} />
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>{t('consents.hospital')}</th><th>{t('consents.since')}</th><th>{t('consents.status')}</th><th /></tr></thead>
          <tbody>
            {(list.data ?? []).map((c) => (
              <tr key={c.id}>
                <td>{catalog.hospital(c.grantedToHospitalId)?.name ?? c.grantedToHospitalId}</td>
                <td>{formatDateBoth(nptDate(c.createdAt))}</td>
                <td><span className={`badge ${c.active ? 'b-green' : 'b-gray'}`}>{c.active ? t('consents.active') : t('consents.revokedState')}</span></td>
                <td className="right">{c.active && <button className="btn btn-danger-ghost btn-sm" onClick={() => revoke.mutate(c.id)}>{t('consents.revoke')}</button>}</td>
              </tr>
            ))}
            {list.data?.length === 0 && <tr><td colSpan={4} className="muted">{t('consents.none')}</td></tr>}
          </tbody>
        </table>
      </div>
    </PatientShell>
  );
}
