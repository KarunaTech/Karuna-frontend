import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api';

/** One QueryClient per app: no retries for client errors, a short stale time. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: false,
        retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
      },
    },
  });
}
