/* Public "Become our partner" page. The hero explains what Karuna is (an outpatient EHR platform) with the onboarding
   request beside it as a three-step form; below: who it is for, how an organization is structured (organization →
   facility → department → people), country configuration, modules, onboarding steps, plans and FAQ. */
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError } from '@/api';
import AddressFields, { EMPTY_ADDRESS, trimAddress } from '@/components/AddressFields';
import ErrorText from '@/components/ErrorText';
import Icon, { type IconName } from '@/components/Icon';
import PlanCard, { PUBLIC_PLANS_KEY } from '@/components/PlanCard';
import type { CSSVars } from '@/components/patient/nav';
import {
  HOSPITAL_TYPES,
  type AddressDto,
  type HospitalType,
  type PartnerContactDto,
  type PartnerSubmittedDto,
  type SubmitPartnerRequest,
} from '@/dto';
import { t, type MessageKey } from '@/i18n';

const WHY: { icon: IconName; key: 'booking' | 'desk' | 'billing' | 'doctor' | 'pharmacy' | 'reports' }[] = [
  { icon: 'calendar', key: 'booking' },
  { icon: 'ticket', key: 'desk' },
  { icon: 'card', key: 'billing' },
  { icon: 'stethoscope', key: 'doctor' },
  { icon: 'pill', key: 'pharmacy' },
  { icon: 'pulse', key: 'reports' },
];

const STEPS: { icon: IconName; n: 1 | 2 | 3 | 4 }[] = [
  { icon: 'clipboard', n: 1 },
  { icon: 'shield', n: 2 },
  { icon: 'settings', n: 3 },
  { icon: 'calendar', n: 4 },
];

const SETTINGS: { icon: IconName; key: 'practice' | 'specialty' | 'group' | 'opd' }[] = [
  { icon: 'userPlus', key: 'practice' },
  { icon: 'stethoscope', key: 'specialty' },
  { icon: 'pin', key: 'group' },
  { icon: 'building', key: 'opd' },
];

/** The hierarchy from the product vision: platform → organization (tenant) → facility → department → providers and staff. */
const LEVELS: { icon: IconName; key: 'platform' | 'org' | 'facility' | 'department' | 'people' }[] = [
  { icon: 'shield', key: 'platform' },
  { icon: 'briefcase', key: 'org' },
  { icon: 'pin', key: 'facility' },
  { icon: 'building', key: 'department' },
  { icon: 'users', key: 'people' },
];

const COUNTRY_SETTINGS = ['regulations', 'languages', 'addresses', 'currencies', 'licensing', 'billing', 'workflows'] as const;

/** How many plans this page shows; the rest are on /partner/plans. */
const SHOWN_PLANS = 3;

export default function PartnerPage() {
  return (
    <>
      <Hero />
      <Settings />
      <Structure />
      <Global />
      <Why />
      <Steps />
      <Plans />
      <Faq />
    </>
  );
}

/* ---------------- hero: what Karuna is, with the onboarding request beside it ---------------- */
function Hero() {
  return (
    <section className="partner-hero" aria-labelledby="partner-title">
      <div className="container partner-hero-inner">
        <div className="hero-copy partner-hero-copy">
          <span className="eyebrow reveal"><span className="live-dot" />{t('partner.eyebrow')}</span>
          <h1 className="hero-title reveal" id="partner-title">{t('partner.titleA')} <em className="serif">{t('partner.titleB')}</em></h1>
          <p className="lead reveal">{t('partner.lead')}</p>
          <ul className="ticks reveal">
            <li><Icon name="check" />{t('partner.tick1')}</li>
            <li><Icon name="check" />{t('partner.tick2')}</li>
            <li><Icon name="check" />{t('partner.tick3')}</li>
          </ul>
          <div className="partner-ready reveal">
            <h3>{t('partner.aside.needTitle')}</h3>
            <ul className="partner-need">
              {(['partner.aside.need1', 'partner.aside.need3'] as const).map((k) => (
                <li key={k}><Icon name="check" />{t(k)}</li>
              ))}
            </ul>
          </div>
          <div className="hero-actions reveal">
            <a className="btn btn-outline" href="#about">{t('partner.ctaLearn')}</a>
            <a className="btn btn-ghost" href="#steps">{t('partner.ctaSteps')}</a>
          </div>
        </div>
        <ApplyForm />
      </div>
    </section>
  );
}

