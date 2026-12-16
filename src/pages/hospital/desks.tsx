/* Client admin: reception desks, the departments each desk serves, and which desks each receptionist works at. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import NameDialog from '@/components/admin/NameDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import type { DepartmentDto, ReceptionDeskDto, StaffDto } from '@/dto';
import { t } from '@/i18n';
import { useDepartments, useDesks, useHospitalId, useStaff } from '@/lib/hospital-data';

function ReceptionistRow({ person, desks, saving, onSave }: { person: StaffDto; desks: { id: string; name: string }[]; saving: boolean; onSave: (deskIds: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>(person.deskIds);
  const changed = picked.length !== person.deskIds.length || picked.some((d) => !person.deskIds.includes(d));
  return (
    <tr data-receptionist={person.id}>
      <td><b>{person.name}</b><br /><small className="muted">{person.email}</small></td>
      <td>
        <div className="btn-row">
          {desks.map((d) => (
            <label key={d.id} className="chip" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={picked.includes(d.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, d.id] : p.filter((x) => x !== d.id)))} /> {d.name}
            </label>
          ))}
        </div>
      </td>
      <td className="right"><button className="btn btn-primary btn-sm" data-save-desks disabled={!changed || saving} onClick={() => onSave(picked)}>{t('common.save')}</button></td>
    </tr>
  );
}

function DeskLinks({ desk, departments, saving, onSave }: { desk: ReceptionDeskDto; departments: DepartmentDto[]; saving: boolean; onSave: (ids: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>(desk.departmentIds);
  const changed = picked.length !== desk.departmentIds.length || picked.some((d) => !desk.departmentIds.includes(d));
  return (
    <>
      <div className="btn-row">
        {departments.map((d) => (
          <label key={d.id} className="chip" style={{ cursor: 'pointer' }}>
            <input type="checkbox" name="dept" value={d.id} checked={picked.includes(d.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, d.id] : p.filter((x) => x !== d.id)))} /> {d.name}
          </label>
        ))}
        {departments.length === 0 && <span className="muted">{t('desks.noLinks')}</span>}
      </div>
      {changed && <button className="btn btn-primary btn-sm" data-save-desk style={{ marginTop: 8 }} disabled={saving} onClick={() => onSave(picked)}>{t('common.save')}</button>}
    </>
  );
}

export default function HospitalDesks() {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const desks = useDesks();
  const departments = useDepartments();
  const staff = useStaff();
  const [name, setName] = useState('');
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });

  const create = useMutation({
    mutationFn: (n: string) => api.hospital.createDesk({ hospitalId }, { name: n }),
    onSuccess: (d) => {
      toast(t('desks.created', { name: d.name }), 'success');
      setName('');
      refresh();
    },
  });
  const rename = useMutation({
    mutationFn: (v: { deskId: string; name: string }) => api.hospital.updateDesk({ hospitalId, deskId: v.deskId }, { name: v.name }),
    onSuccess: () => {
      toast(t('desks.renamed'), 'success');
      refresh();
    },
  });
  const assign = useMutation({
    mutationFn: (v: { userId: string; deskIds: string[] }) => api.hospital.assignDesks({ hospitalId, userId: v.userId }, { deskIds: v.deskIds }),
    onSuccess: (s) => {
      toast(t('desks.assigned', { name: s.name }), 'success');
      refresh();
    },
  });
  const link = useMutation({
    mutationFn: (v: { deskId: string; departmentIds: string[] }) => api.hospital.setDeskDepartments({ hospitalId, deskId: v.deskId }, { departmentIds: v.departmentIds }),
    onSuccess: () => {
      toast(t('deskLinks.saved'), 'success');
      refresh();
    },
  });
  const receptionists = (staff.data ?? []).filter((s) => s.positions.includes('RECEPTIONIST') && s.active);
  const onCreate = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(name.trim());
  };

  return (
    <AdminPage position="CLIENT_ADMIN" title={t('hospital.nav.desks')}>
      <form className="panel inline-form" id="desk-form" onSubmit={onCreate} noValidate>
        <input className="input" name="name" aria-label={t('desks.name')} placeholder={t('desks.name')} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary" type="submit" disabled={create.isPending}>{t('desks.add')}</button>
      </form>
      <ErrorText error={desks.error ?? staff.error ?? create.error ?? assign.error ?? link.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('desks.name')}</th><th>{t('desks.departments')}</th><th /></tr></thead>
            <tbody>
              {(desks.data ?? []).map((d) => (
                <tr key={d.id} data-desk={d.id}>
                  <td><b>{d.name}</b></td>
                  <td>
                    <DeskLinks key={d.departmentIds.join(',')} desk={d} departments={departments.data ?? []} saving={link.isPending} onSave={(departmentIds) => link.mutate({ deskId: d.id, departmentIds })} />
                  </td>
                  <td className="right">
                    <button className="btn btn-ghost btn-sm" data-rename onClick={() => modal.open((close) => (
                      <NameDialog title={t('desks.renameTitle')} label={t('desks.name')} initial={d.name} submitLabel={t('common.save')} onSubmit={(n) => rename.mutateAsync({ deskId: d.id, name: n })} onClose={close} />
                    ))}>{t('desks.rename')}</button>
                  </td>
                </tr>
              ))}
              {desks.isSuccess && desks.data.length === 0 && <tr><td colSpan={3} className="muted">{t('desks.none')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <h3 className="list-title">{t('desks.receptionists')}</h3>
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('desks.receptionist')}</th><th>{t('desks.worksAt')}</th><th /></tr></thead>
            <tbody>
              {receptionists.map((p) => (
                <ReceptionistRow key={`${p.id}:${p.deskIds.join(',')}`} person={p} desks={desks.data ?? []} saving={assign.isPending} onSave={(deskIds) => assign.mutate({ userId: p.id, deskIds })} />
              ))}
              {staff.isSuccess && receptionists.length === 0 && <tr><td colSpan={3} className="muted">{t('desks.noReceptionists')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
