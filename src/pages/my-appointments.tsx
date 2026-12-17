import { useRouter } from 'next/router';
import { useEffect } from 'react';

/** Old address of the patient's appointments (the server redirects it too, outside the static GitHub Pages build). */
export default function MyAppointments() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/patient');
  }, [router]);
  return null;
}
