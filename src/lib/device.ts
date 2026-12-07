// Identity of this browser for the staff device lock. Used by both the mock and the HTTP backend.
export const DEVICE_KEY = 'karun_device_id';

const memory = new Map<string, string>();

function store(): Pick<Storage, 'getItem' | 'setItem'> {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // access denied: fall back to memory
  }
  return { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) };
}

function randomId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return `dev_${c.randomUUID().replace(/-/g, '')}`;
  return `dev_${Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join('')}`;
}

/** The id of this browser, created on first use and kept in localStorage `karun_device_id`. */
export function getDeviceId(): string {
  const s = store();
  let id = s.getItem(DEVICE_KEY);
  if (!id) {
    id = randomId();
    s.setItem(DEVICE_KEY, id);
  }
  return id;
}
