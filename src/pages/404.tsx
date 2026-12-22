import { useRouter } from 'next/router';
import { useEffect } from 'react';

/**
 * Pages whose address holds an id (a doctor, a hospital, a visit). On static hosting such as GitHub Pages there is no file
 * for `/hospitals/hos-ktm`, so the host serves this 404 page; it then opens the right page in the browser.
 */
const DYNAMIC = [/^\/doctors\/[^/]+\/?$/, /^\/hospitals\/[^/]+\/?$/, /^\/platform\/doctors\/[^/]+\/?$/, /^\/platform\/plans\/[^/]+\/?$/, /^\/platform\/hospitals\/[^/]+\/?$/, /^\/platform\/hospitals\/[^/]+\/patients\/[^/]+\/?$/, /^\/doctor\/patients\/[^/]+\/?$/, /^\/doctor\/visit\/[^/]+\/?$/];

/** Unknown addresses fall back to the home page, like the original app. */
export default function NotFound() {
  const router = useRouter();
  useEffect(() => {
    if (!router.isReady) return;
    const path = router.asPath.split(/[?#]/)[0];
    router.replace(DYNAMIC.some((re) => re.test(path)) ? router.asPath : '/');
  }, [router]);
  return null;
}
