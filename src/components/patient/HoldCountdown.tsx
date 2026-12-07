import { useEffect, useRef, useState } from 'react';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import Icon from '../Icon';

const remaining = (expiresAt: string) => Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now().getTime()) / 1000));

/** Counts down to the hold's `expiresAt` and calls `onExpire` once at zero. */
export default function HoldCountdown({ expiresAt, onExpire }: { expiresAt: string; onExpire: () => void }) {
  const [left, setLeft] = useState(() => remaining(expiresAt));
  const fired = useRef(false);
  const expire = useRef(onExpire);
  expire.current = onExpire;

  useEffect(() => {
    fired.current = false;
    const tick = () => {
      const s = remaining(expiresAt);
      setLeft(s);
      if (s <= 0 && !fired.current) {
        fired.current = true;
        expire.current();
      }
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [expiresAt]);

  const text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className={`alloc-preview${left <= 60 ? ' warn' : ''}`} id="hold-countdown" role="timer" aria-live="off">
      <Icon name="clock" />
      <span>{t('booking.holdLeft', { time: text })}</span>
    </div>
  );
}
