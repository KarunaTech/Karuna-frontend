import { useSyncExternalStore } from 'react';
import * as Store from './store';

/**
 * Re-render whenever MediBook data changes: a write in this tab, a write in another tab,
 * a staff session change, or the once-a-minute clock tick (slots "pass" as time moves).
 * Returns a version number you can use as an effect dependency.
 */
export function useStore() {
  return useSyncExternalStore(Store.subscribe, Store.getVersion, () => 0);
}
