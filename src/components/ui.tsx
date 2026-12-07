/* Small shared pieces: badges, avatar, rolling button labels, count-up numbers. */
import { useEffect, useRef, useState } from 'react';
import type { AppointmentSource, AppointmentStatus } from '@/dto';
import { t } from '@/i18n';
import { initials } from '@/lib/patient';
import { prefersReducedMotion } from './Motion';

const STATUS_CLASS: Record<AppointmentStatus, string> = {
  BOOKED: 'b-blue',
  CHECKED_IN: 'b-amber',
  IN_CONSULTATION: 'b-purple',
  COMPLETED: 'b-green',
  CANCELLED: 'b-gray',
  NO_SHOW: 'b-red',
};

export const StatusBadge = ({ status }: { status: AppointmentStatus }) => (
  <span className={`badge ${STATUS_CLASS[status]}`}>{t(`status.${status}`)}</span>
);

export const SourceBadge = ({ source }: { source: AppointmentSource }) => (
  <span className="badge b-outline">{t(`source.${source}`)}</span>
);

export const Avatar = ({ name, small = false }: { name: string; small?: boolean }) => (
  <div className={small ? 'avatar sm' : 'avatar'}>{initials(name)}</div>
);

/** Button label written twice so CSS can roll the second copy into view on hover. */
export const Roll = ({ children }: { children: string }) => (
  <span className="roll">
    <span>{children}</span>
    <span aria-hidden="true">{children}</span>
  </span>
);

const easeOutExpo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));

/** A number that counts up from 0 the first time it scrolls into view. */
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(value);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || started.current || !value || prefersReducedMotion() || !('IntersectionObserver' in window)) {
      setShown(value);
      return;
    }
    let raf = 0;
    setShown(0);
    const io = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      started.current = true;
      const start = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / 1400);
        setShown(Math.round(value * easeOutExpo(p)));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      if (!started.current) setShown(value);
    };
  }, [value]);

  return <b ref={ref}>{shown}</b>;
}
