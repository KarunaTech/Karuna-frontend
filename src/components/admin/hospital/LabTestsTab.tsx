import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import ErrorText from '@/components/ErrorText';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';

/** Lab tests the hospital offers; ordered tests and results are on each patient's page. */
export default function LabTestsTab({ hospitalId }: { hospitalId: string }) {
  const list = useQuery({ queryKey: ['hospital', hospitalId, 'platform-lab-tests'], queryFn: () => api.clinical.listLabTests({ hospitalId }) });
  return (
    <>
      <ErrorText error={list.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table" data-table="lab-tests">
            <thead><tr><th>{t('phospital.testCode')}</th><th>{t('medicines.name')}</th><th className="right">{t('phospital.price')}</th></tr></thead>
            <tbody>
              {(list.data ?? []).map((x) => <tr key={x.code}><td>{x.code}</td><td><b>{x.name}</b></td><td className="right">{formatNpr(x.pricePaisa)}</td></tr>)}
              {list.isSuccess && list.data.length === 0 && <tr><td colSpan={3} className="muted">{t('phospital.noLabTests')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
