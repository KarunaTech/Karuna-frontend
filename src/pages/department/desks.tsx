/* Department head: which of their departments each reception desk serves. Links to other departments are read-only. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import DeptPage from '@/components/department/DeptPage';
import ErrorText from '@/components/ErrorText';
import { useToast } from '@/components/Toast';
import type { DepartmentDto, ReceptionDeskDto } from '@/dto';
import { t } from '@/i18n';
import { useDepartments, useDesks, useHospitalId } from '@/lib/hospital-data';

function DeskRow({ desk, mine, nameOf, saving, onSave }: { desk: ReceptionDeskDto; mine: DepartmentDto[]; nameOf: (id: string) => string; saving: boolean; onSave: (ids: string[]) => void }) {
  const own = mine.filter((d) => desk.departmentIds.includes(d.id)).map((d) => d.id);
  const [picked, setPicked] = useState<string[]>(own);
  const changed = picked.length !== own.length || picked.some((d) => !own.includes(d));
  const others = desk.departmentIds.filter((id) => !mine.some((d) => d.id === id));
  return (
    <tr data-desk={desk.id}>
      <td><b>{desk.name}</b></td>
      <td>
        <div className="btn-row">
          {mine.map((d) => (
            <label key={d.id} className="chip" style={{ cursor: 'pointer' }}>
              <input type="checkbox" name="dept" value={d.id} checked={picked.includes(d.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, d.id] : p.filter((x) => x !== d.id)))} /> {d.name}
            </label>
          ))}
        </div>
      </td>
      <td>
        {others.length > 0 ? others.map((id) => <span key={id} className="chip" style={{ marginRight: 6 }}>{nameOf(id)}</span>) : <span className="muted">—</span>}
      </td>
      <td className="right"><button className="btn btn-primary btn-sm" data-save-desk disabled={!changed || saving} onClick={() => onSave(picked)}>{t('common.save')}</button></td>
    </tr>
  );
}

function Desks({ all }: { all: DepartmentDto[] }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const desks = useDesks();
  const departments = useDepartments();
  const save = useMutation({
    mutationFn: (v: { deskId: string; departmentIds: string[] }) => api.hospital.setDeskDepartments({ hospitalId, deskId: v.deskId }, { departmentIds: v.departmentIds }),
    onSuccess: () => {
      toast(t('deskLinks.saved'), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
    },
  });
  const nameOf = (id: string) => departments.data?.find((d) => d.id === id)?.name ?? id;
  return (
    <>
      <p className="muted">{t('deskLinks.intro')}</p>
      <ErrorText error={desks.error ?? save.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('desks.name')}</th><th>{t('deskLinks.yours')}</th><th>{t('deskLinks.others')}</th><th /></tr></thead>
            <tbody>
              {(desks.data ?? []).map((d) => (
                <DeskRow key={`${d.id}:${d.departmentIds.join(',')}`} desk={d} mine={all} nameOf={nameOf} saving={save.isPending} onSave={(departmentIds) => save.mutate({ deskId: d.id, departmentIds })} />
              ))}
              {desks.isSuccess && desks.data.length === 0 && <tr><td colSpan={4} className="muted">{t('desks.none')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export default function DepartmentDesks() {
  return <DeptPage title={t('department.nav.desks')}>{(_, all) => <Desks all={all} />}</DeptPage>;
}
