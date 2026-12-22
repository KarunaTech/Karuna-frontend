/* Platform admin: verify a hospital's contacts (primary, and secondary when there is one). A 6-digit code goes to
   the email or the mobile; the contact reads it back and the platform admin enters it. A verified primary email
   activates a hospital that has never been live. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ApiError, api, isMockMode } from '@/api';
import type { ContactChannel, ContactRole, HospitalDto, OrganizationContactDto } from '@/dto';
import { t } from '@/i18n';
import { contactName, fullMobile } from '@/lib/contact';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import { VerificationBadge } from './ContactPersonFields';

function ChannelRow({ hospital, role, c, channel }: { hospital: HospitalDto; role: ContactRole; c: OrganizationContactDto; channel: ContactChannel }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [code, setCode] = useState('');
  const v = channel === 'EMAIL' ? c.verification.email : c.verification.mobile;
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['platform', 'hospital', hospital.id] });
    queryClient.invalidateQueries({ queryKey: ['platform', 'hospitals'] });
    queryClient.invalidateQueries({ queryKey: ['public'] });
  };
  const send = useMutation({
    mutationFn: () => api.hospital.sendContactCode({ hospitalId: hospital.id }, { contact: role, channel }),
    onSuccess: (r) => {
      toast(t('verify.sent', { to: r.sentTo }), 'success');
      refresh();
    },
  });
  const verify = useMutation({
    mutationFn: () => api.hospital.verifyContact({ hospitalId: hospital.id }, { contact: role, channel, code: code.trim() }),
    onSuccess: (h) => {
      setCode('');
      toast(role === 'PRIMARY' && channel === 'EMAIL' && h.active && !hospital.active ? t('verify.activated', { name: h.name }) : t('verify.done'), 'success');
      refresh();
    },
    onError: refresh,
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    verify.mutate();
  };
  const codeError = verify.error instanceof ApiError ? verify.error.fieldErrors?.code : undefined;
  return (
    <section className="verify-row" data-channel={channel}>
      <div className="verify-head">
        <div>
          <b>{t(channel === 'EMAIL' ? 'contact.email' : 'contact.mobile')}</b>
          <div className="muted">{channel === 'EMAIL' ? c.email : fullMobile(c)}</div>
        </div>
        <VerificationBadge v={v} />
      </div>
      {v.status !== 'VERIFIED' && (
        <form className="verify-actions" onSubmit={onSubmit} noValidate>
          <button type="button" className="btn btn-ghost btn-sm" data-send onClick={() => send.mutate()} disabled={send.isPending}>
            {v.status === 'PENDING' ? t('verify.resend') : t(channel === 'EMAIL' ? 'verify.sendEmail' : 'verify.sendSms')}
          </button>
          {v.status === 'PENDING' && (
            <>
              <input className="input verify-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456"
                aria-label={t('verify.code')} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-invalid={!!codeError} />
              <button type="submit" className="btn btn-primary btn-sm" data-verify disabled={code.length !== 6 || verify.isPending}>{t('verify.confirm')}</button>
            </>
          )}
          {codeError && <small className="field-error" style={{ flexBasis: '100%' }}>{codeError}</small>}
          {!codeError && <ErrorText error={send.error ?? verify.error} />}
        </form>
      )}
    </section>
  );
}

export default function ContactVerificationDialog({ hospitalId, onClose }: { hospitalId: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['platform', 'hospital', hospitalId], queryFn: () => api.hospital.get({ hospitalId }) });
  const h = q.data;
  return (
    <Modal title={h ? t('verify.titleFor', { name: h.name }) : t('verify.title')}>
      {!h ? <ErrorText error={q.error} /> : (
        <div style={{ display: 'grid', gap: 14 }} id="contact-verification">
          <p className="muted small" style={{ margin: 0 }}>{h.activatedAt ? t('verify.textLive') : t('verify.textNew')}</p>
          {([['PRIMARY', h.primaryContact], ['SECONDARY', h.secondaryContact]] as const).map(([role, c]) => c && (
            <div key={role} className="verify-person" data-role={role}>
              <p style={{ margin: 0 }}>
                <small className="muted">{t(role === 'PRIMARY' ? 'platform.section.primary' : 'platform.section.secondary')}</small><br />
                <b>{contactName(c)}</b> · {c.designation || '—'}
              </p>
              <ChannelRow hospital={h} role={role} c={c} channel="EMAIL" />
              <ChannelRow hospital={h} role={role} c={c} channel="MOBILE" />
            </div>
          ))}
          {isMockMode() && <p className="muted small" style={{ margin: 0 }}>{t('verify.demoHint')}</p>}
        </div>
      )}
      <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
        <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.done')}</button>
      </div>
    </Modal>
  );
}
