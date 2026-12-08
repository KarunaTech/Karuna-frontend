/* Hospital admin: departments and their heads. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import ErrorText from '@/components/ErrorText';
import { useToast } from '@/components/Toast';
import { t } from '@/i18n';
import { useDepartments, useHospitalId, useStaff } from '@/lib/hospital-data';

export default function HospitalDepartments() {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const departments = useDepartments();
  const staff = useStaff();
  const [name, setName] = useState('');
  const [picks, setPicks] = useState<Record<string, string>>({});
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });

  const create = useMutation({
    mutationFn: () => api.hospital.createDepartment({ hospitalId }, { name: name.trim() }),
    onSuccess: (d) => {
      toast(t('dept.created', { name: d.name }), 'success');
      setName('');
      refresh();
    },
  });
  const appoint = useMutation({
    mutationFn: (v: { departmentId: string; userId: string }) => api.hospital.appointHead({ hospitalId, departmentId: v.departmentId }, { userId: v.userId }),
    onSuccess: (d) => {
      toast(t('dept.appointed', { dept: d.name, name: staffName(d.headUserId) }), 'success');
      setPicks((p) => ({ ...p, [d.id]: '' }));
      refresh();
    },
  });
  const people = staff.data ?? [];
  const staffName = (id?: string) => people.find((s) => s.id === id)?.name ?? '—';
  const candidates = people.filter((s) => s.active);
  const onCreate = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <AdminPage role="HOSPITAL_ADMIN" title={t('hospital.nav.departments')}>
      <form className="panel inline-form" id="dept-form" onSubmit={onCreate} noValidate>
        <input className="input" name="name" aria-label={t('dept.name')} placeholder={t('dept.name')} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary" type="submit" disabled={create.isPending}>{t('dept.add')}</button>
      </form>
      <ErrorText error={departments.error ?? staff.error ?? create.error ?? appoint.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('dept.name')}</th><th>{t('dept.head')}</th><th>{t('dept.appoint')}</th></tr></thead>
            <tbody>
              {(departments.data ?? []).map((d) => {
                const pick = picks[d.id] ?? '';
                return (
                  <tr key={d.id} data-dept={d.id}>
                    <td><b>{d.name}</b></td>
                    <td>{staffName(d.headUserId)}</td>
                    <td>
                      <div className="btn-row">
                        <select className="input" id={`head-${d.id}`} aria-label={t('dept.appoint')} value={pick} onChange={(e) => setPicks((p) => ({ ...p, [d.id]: e.target.value }))} style={{ width: 'auto', minWidth: 200 }}>
                          <option value="">{t('dept.choose')}</option>
                          {candidates.filter((s) => s.id !== d.headUserId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                        <button className="btn btn-outline btn-sm" data-appoint={d.id} disabled={!pick || appoint.isPending} onClick={() => appoint.mutate({ departmentId: d.id, userId: pick })}>{t('dept.appointBtn')}</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {departments.isSuccess && departments.data.length === 0 && <tr><td colSpan={3} className="muted">{t('dept.none')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
