/* Pharmacy home: orders waiting to be dispensed. Dispensing shows which batches the stock came from. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import ErrorText from '@/components/ErrorText';
import PharmacyPage, { useMedicines } from '@/components/pharmacy/PharmacyPage';
import { DispenseResult } from '@/components/pharmacy/dispense';
import RxBadge from '@/components/pharmacy/RxBadge';
import { useToast } from '@/components/Toast';
import type { DispenseResultDto, MedicineOrderDto } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';

const LIVE_MS = 15_000;

function Queue() {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [outcome, setOutcome] = useState<DispenseResultDto | null>(null);
  const [done, setDone] = useState<string[]>([]); // dispensed here: gone from the list at once, before the refetch
  const orders = useQuery({
    queryKey: ['hospital', hospitalId, 'medicine-orders', 'PENDING'],
    queryFn: () => api.pharmacy.orders({ hospitalId }, { status: 'PENDING' }),
    enabled: !!hospitalId,
    refetchInterval: LIVE_MS,
  });
  const medicines = useMedicines();
  const dispense = useMutation({
    mutationFn: (o: MedicineOrderDto) => api.pharmacy.dispense({ orderId: o.id }),
    onSuccess: (r) => {
      setOutcome(r);
      setDone((d) => [...d, r.order.id]);
      toast(t('pharmacy.dispensed', { name: r.order.patientName ?? '' }), 'success');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] }),
  });
  const meds = medicines.data ?? [];
  const rows = (orders.data ?? []).filter((o) => !done.includes(o.id));

  return (
    <>
      <p className="muted small">{t('pharmacy.queueHint')}</p>
      <ErrorText error={orders.error ?? medicines.error ?? dispense.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('slip.patient')}</th><th>{t('pharmacy.ordered')}</th><th>{t('pharmacy.items')}</th><th /></tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} data-order={o.id}>
                  <td><b>{o.patientName}</b></td>
                  <td>{formatDateBoth(nptDate(o.createdAt))}<br /><small className="muted">{nptTime(o.createdAt)}</small></td>
                  <td>
                    {o.lines.map((l) => {
                      const m = meds.find((x) => x.id === l.medicineId);
                      return <div key={l.medicineId}>{m ? `${m.name} ${m.strength}` : l.medicineId} × {l.qty} {m?.prescriptionRequired && <RxBadge />}</div>;
                    })}
                  </td>
                  <td className="right"><button type="button" className="btn btn-primary btn-sm" data-dispense disabled={dispense.isPending} onClick={() => dispense.mutate(o)}>{t('pharmacy.dispense')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {orders.isSuccess && rows.length === 0 && <div className="empty">{t('pharmacy.queueNone')}</div>}
      </div>
      {outcome && <DispenseResult result={outcome} medicines={meds} />}
    </>
  );
}

export default function PharmacyHome() {
  return <PharmacyPage title={t('portal.pharmacy')}><Queue /></PharmacyPage>;
}
