import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api';

let onUnauthenticated: (() => void) | null = null;

/** The session provider registers how to forget a session the server no longer accepts. */
export function setUnauthenticatedHandler(handler: (() => void) | null): void {
  onUnauthenticated = handler;
}

function onError(error: unknown): void {
  if (error instanceof ApiError && error.code === 'UNAUTHENTICATED') onUnauthenticated?.();
}

/** One QueryClient per app: no retries for client errors, a short stale time, and a dead session is dropped. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: false,
        retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
      },
    },
  });
}
