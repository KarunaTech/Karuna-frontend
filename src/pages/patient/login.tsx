import { useRouter } from 'next/router';
import { useEffect, useState, type FormEvent } from 'react';
import { api, isMockMode } from '@/api';
import ErrorText from '@/components/ErrorText';
import { useToast } from '@/components/Toast';
import { Roll } from '@/components/ui';
import { t } from '@/i18n';
import { DEMO_PATIENT_PHONE } from '@/lib/demo';
import { safeNext } from '@/lib/booking-nav';
import { useSession } from '@/lib/session';

/** /patient/login: phone number, then the SMS one-time code. */
export default function PatientLogin() {
  const router = useRouter();
  const toast = useToast();
  const { session, loginPatient } = useSession();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const next = safeNext(router.query.next) ?? '/patient';

  useEffect(() => {
    if (session?.user.kind === 'PATIENT') router.replace(next);
  }, [session, router, next]);

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const requestOtp = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => {
      const sent = await api.auth.patientRequestOtp({ phone: phone.trim() });
      setSentTo(sent.phone);
    });
  };

  const verify = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => {
      await loginPatient(sentTo ?? phone, otp.trim());
      toast(t('login.signedIn'), 'success');
      router.push(next);
    });
  };

  return (
    <section className="container login-wrap">
      {sentTo === null ? (
        <form className="panel login" id="otp-request" onSubmit={requestOtp}>
          <h2>{t('login.patientTitle')}</h2>
          <p className="muted">{t('login.patientIntro')}</p>
          <label className="field"><span>{t('login.phone')}</span>
            <input className="input" name="phone" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" required />
          </label>
          <ErrorText error={error} />
          <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}><Roll>{t('login.sendCode')}</Roll></button>
          {isMockMode() && (
            <div className="demo-creds">
              <button type="button" className="demo-acc" onClick={() => setPhone(DEMO_PATIENT_PHONE)}><b>{DEMO_PATIENT_PHONE}</b></button>
            </div>
          )}
        </form>
      ) : (
        <form className="panel login" id="otp-verify" onSubmit={verify}>
          <h2>{t('login.patientTitle')}</h2>
          <p className="muted">{t('login.otpSent', { phone: sentTo })}</p>
          <label className="field"><span>{t('login.otp')}</span>
            <input className="input" name="otp" inputMode="numeric" value={otp} onChange={(e) => setOtp(e.target.value)} autoComplete="one-time-code" required />
          </label>
          <ErrorText error={error} />
          <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}><Roll>{t('login.verify')}</Roll></button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSentTo(null); setOtp(''); setError(null); }}>{t('login.changePhone')}</button>
        </form>
      )}
    </section>
  );
}
