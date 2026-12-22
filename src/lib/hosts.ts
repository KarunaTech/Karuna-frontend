// Two sites on one app: the public site (e.g. karuna.com) and the staff site on the `admin.` subdomain
// (e.g. admin.karuna.com). Locally they are karuna.localhost:<port> and admin.karuna.localhost:<port>: browsers count
// those two as one site (like karuna.com and admin.karuna.com), which the demo data bridge needs, while plain
// `localhost` and `admin.localhost` count as two. Used by `src/proxy.ts` on the server and by pages in the browser.

export const ADMIN_SUBDOMAIN = 'admin';

/** Local stand-in for the production domain. */
export const LOCAL_DOMAIN = 'karuna.localhost';

/** First path segments of the staff site: sign-in and every staff portal. Everything else is the public site. */
export const STAFF_SECTIONS = ['login', 'hospital', 'platform', 'department', 'doctor', 'reception', 'pharmacy'] as const;

/** True for a staff-site path such as `/login` or `/hospital/staff` (not `/hospitals` or `/doctors`). */
export function isStaffPath(pathname: string): boolean {
  const first = pathname.split('/')[1] ?? '';
  return (STAFF_SECTIONS as readonly string[]).includes(first);
}

/**
 * Local development only: the host to use instead of a bare local name, or null when the host is fine.
 * `localhost:3001` / `127.0.0.1:3001` → `karuna.localhost:3001`; `admin.localhost:3001` → `admin.karuna.localhost:3001`.
 */
export function localCanonicalHost(host: string): string | null {
  const [name, port] = host.toLowerCase().split(':');
  const suffix = port ? `:${port}` : '';
  if (name === 'localhost' || name === '127.0.0.1') return `${LOCAL_DOMAIN}${suffix}`;
  if (name === `${ADMIN_SUBDOMAIN}.localhost`) return `${ADMIN_SUBDOMAIN}.${LOCAL_DOMAIN}${suffix}`;
  return null;
}

/** True when the host (with or without a port) is the staff site, e.g. `admin.localhost:3001`. */
export function isAdminHost(host: string): boolean {
  return host.toLowerCase().startsWith(`${ADMIN_SUBDOMAIN}.`);
}

/** The public site's host for either site's host: `admin.localhost:3001` → `localhost:3001`. */
export function publicHost(host: string): string {
  return isAdminHost(host) ? host.slice(ADMIN_SUBDOMAIN.length + 1) : host;
}

/** The staff site's host for either site's host: `www.karuna.com` → `admin.karuna.com`. */
export function adminHost(host: string): string {
  if (isAdminHost(host)) return host;
  return `${ADMIN_SUBDOMAIN}.${host.replace(/^www\./i, '')}`;
}

/** In the browser: true on the staff site. False during server rendering. */
export function onAdminSite(): boolean {
  return typeof window !== 'undefined' && isAdminHost(window.location.host);
}

/** In the browser: the public site's origin, e.g. `http://localhost:3001`. */
export function publicOrigin(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.protocol}//${publicHost(window.location.host)}`;
}

/** In the browser: the staff site's origin, e.g. `http://admin.localhost:3001`. */
export function adminOrigin(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.protocol}//${adminHost(window.location.host)}`;
}
