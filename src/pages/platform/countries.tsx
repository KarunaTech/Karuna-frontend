/* Platform admin: registration rules per country. Each country lists the registration and licensing fields
   organizations there fill in and which are required; every other country uses "Other countries" (DEFAULT). */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import CountryDialog from '@/components/admin/CountryDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import type { CountryConfigDto, RegistrationFieldDto } from '@/dto';
import { t } from '@/i18n';
import { COUNTRIES_KEY } from '@/lib/countries';
import { DEFAULT_COUNTRY_CODE } from '@/lib/orgRules';

/** "Required (optional for government)" style summary of one field. */
function FieldSummary({ f }: { f: RegistrationFieldDto }) {
  const exempt = [...(f.exemptOwnership ?? []).map((o) => t(`ownership.${o}`)), ...(f.exemptTypes ?? []).map((x) => t(`hospitalType.${x}`))];
  return (
    <li>
      {f.label}{' '}
      <small className={f.requirement === 'REQUIRED' ? 'tag-required' : 'muted'}>
        {f.requirement === 'REQUIRED' ? t('countries.required') : t('countries.optional')}
      </small>
      {exempt.length > 0 && <small className="muted"> · {t('countries.exemptSummary', { what: exempt.join(', ') })}</small>}
    </li>
  );
}

export default function PlatformCountries() {
  const modal = useModal();
  const list = useQuery({ queryKey: COUNTRIES_KEY, queryFn: () => api.countries.list() });
  const rows = list.data ?? [];
  const edit = (c?: CountryConfigDto) => modal.open((close) => <CountryDialog country={c} onClose={close} />);

  return (
    <AdminPage position="PLATFORM_ADMIN" title={t('countries.title')}>
      <p className="muted" style={{ marginTop: 0, maxWidth: 760 }}>{t('countries.intro')}</p>
      <div className="toolbar">
        <button className="btn btn-primary" id="new-country" onClick={() => edit()}>{t('countries.new')}</button>
      </div>
      <ErrorText error={list.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table" id="countries-table">
            <thead><tr>
              <th>{t('countries.col.country')}</th><th>{t('countries.col.address')}</th><th>{t('countries.col.contact')}</th><th>{t('countries.col.fields')}</th>
            </tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.code} data-country={c.code} className="row-link" onClick={() => edit(c)}>
                  <td>
                    <button type="button" className="link-btn"><b>{c.name}</b></button> {c.code !== DEFAULT_COUNTRY_CODE && <small className="muted">{c.code}</small>}
                    {c.code === DEFAULT_COUNTRY_CODE
                      ? <><br /><small className="muted">{t('countries.defaultShort')}</small></>
                      : c.aliases.length > 0 && <><br /><small className="muted">{c.aliases.join(', ')}</small></>}
                  </td>
                  <td data-address-summary>
                    <ul className="country-fields">
                      {c.address.line2 !== 'NOT_USED' && <li>{t('countries.pick.line2')} <small className="muted">· {t('countries.use.OPTIONAL').toLowerCase()}</small></li>}
                      {(['state', 'district', 'postalCode'] as const).filter((p) => c.address[p] !== 'NOT_USED').map((p) => (
                        <li key={p}>{c.address[`${p}Label`]} <small className="muted">· {t(`countries.use.${c.address[p]}`).toLowerCase()}</small></li>
                      ))}
                    </ul>
                    <small className="muted">{c.timeZones.length ? c.timeZones.join(', ') : t('countries.anyTimeZone')}</small>
                  </td>
                  <td>{c.dialCode || '—'}<br /><small className="muted">{t(`language.${c.defaultLanguage}`)}</small></td>
                  <td>
                    {c.registrationFields.length === 0
                      ? <span className="muted">{t('countries.noFields')}</span>
                      : <ul className="country-fields">{c.registrationFields.map((f) => <FieldSummary key={f.key} f={f} />)}</ul>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