/* ---------------- who it is for ---------------- */
function Settings() {
  return (
    <section className="container section" id="about" aria-labelledby="settings-title">
      <div className="section-title reveal">
        <span className="kicker">{t('partner.settings.kicker')}</span>
        <h2 id="settings-title">{t('partner.settings.titleA')} <em className="serif">{t('partner.settings.titleB')}</em></h2>
        <p className="muted">{t('partner.settings.intro')}</p>
      </div>
      <div className="partner-settings">
        {SETTINGS.map((x, i) => (
          <div key={x.key} className="card reveal" style={{ '--d': `${i * 90}ms` } as CSSVars}>
            <span className="card-icon"><Icon name={x.icon} /></span>
            <h3>{t(`partner.settings.${x.key}.title`)}</h3>
            <p>{t(`partner.settings.${x.key}.text`)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------------- how an organization is structured ---------------- */
function Structure() {
  return (
    <section className="section-cream" aria-labelledby="structure-title">
      <div className="container section partner-structure">
        <div className="partner-structure-copy reveal">
          <span className="kicker">{t('partner.structure.kicker')}</span>
          <h2 id="structure-title">{t('partner.structure.titleA')} <em className="serif">{t('partner.structure.titleB')}</em></h2>
          <p>{t('partner.structure.intro')}</p>
        </div>
        <ol className="org-levels" id="org-levels">
          {LEVELS.map((l, i) => (
            <li key={l.key} className={`org-level reveal${l.key === 'org' ? ' is-tenant' : ''}`} style={{ '--lvl': i, '--d': `${i * 90}ms` } as CSSVars}>
              <span className="org-icon"><Icon name={l.icon} /></span>
              <div className="org-body">
                <h3>{t(`partner.level.${l.key}.title`)}</h3>
                <p>{t(`partner.level.${l.key}.text`)}</p>
              </div>
              <div className="org-example"><small>{t('partner.structure.example')}</small><span>{t(`partner.level.${l.key}.example`)}</span></div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------------- country configuration and tenant separation ---------------- */
function Global() {
  return (
    <section className="container section partner-global" aria-labelledby="global-title">
      <div className="partner-global-main reveal">
        <span className="kicker">{t('partner.global.kicker')}</span>
        <h2 id="global-title">{t('partner.global.titleA')} <em className="serif">{t('partner.global.titleB')}</em></h2>
        <p>{t('partner.global.text')}</p>
        <ul className="partner-config">
          {COUNTRY_SETTINGS.map((k) => <li key={k}><Icon name="settings" />{t(`partner.global.${k}`)}</li>)}
        </ul>
      </div>
      <div className="panel partner-secure reveal">
        <span className="card-icon"><Icon name="shield" /></span>
        <h3>{t('partner.secure.title')}</h3>
        <ul className="partner-need">
          {([1, 2, 3, 4] as const).map((n) => <li key={n}><Icon name="check" />{t(`partner.secure.${n}`)}</li>)}
        </ul>
      </div>
    </section>
  );
}

/* ---------------- what the organization gets ---------------- */
function Why() {
  return (
    <section className="container section" aria-labelledby="why-title">
      <div className="section-title reveal">
        <span className="kicker">{t('partner.why.kicker')}</span>
        <h2 id="why-title">{t('partner.why.titleA')} <em className="serif">{t('partner.why.titleB')}</em></h2>
      </div>
      <div className="partner-why">
        {WHY.map((w, i) => (
          <div key={w.key} className="card reveal" style={{ '--d': `${(i % 3) * 90}ms` } as CSSVars}>
            <span className="card-icon"><Icon name={w.icon} /></span>
            <h3>{t(`partner.why.${w.key}.title`)}</h3>
            <p>{t(`partner.why.${w.key}.text`)}</p>
          </div>
        ))}
      </div>
      <p className="partner-grow reveal"><Icon name="pulse" />{t('partner.why.grow')}</p>
    </section>
  );
}

/* ---------------- onboarding steps ---------------- */
function Steps() {
  return (
    <section className="hiw partner-steps" id="steps" aria-labelledby="steps-title">
      <div className="container">
        <div className="hiw-top">
          <div className="reveal">
            <span className="kicker">{t('partner.steps.kicker')}</span>
            <h2 id="steps-title">{t('partner.steps.titleA')} <em className="serif">{t('partner.steps.titleB')}</em></h2>
          </div>
          <div className="hiw-intro reveal">
            <p>{t('partner.steps.intro')}</p>
            <a className="btn btn-primary btn-lg hiw-btn" href="#apply">{t('partner.ctaApply')} <Icon name="arrow" /></a>
          </div>
        </div>
        <ol className="hiw-grid partner-steps-grid">
          {STEPS.map((st, i) => (
            <li key={st.n} className="hiw-step reveal" style={{ '--d': `${i * 110}ms` } as CSSVars}>
              <span className="hiw-icon"><Icon name={st.icon} /></span>
              {st.n === 1 && <span className="badge b-green partner-here">{t('partner.steps.here')}</span>}
              <h3><span className="hiw-no">0{st.n}</span>{t(`partner.step${st.n}.title`)}</h3>
              <p>{t(`partner.step${st.n}.text`)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------------- plans ---------------- */
function Plans() {
  const plans = useQuery({ queryKey: PUBLIC_PLANS_KEY, queryFn: () => api.plans.listPublic() }).data ?? [];
  if (plans.length === 0) return null;
  return (
    <section className="container section" id="plans" aria-labelledby="plans-title">
      <div className="section-title reveal">
        <span className="kicker">{t('partner.plans.kicker')}</span>
        <h2 id="plans-title">{t('partner.plans.titleA')} <em className="serif">{t('partner.plans.titleB')}</em></h2>
        <p className="muted">{t('partner.plans.note')}</p>
      </div>
      <div className="partner-plans">
        {plans.slice(0, SHOWN_PLANS).map((p, i) => <PlanCard key={p.id} plan={p} applyHref="#apply" delay={i * 90} />)}
      </div>
      <p className="plans-all"><Link className="btn btn-primary" href="/partner/plans" id="view-all-plans">{t('partner.plans.viewAll')} <Icon name="arrow" /></Link></p>
    </section>
  );
}

/* ---------------- the onboarding request form: a three-step stepper ---------------- */
const EMPTY_CONTACT: PartnerContactDto = { name: '', phone: '', email: '' };
const trimContact = (c: PartnerContactDto): PartnerContactDto => ({ name: c.name.trim(), phone: c.phone.trim(), email: c.email.trim() });

const EMPTY_FORM = {
  organizationName: '', registrationNumber: '', website: '',
};
type TextField = keyof typeof EMPTY_FORM;

const FORM_STEPS = ['partner.form.section1', 'partner.form.section2', 'partner.form.section3'] as const;
type FormStep = 1 | 2 | 3;
const LAST_STEP: FormStep = 3;

/** Which step shows the field a server error is keyed by. */
const stepOfField = (key: string): FormStep => {
  if (key.startsWith('address.')) return 2;
  if (key.startsWith('primaryContact.') || key.startsWith('secondaryContact.') || key === 'consent') return 3;
  return 1;
};

/** The message for one field, when the server (or the step check) rejected it. */
const msgOf = (error: unknown, key: string): string | undefined => (error instanceof ApiError ? error.fieldErrors?.[key] : undefined);

/** A labelled control and the message for it. Hints go inside the input, as its placeholder. */
function Field({ name, label, error, className, children }: { name: string; label: string; error: unknown; className?: string; children: (aria: Record<string, unknown>) => ReactNode }) {
  const msg = msgOf(error, name);
  const describedBy = msg ? `${name}-error` : undefined;
  return (
    <label className={`field${className ? ` ${className}` : ''}`}>
      <span>{label}</span>
      {children({ name, 'aria-invalid': msg ? true : undefined, 'aria-describedby': describedBy })}
      {msg && <small className="field-error" id={`${name}-error`}>{msg}</small>}
    </label>
  );
}

function ContactFields({ field, value, onChange, error }: { field: string; value: PartnerContactDto; onChange: (c: PartnerContactDto) => void; error: unknown }) {
  const set = (k: keyof PartnerContactDto) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  const input = (k: keyof PartnerContactDto, label: MessageKey, type: string, placeholder: MessageKey, extra: Record<string, string> = {}) => (
    <Field name={`${field}.${k}`} label={t(label)} error={error} className={k === 'name' ? 'span-2' : undefined}>
      {(aria) => <input className="input" type={type} value={value[k]} onChange={set(k)} placeholder={t(placeholder)} {...extra} {...aria} />}
    </Field>
  );
  return (
    <div className="partner-grid" data-contact={field}>
      {input('name', 'partner.f.contactName', 'text', 'partner.ph.contactName', { autoComplete: 'name' })}
      {input('phone', 'partner.f.contactPhone', 'tel', 'partner.ph.contactPhone', { autoComplete: 'tel' })}
      {input('email', 'partner.f.contactEmail', 'email', 'partner.ph.contactEmail', { autoComplete: 'email' })}
    </div>
  );
}

function ApplyForm() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [type, setType] = useState<HospitalType | ''>('');
  const [address, setAddress] = useState<AddressDto>(EMPTY_ADDRESS);
  const [primary, setPrimary] = useState<PartnerContactDto>(EMPTY_CONTACT);
  const [secondary, setSecondary] = useState<PartnerContactDto | null>(null);
  const [consent, setConsent] = useState(false);
  const [step, setStep] = useState<FormStep>(1);
  const [reached, setReached] = useState<FormStep>(1);
  /** Required fields missing on the current step, found before moving on. */
  const [stepError, setStepError] = useState<ApiError | null>(null);
  const [done, setDone] = useState<{ result: PartnerSubmittedDto; org: string; contact: PartnerContactDto; phone: string } | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const save = useMutation({
    mutationFn: () => {
      const body: SubmitPartnerRequest = {
        organizationName: form.organizationName.trim(),
        type: type as HospitalType,
        registrationNumber: form.registrationNumber.trim(),
        website: form.website.trim() || undefined,
        address: trimAddress(address),
        primaryContact: trimContact(primary),
        secondaryContact: secondary ? trimContact(secondary) : undefined,
        consent,
      };
      return api.partners.submit(body);
    },
    onSuccess: (result) => {
      moved.current = true;
      setDone({ result, org: form.organizationName.trim(), contact: trimContact(primary), phone: primary.phone.trim() });
    },
    onError: (e) => {
      // Go back to the first step that has a rejected field.
      const keys = Object.keys((e instanceof ApiError && e.fieldErrors) || {});
      if (keys.length > 0) setStep(Math.min(...keys.map(stepOfField)) as FormStep);
    },
  });
  const error = stepError ?? save.error;

  // After a step change, bring the card into view and move focus: to the first rejected field, else to the heading.
  useEffect(() => {
    const card = top.current;
    if (!card) return;
    const first = card.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (first) {
      first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      first.focus({ preventScroll: true });
      return;
    }
    if (!moved.current) return;
    moved.current = false;
    if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    heading.current?.focus({ preventScroll: true });
  }, [error, step, done]);

  /** Required fields of the current step that are still empty (the server checks formats on submit). */
  const missing = (): Record<string, string> => {
    const need = t('partner.form.required');
    const errs: Record<string, string> = {};
    if (step === 1) {
      if (!form.organizationName.trim()) errs.organizationName = need;
      if (!type) errs.type = need;
      if (!form.registrationNumber.trim()) errs.registrationNumber = need;
    }
    if (step === 2) {
      // Line 1, country, state and city, the same for every country.
      (['street', 'country', 'state', 'city'] as const).forEach((k) => { if (!address[k].trim()) errs[`address.${k}`] = need; });
    }
    return errs;
  };

  const goTo = (n: FormStep) => {
    moved.current = true;
    setStepError(null);
    setStep(n);
  };
  const next = () => {
    const errs = missing();
    if (Object.keys(errs).length > 0) {
      setStepError(new ApiError(422, 'VALIDATION', undefined, errs));
      return;
    }
    const n = (step + 1) as FormStep;
    setReached((r) => (n > r ? n : r));
    goTo(n);
  };

  const set = (k: TextField) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const text = (k: TextField, label: MessageKey, opts: { type?: string; className?: string; extra?: Record<string, string | number> } = {}) => (
    <Field name={k} label={t(label)} error={error} className={opts.className}>
      {(aria) => <input className="input" type={opts.type ?? 'text'} value={form[k]} onChange={set(k)} placeholder={t(`partner.ph.${k}`)} {...opts.extra} {...aria} />}
    </Field>
  );
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step < LAST_STEP) {
      next();
      return;
    }
    setStepError(null);
    save.mutate();
  };
  const reset = () => {
    setForm(EMPTY_FORM);
    setType('');
    setAddress(EMPTY_ADDRESS);
    setPrimary(EMPTY_CONTACT);
    setSecondary(null);
    setConsent(false);
    setStep(1);
    setReached(1);
    setStepError(null);
    setDone(null);
    save.reset();
    moved.current = true;
  };

  return (
    <div className="partner-form-card" id="apply" ref={top}>
      <div className="partner-form-head">
        <span className="kicker">{t('partner.form.kicker')}</span>
        <h2 id="apply-title" ref={heading} tabIndex={-1}>{t(done ? 'partner.done.title' : 'partner.form.title')}</h2>
        {!done && <p className="muted small">{t('partner.form.intro')}</p>}
      </div>

      {done ? (
        <div className="partner-done" id="partner-done" role="status">
          <span className="partner-done-icon"><Icon name="check" /></span>
          <p>{t('partner.done.text', { org: done.org.replace(/\.$/, '') })}</p>
          <div className="partner-ref">
            <small>{t('partner.done.reference')}</small>
            <b id="partner-reference">{done.result.reference}</b>
            <small className="muted">{t('partner.done.quote')}</small>
          </div>
          <p className="muted small">{t('partner.done.sms', { phone: done.phone })}</p>
          <h5>{t('partner.done.nextTitle')}</h5>
          <ol className="partner-next">
            <li>{t('partner.done.next1')}</li>
            <li>{t('partner.done.next2', { name: done.contact.name })}</li>
            <li>{t('partner.done.next3')}</li>
          </ol>
          <div className="btn-row">
            <Link className="btn btn-primary" href="/">{t('partner.done.home')}</Link>
            <button type="button" className="btn btn-ghost" onClick={reset}>{t('partner.done.another')}</button>
          </div>
        </div>
      ) : (
        <form className="partner-form" id="partner-form" onSubmit={onSubmit} noValidate aria-labelledby="apply-title">
          <ol className="stepper" aria-label={t('partner.form.progress')}>
            {FORM_STEPS.map((key, i) => {
              const n = (i + 1) as FormStep;
              const state = n === step ? 'current' : n < step ? 'done' : 'todo';
              return (
                <li key={key} className={`stepper-item is-${state}`}>
                  <button type="button" disabled={n > reached || n === step} onClick={() => goTo(n)} aria-current={n === step ? 'step' : undefined}>
                    <span className="stepper-dot">{n < step ? <Icon name="check" /> : n}</span>
                    <span className="stepper-label">{t(key)}</span>
                  </button>
                </li>
              );
            })}
          </ol>

          {step === 1 && (
            <fieldset data-step="1">
              <legend className="sr-only">{t('partner.form.section1')}</legend>
              <div className="partner-grid">
                {text('organizationName', 'partner.f.organizationName', { className: 'span-2', extra: { autoComplete: 'organization' } })}
                <Field name="type" label={t('partner.f.type')} error={error}>
                  {(aria) => (
                    <select className="input" value={type} onChange={(e) => setType(e.target.value as HospitalType | '')} {...aria}>
                      <option value="">{t('partner.f.chooseType')}</option>
                      {HOSPITAL_TYPES.map((x) => <option key={x} value={x}>{t(`hospitalType.${x}`)}</option>)}
                    </select>
                  )}
                </Field>
                {text('registrationNumber', 'partner.f.registrationNumber')}
                {text('website', 'partner.f.website', { type: 'url', extra: { autoComplete: 'url' } })}
              </div>
            </fieldset>
          )}

          {step === 2 && (
            <fieldset data-step="2">
              <legend className="sr-only">{t('partner.form.section2')}</legend>
              <div className="partner-address">
                <AddressFields field="address" value={address} onChange={setAddress} error={error} title={t('partner.f.address')} basic />
              </div>
            </fieldset>
          )}

          {step === 3 && (
            <fieldset data-step="3">
              <legend className="sr-only">{t('partner.form.section3')}</legend>
              <h4 className="partner-sub">{t('partner.f.primary')}</h4>
              <ContactFields field="primaryContact" value={primary} onChange={setPrimary} error={error} />
              {secondary ? (
                <>
                  <h4 className="partner-sub partner-sub-row">
                    {t('partner.f.secondary')}
                    <button type="button" className="btn btn-ghost btn-xs" id="remove-secondary" onClick={() => setSecondary(null)}>{t('partner.f.removeSecondary')}</button>
                  </h4>
                  <ContactFields field="secondaryContact" value={secondary} onChange={setSecondary} error={error} />
                </>
              ) : (
                <button type="button" className="btn btn-outline btn-sm partner-add" id="add-secondary" onClick={() => setSecondary(EMPTY_CONTACT)}>+ {t('partner.f.addSecondary')}</button>
              )}
              <div className="partner-consent-row">
                <label className="check partner-consent">
                  <input type="checkbox" name="consent" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-invalid={msgOf(error, 'consent') ? true : undefined} />
                  <span>{t('partner.f.consent')}</span>
                </label>
                {msgOf(error, 'consent') && <small className="field-error">{msgOf(error, 'consent')}</small>}
              </div>
            </fieldset>
          )}

          {save.error && !(save.error instanceof ApiError && save.error.code === 'VALIDATION') && <ErrorText error={save.error} />}
          {error instanceof ApiError && error.code === 'VALIDATION' && <p className="form-error" role="alert">{t('partner.f.fixErrors')}</p>}
          <div className="partner-step-actions">
            {step > 1 ? (
              <button type="button" className="btn btn-ghost" id="partner-back" onClick={() => goTo((step - 1) as FormStep)}>← {t('partner.form.back')}</button>
            ) : <span />}
            <small className="muted">{t('partner.form.stepOf', { n: step, total: LAST_STEP })}</small>
            {step < LAST_STEP ? (
              <button type="submit" className="btn btn-primary" id="partner-next">{t('partner.form.next')} →</button>
            ) : (
              <button type="submit" className="btn btn-primary" id="partner-submit" disabled={save.isPending}>
                {save.isPending ? t('partner.f.submitting') : t('partner.f.submit')}
              </button>
            )}
          </div>
          <p className="partner-form-foot muted small">{t('partner.aside.next')}</p>
        </form>
      )}
    </div>
  );
}

/* ---------------- FAQ ---------------- */
function Faq() {
  const items = [1, 2, 3, 4, 5, 6] as const;
  return (
    <section className="container section partner-faq" aria-labelledby="faq-title">
      <div className="section-title reveal">
        <span className="kicker">{t('partner.faq.kicker')}</span>
        <h2 id="faq-title">{t('partner.faq.title')}</h2>
      </div>
      <div className="faq-list">
        {items.map((n) => (
          <details key={n} className="faq-item">
            <summary>{t(`partner.faq.q${n}`)}<Icon name="arrow" /></summary>
            <p>{t(`partner.faq.a${n}`)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
