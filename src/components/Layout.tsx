import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '@/i18n';
import { BRAND } from '@/lib/brand';
import { now } from '@/lib/clock';
import { onAdminSite, publicOrigin } from '@/lib/hosts';
import { POSITION_HOME, useSession } from '@/lib/session';
import { formatDateBoth, nptToday } from '@/lib/time';
import { useModal } from './Modal';
import { useMotion } from './Motion';

export default function Layout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { closeAll } = useModal();
  const { session, activePosition } = useSession();
  const main = useRef<HTMLElement>(null);

  // Pages render only after the app has mounted (session and data live in this browser).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Staff site (admin.<domain>): no public navigation. Known only in the browser, so after mounting.
  const adminSite = mounted && onAdminSite();

  // Dialogs belong to the page we left.
  useEffect(() => {
    router.events.on('routeChangeStart', closeAll);
    return () => router.events.off('routeChangeStart', closeAll);
  }, [router, closeAll]);

  useMotion(main, `${router.asPath}|${mounted}`);

  const section = router.pathname.split('/')[1] || '';
  const isStaff = !!session && session.user.kind === 'STAFF';
  const links: [string, string][] = [
    ['/doctors', t('nav.findDoctors')],
    ['/hospitals', t('nav.hospitals')],
    ['/book', t('nav.book')],
    ['/patient', t('nav.myAppointments')],
    ['/partner', t('nav.partner')],
  ];
  const home = session && activePosition ? POSITION_HOME[activePosition] : '/';

  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link href={isStaff ? home : '/'} className="brand">
            <span className="logo" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" /></svg></span>
            <span>{BRAND}</span>
          </Link>
          <nav id="nav" aria-label={t('nav.main')}>
            {!mounted ? null : isStaff ? (
              <Link href={home} className="active">{t('nav.portal', { name: session.user.name })}</Link>
            ) : adminSite ? (
              <a href={publicOrigin()}>{t('nav.publicSite', { brand: BRAND })}</a>
            ) : (
              <>
                {links.map(([href, label]) => (
                  <Link key={href} href={href} className={section === href.slice(1) ? 'active' : ''}>{label}</Link>
                ))}
                {session && <Link href="/patient" className={section === 'patient' ? 'active' : ''}>{session.user.name}</Link>}
              </>
            )}
          </nav>
        </div>
      </header>

      <main id="app" ref={main}>{mounted ? children : null}</main>

      <footer className="footer">
        <div className="container footer-inner">
          <span>© {BRAND} · {mounted ? formatDateBoth(nptToday(now())) : ''} · {t('footer.demo')}</span>
          {!isStaff && !adminSite && <Link href="/partner" className="footer-link">{t('footer.partner')}</Link>}
        </div>
      </footer>
    </>
  );
}
