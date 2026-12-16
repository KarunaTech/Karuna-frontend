import { useRouter } from 'next/router';
import { useEffect, useState, type FormEvent } from 'react';
import { isMockMode, resetMockData } from '@/api';
import ErrorText from '@/components/ErrorText';
import { useToast } from '@/components/Toast';
import { Roll } from '@/components/ui';
import { t } from '@/i18n';
import { DEMO_PASSWORD, DEMO_STAFF } from '@/lib/demo';
import { POSITION_HOME, clearStoredSession, useSession } from '@/lib/session';

/** /login: staff sign in (username, password, this browser's device). */
export default function StaffLogin() {
  const router = useRouter();
  const toast = useToast();
  const { session: current, positions, ready, login, logout, setActivePosition } = useSession();
  // A signed-in patient still gets the staff form; only staff sessions are routed on.
  const session = current?.user.kind === 'STAFF' ? current : null;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const mock = isMockMode();

  // One position: straight to its home. Several: the picker below.
  useEffect(() => {
    if (session && positions.length === 1) router.replace(POSITION_HOME[positions[0]]);
  }, [session, positions, router]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login({ username: username.trim(), password });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    clearStoredSession();
    resetMockData();
    window.location.reload();
  };

  if (!ready) return null;

  if (session && positions.length > 1) {
    return (
      <section className="container login-wrap">
        <div className="panel login" id="position-picker">
          <h2>{t('login.pickPosition')}</h2>
          <p className="muted">{t('login.pickPositionHint')}</p>
          {positions.map((r) => (
            <button key={r} type="button" className="btn btn-outline btn-block" onClick={() => {
              toast(t('login.welcome', { name: session.user.name }), 'success');
              setActivePosition(r);
              router.push(POSITION_HOME[r]);
            }}><Roll>{t(`position.${r}`)}</Roll></button>
          ))}
          <button type="button" id="picker-signout" className="btn btn-ghost btn-sm" onClick={() => {
            logout();
            toast(t('login.signedOut'));
          }}>{t('nav.signOut')}</button>
        </div>
      </section>
    );
  }

  return (
    <section className="container login-wrap">
      <form className="panel login" id="login-form" onSubmit={onSubmit}>
        <h2>{t('login.staffTitle')}</h2>
        <p className="muted">{t('login.staffIntro')}</p>
        <label className="field"><span>{t('login.username')}</span>
          <input className="input" name="username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>
        <label className="field"><span>{t('login.password')}</span>
          <input className="input" name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        <ErrorText error={error} />
        <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}><Roll>{busy ? t('login.signingIn') : t('login.signIn')}</Roll></button>
        {mock && (
          <div className="demo-creds">
            <p className="small muted">{t('login.demoAccounts')}</p>
            {DEMO_STAFF.map((u) => (
              <button key={u.username} type="button" className="demo-acc" onClick={() => {
                setUsername(u.username);
                setPassword(DEMO_PASSWORD);
              }}>
                <b>{u.username}</b><span>{t(`position.${u.position}`)}</span>
              </button>
            ))}
            <p className="small muted">{t('login.resetDemoHint')}</p>
            <button type="button" id="reset-demo" className="btn btn-ghost btn-sm" onClick={reset}>{t('login.resetDemo')}</button>
          </div>
        )}
      </form>
    </section>
  );
}
