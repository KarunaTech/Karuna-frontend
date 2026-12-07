/*
 * A 14-day date strip and slot grid for one doctor.
 * Unavailable dates are skipped automatically; onChange reports every change (including the
 * automatic choice of the first available date when the picker opens).
 */
import { useEffect, useRef, useState } from 'react';
import * as Store from '@/lib/store';
import { useStore } from '@/lib/hooks';
import { DAY_SHORT, fmtDate, fmtTime } from '@/lib/format';
import type { Slot } from '@/lib/types';

export interface SlotValue {
  doctorId: string;
  date: string | null;
  time: string | null;
}

interface Props {
  doctorId: string;
  date?: string | null;
  time?: string | null;
  ignoreApptId?: string | null;
  onChange?: (v: SlotValue) => void;
}

export default function SlotPicker({ doctorId, date = null, time = null, ignoreApptId = null, onChange }: Props) {
  useStore();
  const [sel, setSel] = useState<{ date: string | null; time: string | null }>({ date, time });
  const [prevDoctor, setPrevDoctor] = useState(doctorId);
  if (prevDoctor !== doctorId) {
    // A new doctor keeps the chosen day if they work it, but never the time.
    setPrevDoctor(doctorId);
    setSel((s) => ({ date: s.date, time: null }));
  }

  const days = Store.SEARCH_DAYS;
  const infos = doctorId
    ? Array.from({ length: days }, (_, i) => Store.addDays(Store.today(), i)).map((d) => {
      const ws = Store.workStatus(doctorId, d);
      if (!ws.ok) return { date: d, ok: false, label: ws.reason };
      const free = Store.slots(doctorId, d, { ignoreApptId }).filter((s) => s.available).length;
      return free ? { date: d, ok: true, label: `${free} free` } : { date: d, ok: false, label: 'Full' };
    })
    : [];

  // Fall back to the first bookable day, and drop a time that is no longer free.
  let curDate = sel.date;
  let curTime = sel.time;
  if (!infos.some((i) => i.date === curDate && i.ok)) {
    curDate = infos.find((i) => i.ok)?.date || null;
    curTime = null;
  }
  const slots = curDate ? Store.slots(doctorId, curDate, { ignoreApptId }) : [];
  if (curTime && !slots.some((s) => s.time === curTime && s.available)) curTime = null;

  useEffect(() => {
    if (curDate !== sel.date || curTime !== sel.time) setSel({ date: curDate, time: curTime });
  }, [curDate, curTime, sel.date, sel.time]);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    onChangeRef.current?.({ doctorId, date: curDate, time: curTime });
  }, [doctorId, curDate, curTime]);

  if (!doctorId) return <p className="muted">Select a doctor to see available times.</p>;

  return (
    <>
      <div className="date-strip" role="listbox" aria-label="Choose a date">
        {infos.map((i) => {
          const dt = Store.parseISO(i.date);
          return (
            <button
              key={i.date}
              type="button"
              className={`date-chip ${i.date === curDate ? 'active' : ''}`}
              disabled={!i.ok}
              aria-selected={i.date === curDate}
              onClick={() => setSel({ date: i.date, time: null })}
            >
              <span className="dow">{i.date === Store.today() ? 'Today' : DAY_SHORT[dt.getDay()]}</span>
              <span className="dom">{dt.getDate()}</span>
              <span className="mon">{dt.toLocaleDateString(undefined, { month: 'short' })}</span>
              <span className="free">{i.label}</span>
            </button>
          );
        })}
      </div>
      {curDate ? (
        <>
          <p className="picker-date">{fmtDate(curDate)}</p>
          <SlotGrid slots={slots} selected={curTime} onPick={(t) => setSel({ date: curDate, time: t })} />
        </>
      ) : (
        <div className="empty">No free slots in the next {days} days. Please try another doctor.</div>
      )}
      <div className="slot-legend">
        <span><i className="lg lg-free" />Available</span>
        <span><i className="lg lg-sel" />Selected</span>
        <span><i className="lg lg-taken" />Booked</span>
        <span><i className="lg lg-past" />Passed</span>
      </div>
    </>
  );
}

const GROUPS: [string, (m: number) => boolean][] = [
  ['Morning', (m) => m < 720],
  ['Afternoon', (m) => m >= 720 && m < 1020],
  ['Evening', (m) => m >= 1020],
];

function SlotGrid({ slots, selected, onPick }: { slots: Slot[]; selected: string | null; onPick: (time: string) => void }) {
  if (!slots.length) return <div className="empty">No slots on this day.</div>;
  return (
    <>
      {GROUPS.map(([label, f]) => {
        const g = slots.filter((s) => f(Store.t2m(s.time)));
        if (!g.length) return null;
        return (
          <div className="slot-group" key={label}>
            <h4>{label} <small>{g.filter((s) => s.available).length} of {g.length} free</small></h4>
            <div className="slots">
              {g.map((s) => {
                const cls = s.time === selected ? 'selected' : s.available ? '' : s.appt ? 'taken' : 'past';
                return (
                  <button
                    key={s.time}
                    type="button"
                    className={`slot ${cls}`}
                    disabled={!s.available}
                    title={`Token #${s.token}`}
                    onClick={() => onPick(s.time)}
                  >
                    {fmtTime(s.time)}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}
