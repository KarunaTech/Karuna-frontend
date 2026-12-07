/*
 * A 14-day date strip and slot grid for one assignment, drawn from its availability.
 * Days without a free time are disabled; onChange reports every change (including the automatic
 * choice of the first available day when the picker opens).
 */
import { useEffect, useRef } from 'react';
import type { AvailabilityDto, SlotDto } from '@/dto';
import { t } from '@/i18n';
import { chipDow } from '@/lib/patient';
import { dateParts, formatDateBoth, nptMinutes, nptTime } from '@/lib/time';

export interface SlotChoice {
  date: string | null;
  start: string | null;
}

interface Props {
  days: AvailabilityDto[];
  today: string;
  date?: string | null;
  start?: string | null;
  onChange?: (v: SlotChoice) => void;
}

/** Tokens of one session share a start; they show as one choice with a count. */
interface Unit {
  start: string;
  free: number;
  total: number;
  token: boolean;
  held: boolean;
  past: boolean;
}

function unitsOf(slots: SlotDto[]): Unit[] {
  const byStart = new Map<string, SlotDto[]>();
  for (const s of slots) byStart.set(s.start, [...(byStart.get(s.start) ?? []), s]);
  return [...byStart.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([start, group]) => ({
      start,
      free: group.filter((s) => s.state === 'FREE').length,
      total: group.length,
      token: group.some((s) => s.tokenNo !== undefined),
      held: group.some((s) => s.state === 'HELD'),
      past: group.every((s) => s.state === 'PAST'),
    }));
}

const freeIn = (d: AvailabilityDto) => d.slots.filter((s) => s.state === 'FREE').length;

export default function SlotPicker({ days, today, date = null, start = null, onChange }: Props) {
  const firstOpen = days.find((d) => freeIn(d) > 0)?.date ?? null;
  const curDate = date && days.some((d) => d.date === date && freeIn(d) > 0) ? date : firstOpen;
  const units = unitsOf(days.find((d) => d.date === curDate)?.slots ?? []);
  const curStart = curDate === date && start && units.some((u) => u.start === start && u.free > 0) ? start : null;

  const report = useRef(onChange);
  report.current = onChange;
  useEffect(() => {
    if (days.length === 0) return;
    if (curDate !== date || curStart !== start) report.current?.({ date: curDate, start: curStart });
  }, [days.length, curDate, curStart, date, start]);

  if (days.length === 0) return <p className="muted">{t('common.loading')}</p>;

  return (
    <>
      <div className="date-strip" role="listbox" aria-label={t('picker.chooseDate')}>
        {days.map((d) => {
          const free = freeIn(d);
          const p = dateParts(d.date);
          const label = d.slots.length === 0 ? t('picker.off') : free === 0 ? t('picker.full') : t('picker.free', { n: free });
          return (
            <button
              key={d.date}
              type="button"
              className={`date-chip ${d.date === curDate ? 'active' : ''}`}
              disabled={free === 0}
              aria-selected={d.date === curDate}
              onClick={() => onChange?.({ date: d.date, start: null })}
            >
              <span className="dow">{chipDow(d.date, today)}</span>
              <span className="dom">{p.day}</span>
              <span className="mon">{p.mon}</span>
              <span className="free">{label}</span>
            </button>
          );
        })}
      </div>
      {curDate ? (
        <>
          <p className="picker-date">{formatDateBoth(curDate)}</p>
          <SlotGrid units={units} selected={curStart} onPick={(s) => onChange?.({ date: curDate, start: s })} />
        </>
      ) : (
        <div className="empty">{t('picker.noneSoon', { n: days.length })}</div>
      )}
      <div className="slot-legend">
        <span><i className="lg lg-free" />{t('picker.available')}</span>
        <span><i className="lg lg-sel" />{t('picker.selected')}</span>
        <span><i className="lg lg-taken" />{t('picker.booked')}</span>
        <span><i className="lg lg-past" />{t('picker.passed')}</span>
      </div>
    </>
  );
}

const GROUPS: [string, (m: number) => boolean][] = [
  ['picker.morning', (m) => m < 720],
  ['picker.afternoon', (m) => m >= 720 && m < 1020],
  ['picker.evening', (m) => m >= 1020],
];

function SlotGrid({ units, selected, onPick }: { units: Unit[]; selected: string | null; onPick: (start: string) => void }) {
  if (!units.length) return <div className="empty">{t('picker.noSlots')}</div>;
  return (
    <>
      {GROUPS.map(([label, f]) => {
        const g = units.filter((u) => f(nptMinutes(u.start)));
        if (!g.length) return null;
        return (
          <div className="slot-group" key={label}>
            <h4>{t(label as 'picker.morning')} <small>{t('picker.ofFree', { free: g.filter((u) => u.free > 0).length, total: g.length })}</small></h4>
            <div className="slots">
              {g.map((u) => {
                const cls = u.start === selected ? 'selected' : u.free > 0 ? '' : u.past ? 'past' : 'taken';
                return (
                  <button
                    key={u.start}
                    type="button"
                    className={`slot ${cls}`}
                    disabled={u.free === 0}
                    title={u.token ? t('picker.tokensLeft', { n: u.free }) : undefined}
                    onClick={() => onPick(u.start)}
                  >
                    {nptTime(u.start)}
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
