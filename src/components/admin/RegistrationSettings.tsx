/* Client admin (Settings): the hospital's registration and licensing numbers, website and year established. The fields
   come from the hospital's country (Platform → Countries); which are required follows its ownership and type. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { HospitalDto } from '@/dto';
import { t } from '@/i18n';
import { useCountries } from '@/lib/countries';
import { fieldRequired, findCountry } from '@/lib/orgRules';
import ErrorText from '../ErrorText';
import { useToast } from '../Toast';
import { OrganizationRegistrationFields, orgFormFrom, orgRegistrationRequest, type OrgForm } from './OrganizationFields';

export default function RegistrationSettings({ hospital }: { hospital: HospitalDto }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const countries = useCountries();
  const config = countries && findCountry(countries, hospital.address.country);
  const [org, setOrg] = useState<OrgForm>(() => orgFormFrom(hospital));
  const missing = (config?.registrationFields ?? []).filter((f) => fieldRequired(f, hospital.ownershipType, hospital.type) && !hospital.registrations?.[f.key]);
  const save = useMutation({
    mutationFn: () => api.hospital.updateRegistrations({ hospitalId: hospital.id }, orgRegistrationRequest(org)),
    onSuccess: () => {
      toast(t('settings.registrationsSaved'), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospital.id] });
      queryClient.invalidateQueries({ queryKey: ['platform', 'hospitals'] });
    },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <form className="panel" id="registrations-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 14 }}>
      {missing.length > 0 && <p className="notice notice-warn" style={{ margin: 0 }} data-registrations-missing>{t('settings.registrationsMissing', { what: missing.map((f) => f.label).join(', ') })}</p>}
      <OrganizationRegistrationFields value={org} onChange={setOrg} country={hospital.address.country} config={config} error={save.error} />
      <ErrorText error={save.error} />
      <div><button className="btn btn-primary" id="registrations-save" type="submit" disabled={save.isPending || !config}>{t('common.save')}</button></div>
    </form>
  );
}
