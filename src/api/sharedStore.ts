// Demo (mock) mode on the staff site only. Browsers keep localStorage per origin, so admin.localhost:3001 would
// otherwise get its own, separate demo database. Instead the staff site works on the public site's copy: before each
// mock request it pulls the database and this browser's device id from the public site (through `public/mock-store.html`
// in a hidden iframe) into its own localStorage, runs the request, and pushes the database back if it changed.
import { onAdminSite, publicOrigin } from '@/lib/hosts';
import { DEVICE_KEY, getDeviceId } from '@/lib/device';
import { MOCK_DB_KEY } from './reset';

type Reply = { type: 'karuna-store'; id: number; value: string | null; ok: boolean };

let frame: Promise<Window> | undefined;
let nextId = 0;
const waiting = new Map<number, (r: Reply) => void>();

/** True when demo data must be shared with the public site: the staff site, in mock mode. */
export function usesSharedStore(): boolean {
  return process.env.NEXT_PUBLIC_API_MODE !== 'http' && onAdminSite();
}

function bridge(): Promise<Window> {
  frame ??= new Promise((resolve, reject) => {
    const origin = publicOrigin();
    window.addEventListener('message', (e) => {
      const m = e.data as Reply | undefined;
      if (e.origin !== origin || !m || m.type !== 'karuna-store') return;
      waiting.get(m.id)?.(m);
      waiting.delete(m.id);
    });
    const el = document.createElement('iframe');
    el.src = `${origin}/mock-store.html`;
    el.title = 'Demo data';
    el.hidden = true;
    el.setAttribute('aria-hidden', 'true');
    el.onload = () => (el.contentWindow ? resolve(el.contentWindow) : reject(new Error('Demo storage did not load')));
    el.onerror = () => reject(new Error('Demo storage did not load'));
    document.body.appendChild(el);
  });
  return frame;
}

async function call(op: 'get' | 'set' | 'remove', key: string, value?: string): Promise<string | null> {
  const win = await bridge();
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(new Error('Demo storage did not answer'));
    }, 5000);
    waiting.set(id, (r) => {
      clearTimeout(timer);
      if (r.ok) resolve(r.value);
      else reject(new Error('Demo storage refused the request'));
    });
    win.postMessage({ type: 'karuna-store', id, op, key, value }, publicOrigin());
  });
}

/** Copies a key from the public site into this site's localStorage (or removes it here when the public site has none). */
async function pull(key: string): Promise<string | null> {
  const value = await call('get', key);
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  return value;
}

let queue: Promise<unknown> = Promise.resolve();

/** Runs one mock request against the public site's demo data. Requests run one at a time. */
export function withSharedStore<T>(run: () => Promise<T>): Promise<T> {
  const task = queue.then(async () => {
    const device = await pull(DEVICE_KEY);
    const before = await pull(MOCK_DB_KEY);
    try {
      return await run();
    } finally {
      // The public site had no device id yet: give it the one this request created, so both sites agree.
      const deviceNow = localStorage.getItem(DEVICE_KEY);
      if (device === null && deviceNow) await call('set', DEVICE_KEY, deviceNow);
      const after = localStorage.getItem(MOCK_DB_KEY);
      if (after !== before) await (after === null ? call('remove', MOCK_DB_KEY) : call('set', MOCK_DB_KEY, after));
    }
  });
  queue = task.catch(() => undefined);
  return task;
}

let prepared: Promise<void> | undefined;

/** Agrees on this browser's device id with the public site before anything signs in (staff devices are checked). */
export function prepareSharedStore(): Promise<void> {
  prepared ??= withSharedStore(async () => {
    getDeviceId();
  });
  return prepared;
}

/** Drops the demo database on the public site too (the staff site's "reset demo data"). */
export async function resetSharedStore(): Promise<void> {
  await call('remove', MOCK_DB_KEY);
}
