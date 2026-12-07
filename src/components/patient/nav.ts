import { useRouter } from 'next/router';
import { useCallback, type CSSProperties } from 'react';
import { bookingHref, type BookingParams } from '@/lib/booking-nav';
import type { DoctorHit } from '@/lib/directory';
import { nptDate } from '@/lib/time';

/** Open the booking page with some choices already made. */
export function useStartBooking() {
  const router = useRouter();
  return useCallback((p: BookingParams = {}) => {
    router.push(bookingHref(p));
  }, [router]);
}

/** Booking choices for one doctor at one place, optionally at a chosen start. */
export function paramsFor(hit: DoctorHit, start?: string): BookingParams {
  return {
    hospital: hit.assignment.hospitalId,
    dept: hit.assignment.departmentId,
    doctor: hit.profile.id,
    assignment: hit.assignment.id,
    date: start ? nptDate(start) : undefined,
    start,
    step: 3,
  };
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
