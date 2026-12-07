import { useQueries } from '@tanstack/react-query';
import { api } from '@/api';
import type { AvailabilityDto } from '@/dto';
import { now } from './clock';
import { addDaysNpt, nptToday } from './time';

/** Booking horizon of the API: today and the next 13 Nepal days. */
export const HORIZON_DAYS = 14;

/** Availability of one assignment for every day of the horizon. */
export function useAvailability(assignmentId: string | undefined) {
  const today = nptToday(now());
  const dates = Array.from({ length: HORIZON_DAYS }, (_, i) => addDaysNpt(today, i));
  const qs = useQueries({
    queries: dates.map((date) => ({
      queryKey: ['public', 'availability', assignmentId, date],
      queryFn: () => api.booking.availability({ assignmentId: assignmentId as string }, { date }),
      enabled: !!assignmentId,
      staleTime: 5_000,
    })),
  });
  const days: AvailabilityDto[] = qs.map((q) => q.data).filter((d): d is AvailabilityDto => !!d);
  return {
    today,
    days,
    loading: qs.some((q) => q.isLoading),
    error: qs.find((q) => q.error)?.error ?? null,
    refetch: () => Promise.all(qs.map((q) => q.refetch())),
  };
}
