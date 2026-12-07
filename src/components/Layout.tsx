import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BRAND } from '@/lib/brand';
import { useStore } from '@/lib/hooks';
import { currentUser } from '@/lib/session';
import { useModal } from './Modal';
import { useMotion } from './Motion';

const PATIENT_LINKS: [string, string][] = [
  ['/doctors', 'Find doctors'],
  ['/hospitals', 'Hospitals'],
  ['/book', 'Book appointment'],
  ['/my-appointments', 'My appointments'],
  ['/staff', 'Staff login'],
];

export default function Layout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { closeAll } = useModal();
  const main = useRef<HTMLElement>(null);
  useStore();

  // All data lives in this browser, so pages render only after the app has mounted.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const user = mounted ? currentUser() : null;
  const onStaff = router.pathname === '/staff' || router.pathname.startsWith('/staff/');
  // Patient pages are not available while a staff member is signed in.
  const blocked = !!user && !onStaff;

  useEffect(() => {
    if (blocked) router.replace('/staff/appointments');
  }, [blocked, router]);

  // Dialogs belong to the page we left.
  useEffect(() => {
    router.events.on('routeChangeStart', closeAll);
    return () => router.events.off('routeChangeStart', closeAll);
  }, [router, closeAll]);

  useMotion(main, `${router.asPath}|${mounted}`);

  const section = router.pathname.split('/')[1] || '';

  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link href={user ? '/staff' : '/'} className="brand">
            <span className="logo" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" /></svg></span>
            <span>{BRAND}</span>
          </Link>
          <nav id="nav" aria-label="Main">
            {!mounted ? null : user ? (
              // Signed-in staff only see the staff portal; patient links return after sign-out.
              <Link href="/staff" className="active">Staff portal · {user.name}</Link>
            ) : (
              PATIENT_LINKS.map(([href, label]) => (
                <Link key={href} href={href} className={section === href.slice(1) ? 'active' : ''}>{label}</Link>
              ))
            )}
          </nav>
        </div>
      </header>

      <main id="app" ref={main}>{mounted && !blocked ? children : null}</main>

      <footer className="footer">
        <div className="container">© {mounted ? new Date().getFullYear() : ''} {BRAND} · Front-end demo — all data is stored in this browser only.</div>
      </footer>
    </>
  );
}
