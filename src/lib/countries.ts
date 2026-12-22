// Country configurations for forms: loaded once (public endpoint) and shared through the query cache.
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import type { CountryConfigDto } from '@/dto';

export const COUNTRIES_KEY = ['public', 'countries'] as const;

/** All country configurations, `undefined` while loading. */
export function useCountries(): CountryConfigDto[] | undefined {
  return useQuery({ queryKey: COUNTRIES_KEY, queryFn: () => api.countries.list(), staleTime: 5 * 60_000 }).data;
}
