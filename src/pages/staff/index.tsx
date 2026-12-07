import { useRouter } from 'next/router';
import { useEffect } from 'react';
import StaffLogin from '@/components/staff/Login';
import { useStore } from '@/lib/hooks';
import { currentUser } from '@/lib/session';

/** /staff: the sign-in form, or straight into the portal when already signed in. */
export default function StaffIndex() {
  useStore();
  const router = useRouter();
  const signedIn = !!currentUser();
  useEffect(() => {
    if (signedIn) router.replace('/staff/appointments');
  }, [signedIn, router]);
  return signedIn ? null : <StaffLogin />;
}
