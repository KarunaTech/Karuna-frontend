/* Staff grouped by department. Someone who works in several departments is listed in each; people tied to none
   (client admin, pharmacist, …) come last. */
import ErrorText from '@/components/ErrorText';
import { t } from '@/i18n';
import StaffTable from './StaffTable';
import { useStructure } from './structure';

export default function StaffTab({ hospitalId }: { hospitalId: string }) {
  const data = useStructure(hospitalId);
  if (!data.ready) return <ErrorText error={data.error} />;
  const general = data.staff.filter((s) => data.departmentsOf(s).length === 0);
  return (
    <>
      {data.departments.map((d) => {
        const people = data.staffIn(d);
        return (
          <section key={d.id} data-staff-dept={d.id}>
            <h3 className="list-title">{d.name} <small className="muted">({people.length})</small></h3>
            <div className="panel"><StaffTable people={people} data={data} headUserId={d.headUserId} /></div>
          </section>
        );
      })}
      {general.length > 0 && (
        <section data-staff-dept="general">
          <h3 className="list-title">{t('phospital.wholeHospital')} <small className="muted">({general.length})</small></h3>
          <div className="panel"><StaffTable people={general} data={data} /></div>
        </section>
      )}
    </>
  );
}
