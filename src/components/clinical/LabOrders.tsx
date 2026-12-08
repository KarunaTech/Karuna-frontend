/* Lab tests of the visit. Ordering stops when the visit closes; results can still be entered, once per order. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import type { LabOrderDto, LabTestDto } from '@/dto';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';
import ErrorText from '../ErrorText';
import { useVisitAction } from './useVisitAction';

function LabRow({ hospitalId, order, names }: { hospitalId: string; order: LabOrderDto; names: Map<string, string> }) {
  const [text, setText] = useState('');
  const save = useVisitAction(hospitalId, () => api.clinical.resultLab({ labOrderId: order.id }, { resultText: text.trim() }), () => t('visit.labResultSaved'));
  return (
    <li data-lab-order={order.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <b>{order.tests.map((c) => names.get(c) ?? c).join(', ')}</b>
        <span className={`badge ${order.status === 'RESULTED' ? 'b-green' : 'b-amber'}`}>{t(`lab.${order.status}`)}</span>
      </div>
      {order.status === 'RESULTED' ? (
        <p style={{ margin: '4px 0 0' }}>{order.resultText}</p>
      ) : (
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }} noValidate>
          <input className="input grow" name="resultText" aria-label={t('visit.labResult')} placeholder={t('visit.labResult')} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="btn btn-primary btn-sm" data-lab-result disabled={save.isPending || !text.trim()}>{t('visit.labSave')}</button>
        </form>
      )}
      <ErrorText error={save.error} />
    </li>
  );
}

export default function LabOrders({ hospitalId, visitId, orders, closed }: { hospitalId: string; visitId: string; orders: LabOrderDto[]; closed: boolean }) {
  const tests = useQuery({ queryKey: ['hospital', hospitalId, 'lab-tests'], queryFn: () => api.clinical.listLabTests({ hospitalId }) });
  const [chosen, setChosen] = useState<string[]>([]);
  const order = useVisitAction(hospitalId, () => api.clinical.orderLabs({ visitId }, { tests: chosen }), () => t('visit.labOrdered'), () => setChosen([]));
  const list: LabTestDto[] = tests.data ?? [];
  const names = new Map(list.map((x) => [x.code, x.name]));
  const toggle = (code: string) => setChosen(chosen.includes(code) ? chosen.filter((c) => c !== code) : [...chosen, code]);
  return (
    <div>
      <ul id="lab-orders" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {orders.map((o) => <LabRow key={o.id} hospitalId={hospitalId} order={o} names={names} />)}
        {orders.length === 0 && <li className="muted">{t('visit.labNone')}</li>}
      </ul>
      {!closed && (
        <form id="lab-form" onSubmit={(e) => { e.preventDefault(); order.mutate(undefined); }} noValidate style={{ marginTop: 12 }}>
          <ErrorText error={tests.error} />
          {list.map((x) => (
            <label className="check" key={x.code} style={{ margin: '6px 0' }}>
              <input type="checkbox" name="lab" value={x.code} checked={chosen.includes(x.code)} onChange={() => toggle(x.code)} />
              <span>{x.name} · {formatNpr(x.pricePaisa)}</span>
            </label>
          ))}
          <p className="muted small">{t('visit.invoiceNote')}</p>
          <ErrorText error={order.error} />
          <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
            <button type="submit" id="lab-order" className="btn btn-primary btn-sm" disabled={order.isPending || chosen.length === 0}>{t('visit.labOrder')}</button>
          </div>
        </form>
      )}
    </div>
  );
}
