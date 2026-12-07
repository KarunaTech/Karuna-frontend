/** localStorage key of the in-browser mock database (shared with `src/mock/db.ts`). */
export const MOCK_DB_KEY = 'karun_db_v1';

/** True when the app runs against the in-browser mock backend (the default). */
export const isMockMode = (): boolean => process.env.NEXT_PUBLIC_API_MODE !== 'http';

/** Mock mode only: drops the mock database; the next request reseeds it and registers this browser's device. */
export function resetMockData(): void {
  if (!isMockMode()) return;
  try {
    localStorage.removeItem(MOCK_DB_KEY);
  } catch {
    // storage unavailable: nothing to reset
  }
}
