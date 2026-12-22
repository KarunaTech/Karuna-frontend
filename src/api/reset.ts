/** localStorage key of the in-browser mock database (shared with `src/mock/db.ts`). */
export const MOCK_DB_KEY = 'karun_db_v2';

/** True when the app runs against the in-browser mock backend (the default). */
export const isMockMode = (): boolean => process.env.NEXT_PUBLIC_API_MODE !== 'http';

/** Mock mode only: drops the mock database (on the staff site, the public site's copy too); the next request reseeds it. */
export async function resetMockData(): Promise<void> {
  if (!isMockMode()) return;
  try {
    localStorage.removeItem(MOCK_DB_KEY);
  } catch {
    // storage unavailable: nothing to reset
  }
  const shared = await import('./sharedStore');
  if (shared.usesSharedStore()) await shared.resetSharedStore();
}
