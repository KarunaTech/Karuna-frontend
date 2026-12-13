import { useRouter } from 'next/router';
import { useEffect, useState, type FormEvent } from 'react';
import { api, isMockMode } from '@/api';
import ErrorText from '@/components/ErrorText';
import { useToast } from '@/components/Toast';
import { Roll } from '@/components/ui';
import type { AddressDto, Gender } from '@/dto';
import { NEW_PATIENT_NAME } from '@/dto';
import { t } from '@/i18n';
import { DEMO_PATIENT_PHONE } from '@/lib/demo';
import { safeNext } from '@/lib/booking-nav';
import { useSession } from '@/lib/session';
import { bad } from '@/components/admin/form';
import AddressFields, { addressBlank, EMPTY_ADDRESS, trimAddress } from '@/components/AddressFields';

/** /patient/login: phone number, then the SMS one-time code. */
export default function PatientLogin() {
  const router = useRouter();
  const toast = useToast();
  const { session, loginPatient, refresh } = useSession();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [address, setAddress] = useState<AddressDto>(EMPTY_ADDRESS);

  const next = safeNext(router.query.next) ?? '/patient';

  // A patient whose profile still has the placeholder name (first OTP login) fills in the profile before continuing.
  const isPatient = session?.user.kind === 'PATIENT';
  useEffect(() => {
    if (!isPatient) return;
    let live = true;
    api.patients.me().then(
      (me) => {
        if (!live) return;
        if (me.name === NEW_PATIENT_NAME) setNeedsProfile(true);
        else router.replace(next);
      },
      () => { if (live) router.replace(next); },
    );
    return () => { live = false; };
  }, [isPatient, router, next]);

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
    });
  };

  const saveProfile = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => {
      await api.patients.updateMe({ name: name.trim(), dob: dob || undefined, gender: gender || undefined, address: addressBlank(address) ? undefined : trimAddress(address) });
      await refresh();
      router.replace(next);
    });
  };

  return (
    <section className="container login-wrap">
      {needsProfile ? (
        <form className="panel login" id="patient-profile" onSubmit={saveProfile}>
          <h2>{t('login.profileTitle')}</h2>
          <p className="muted">{t('login.profileIntro')}</p>
          <label className="field"><span>{t('patient.name')}</span>
            <input className="input" name="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required {...bad(error, 'name')} />
          </label>
          <div className="btn-row">
            <label className="field"><span>{t('patient.dob')}</span>
              <input className="input" type="date" name="dob" value={dob} onChange={(e) => setDob(e.target.value)} {...bad(error, 'dob')} />
            </label>
            <label className="field"><span>{t('patient.gender')}</span>
              <select className="input" name="gender" value={gender} onChange={(e) => setGender(e.target.value as Gender | '')}>
                <option value="">{t('patient.genderNone')}</option>
                {(['MALE', 'FEMALE', 'OTHER'] as Gender[]).map((g) => <option key={g} value={g}>{t(`gender.${g}`)}</option>)}
              </select>
            </label>
          </div>
          <AddressFields field="address" value={address} onChange={setAddress} error={error} title={t('address.optional')} />
          <ErrorText error={error} />
          <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}><Roll>{t('login.profileSave')}</Roll></button>
        </form>
      ) : sentTo === null ? (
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
          <ErrorText error={error} messages={{ UNAUTHENTICATED: t('login.otpWrong') }} />
          <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}><Roll>{t('login.verify')}</Roll></button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSentTo(null); setOtp(''); setError(null); }}>{t('login.changePhone')}</button>
        </form>
      )}
    </section>
  );
}
