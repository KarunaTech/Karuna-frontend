/* Platform admin: replaces a hospital's subscription from its detail page: a paid subscription once the hospital
   decides after its free trial, a renewal, or another plan. A free trial is only for a hospital's first subscription. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '@/api';
import type { HospitalDto } from '@/dto';
import { t } from '@/i18n';
import { addDaysIso } from '@/lib/subscription';
import { formatDateBoth, nptToday } from '@/lib/time';
import ErrorText from '../ErrorText';
import { subscriptionLength } from './HospitalBits';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import { PLANS_KEY } from './PlanDialog';
import SubscriptionFields, { defaultMonths, usePlans, type SubscriptionChoice, emptySubscription, subscriptionRequest } from './SubscriptionFields';

export default function ChangeSubscriptionDialog({ hospital, onClose }: { hospital: HospitalDto; onClose: () => void }) {
  const current = hospital.subscription;
  const plans = usePlans();
  const queryClient = useQueryClient();
  const toast = useToast();
  // Same plan, paid; after a trial it starts the day after the trial ends (today once that has passed).
  const today = nptToday();
  const afterTrial = current?.trial ? addDaysIso(current.endsOn, 1) : undefined;
  const [choice, setChoice] = useState<SubscriptionChoice>(() => {
    const plan = plans?.find((p) => p.id === current?.planId);
    return {
      ...emptySubscription(),
      planId: current?.planId ?? '',
      months: current?.months ?? (plan ? defaultMonths(plan) : 12),
      billing: current?.billingFrequency ?? 'MONTHLY',
      startsOn: afterTrial && afterTrial > today ? afterTrial : today,
    };
  });
  const save = useMutation({
    mutationFn: () => api.hospital.changeSubscription({ hospitalId: hospital.id }, subscriptionRequest(choice)),
    onSuccess: (h) => {
      queryClient.invalidateQueries({ queryKey: ['platform', 'hospitals'] });
      queryClient.invalidateQueries({ queryKey: PLANS_KEY });
      toast(t('platform.sub.changed', { name: h.name }), 'success');
      onClose();
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <Modal title={t('platform.sub.changeTitle', { name: hospital.name })}>
      <form id="subscription-form" onSubmit={submit} noValidate style={{ display: 'grid', gap: 12 }}>
        {current && (
          <p className="muted small" style={{ margin: 0 }} data-sub-current>
            {current.trial
              ? t('platform.sub.changeTrialNote', { plan: current.planName, date: formatDateBoth(current.endsOn) })
              : t('platform.sub.changePaidNote', { plan: current.planName, length: subscriptionLength(current), date: formatDateBoth(current.endsOn) })}
          </p>
        )}
        <SubscriptionFields value={choice} onChange={setChoice} error={save.error} currentPlanId={current?.planId} trialAllowed={!current} />
        <ErrorText error={save.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="subscription-save" className="btn btn-primary" disabled={save.isPending}>{t('platform.sub.changeSave')}</button>
        </div>
      </form>
    </Modal>
  );
}
