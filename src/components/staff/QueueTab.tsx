/* Live queue: one column per doctor working today. Updates automatically. */
import * as Store from '@/lib/store';
import { useStore } from '@/lib/hooks';
import { fmtDate, fmtTime } from '@/lib/format';
import { useToast } from '../Toast';
import { Avatar } from '../ui';
import type { StaffCtx } from './StaffPortal';

export default function QueueTab({ me, hid }: StaffCtx) {
  useStore();
  const toast = useToast();
  const t = Store.today();
  const docs = Store.doctors(hid).filter((d) => Store.workStatus(d.id, t).ok || Store.appointments((a) => a.doctorId === d.id && a.date === t).length);

  const run = (fn: () => void) => {
    try {
      fn();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };
  const callNext = (doctorId: string) => run(() => {
    const next = Store.callNext(doctorId, me.name);
    toast(next ? `Calling token #${next.token}: ${next.patient.name}` : 'Consultation completed. Nobody else is waiting.', 'success');
  });

  return (
    <>
      <div className="page-head"><div><h2>Live queue</h2><p className="muted">{fmtDate(t)} · updates automatically</p></div></div>
      <div id="q-board" className="queue-board">
        {!docs.length ? <div className="empty">No doctors are working today.</div> : docs.map((d) => {
          const list = Store.appointments((a) => a.doctorId === d.id && a.date === t).sort((x, y) => x.time.localeCompare(y.time));
          const current = list.find((a) => a.status === 'in-consultation');
          const waiting = list.filter((a) => a.status === 'checked-in');
          const expected = list.filter((a) => a.status === 'booked');
          const done = list.filter((a) => a.status === 'completed').length;
          const ws = Store.workStatus(d.id, t);
          return (
            <div className="q-col" key={d.id}>
              <div className="q-head"><Avatar name={d.name} small />
                <div><b>{d.name}</b><small>{Store.department(d.departmentId)?.name}{ws.ok ? '' : ` · ${ws.reason}`}</small></div></div>
              <div className="q-now">
                <small>Now with doctor</small>
                {current ? (
                  <>
                    <div className="q-now-row"><span className="token big">#{current.token}</span>
                      <div><b>{current.patient.name}</b><br /><small>{fmtTime(current.time)}</small></div></div>
                    <button className="btn btn-sm btn-green" onClick={() => run(() => Store.setStatus(current.id, 'completed', me.name))}>Mark complete</button>
                  </>
                ) : <p className="muted">Nobody</p>}
              </div>
              <button className="btn btn-primary btn-block" disabled={!waiting.length && !current} onClick={() => callNext(d.id)}>
                Call next {waiting[0] ? `(#${waiting[0].token})` : ''}
              </button>
              <h5>Waiting ({waiting.length})</h5>
              <ul className="q-list">
                {waiting.length
                  ? waiting.map((a) => <li key={a.id}><span className="token">#{a.token}</span>{a.patient.name}<small>{fmtTime(a.time)}</small></li>)
                  : <li className="muted small">No one waiting</li>}
              </ul>
              <h5>Not arrived yet ({expected.length})</h5>
              <ul className="q-list">
                {expected.length
                  ? expected.map((a) => (
                    <li key={a.id}><span className="token">#{a.token}</span>{a.patient.name}<small>{fmtTime(a.time)}</small>
                      <button className="btn btn-xs btn-ghost" onClick={() => run(() => Store.setStatus(a.id, 'checked-in', me.name))}>Arrived</button></li>
                  ))
                  : <li className="muted small">—</li>}
              </ul>
              <p className="q-foot muted small">✓ {done} completed today</p>
            </div>
          );
        })}
      </div>
    </>
  );
}
