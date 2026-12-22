/* Patients seen at the hospital, searchable by name or mobile number; a row opens the patient's page. */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { api } from '@/api';
import Pager from '@/components/admin/Pager';
import ErrorText from '@/components/ErrorText';
import { t } from '@/i18n';
import { formatDateBoth } from '@/lib/time';

const SIZE = 20;
/** The API searches from 3 characters on; shorter text lists everyone. */
const MIN = 3;

export default function PatientsTab({ hospitalId }: { hospitalId: string }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(0);
  // Every search is audited, so wait until typing pauses.
  useEffect(() => {
    const id = setTimeout(() => {
      const v = text.trim();
      setTerm(v.length >= MIN ? v : '');
      setPage(0);
    }, 350);
    return () => clearTimeout(id);
  }, [text]);
  const search = /^\d+$/.test(term) ? { phone: term } : { q: term || undefined };
  const list = useQuery({
    queryKey: ['hospital', hospitalId, 'patients', term, page],
    queryFn: () => api.patients.search({ hospitalId }, { ...search, page, size: SIZE }),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.items ?? [];
  return (
    <>
      <div className="toolbar">
        <input className="input" type="search" id="patient-search" style={{ maxWidth: 360 }} aria-label={t('phospital.patientSearch')} placeholder={t('phospital.patientSearch')} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <ErrorText error={list.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table" data-table="patients">
            <thead><tr><th>{t('platform.f.name')}</th><th>{t('contact.mobile')}</th><th>{t('phospital.dob')}</th><th>{t('phospital.gender')}</th><th>{t('address.city')}</th></tr></thead>
            <tbody>
              {rows.map((p) => {
                const href = `/platform/hospitals/${hospitalId}/patients/${p.id}`;
                return (
                  <tr key={p.id} data-patient={p.id} className="row-link" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) router.push(href); }}>
                    <td><Link href={href}><b>{p.name}</b></Link></td>
                    <td>{p.phone}</td>
                    <td>{p.dob ? formatDateBoth(p.dob) : '—'}</td>
                    <td>{p.gender ? t(`gender.${p.gender}`) : '—'}</td>
                    <td>{p.address?.city || '—'}</td>
                  </tr>
                );
              })}
              {list.isSuccess && rows.length === 0 && <tr><td colSpan={5} className="muted">{t('phospital.noPatients')}</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={SIZE} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
    </>
  );
}
