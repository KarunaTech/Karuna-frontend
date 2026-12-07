import { useRouter } from 'next/router';
import { useCallback, type CSSProperties } from 'react';
import { booking, type BookingState } from '@/lib/state';

/** Start a fresh booking with some choices already made, then open the booking page. */
export function useStartBooking() {
  const router = useRouter();
  return useCallback((patch: Partial<BookingState> = {}) => {
    booking.reset(patch);
    router.push('/book');
  }, [router]);
}

/** Smooth-scroll to el; if the browser didn't get there (e.g. a throttled tab), jump instead. */
export function bringIntoView(el: Element | null, block: ScrollLogicalPosition) {
  if (!el) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block });
  setTimeout(() => {
    const t = el.getBoundingClientRect().top;
    if (t < 0 || t > window.innerHeight * 0.7) el.scrollIntoView({ block, behavior: 'instant' });
  }, 1000);
}

export type CSSVars = CSSProperties & Record<`--${string}`, string | number>;
