/* One mutation of the visit workspace: toasts on success and refreshes the visit and the doctor's day. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../Toast';

/** `success` returns the (already translated) toast text. */
export function useVisitAction<V, R>(
  hospitalId: string,
  mutationFn: (v: V) => Promise<R>,
  success: (r: R, v: V) => string,
  after?: (r: R, v: V) => void,
) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn,
    onSuccess: (r, v) => {
      toast(success(r, v), 'success');
      after?.(r, v);
    },
    // A failure can still have changed things (close worked, call next did not), so refresh either way.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      queryClient.invalidateQueries({ queryKey: ['doctor-day'] });
    },
  });
}
