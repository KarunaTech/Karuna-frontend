// Splits the app into two sites by host name (see `src/lib/hosts.ts`):
// - staff site, `admin.<domain>`: `/` is the staff sign-in; staff portals live here; public pages send you to the public site.
// - public site, `<domain>`: staff pages send you to the staff site (`/login` → its home page).
// Locally the sites are karuna.localhost:<port> and admin.karuna.localhost:<port>; plain localhost redirects there.
import { NextResponse, type NextRequest } from 'next/server';
import { adminHost, isAdminHost, isStaffPath, localCanonicalHost, publicHost } from './lib/hosts';

export function proxy(request: NextRequest) {
  const host = request.headers.get('host') ?? request.nextUrl.host;
  const { pathname, search } = request.nextUrl;
  const to = (targetHost: string, path: string) => {
    const url = new URL(`${request.nextUrl.protocol}//${targetHost}${path}${search}`);
    return NextResponse.redirect(url, 307);
  };

  // Local development: move bare `localhost` to karuna.localhost, so both sites share demo data.
  const local = localCanonicalHost(host);
  if (local) return to(local, pathname);

  if (isAdminHost(host)) {
    if (pathname === '/') return NextResponse.rewrite(new URL('/login', request.url));
    if (!isStaffPath(pathname)) return to(publicHost(host), pathname);
    return NextResponse.next();
  }
  if (isStaffPath(pathname)) return to(adminHost(host), pathname === '/login' ? '/' : pathname);
  return NextResponse.next();
}

export const config = {
  // Pages only: not Next's own files, API routes, the storage bridge or files with an extension (images, icons).
  matcher: ['/((?!_next/|api/|mock-store|.*\\.[a-zA-Z0-9]+$).*)'],
};
