/* A choice (department, desk) that survives page changes inside one browser tab. */
import { useCallback, useEffect, useState } from 'react';

/** The stored id when it is still one of `ids`, otherwise the first id. `set` stores a new choice. */
export function useStoredChoice(key: string, ids: string[]): [string | undefined, (id: string) => void] {
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => {
    try {
      setStored(window.sessionStorage.getItem(key));
    } catch {
      setStored(null);
    }
  }, [key]);
  const set = useCallback((id: string) => {
    setStored(id);
    try {
      window.sessionStorage.setItem(key, id);
    } catch {
      // storage blocked: the choice lasts until the page changes
    }
  }, [key]);
  const chosen = stored && ids.includes(stored) ? stored : ids[0];
  return [chosen, set];
}
