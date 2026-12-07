import type { AppProps } from 'next/app';
import Head from 'next/head';
import { BRAND } from '@/lib/brand';
import Layout from '@/components/Layout';
import { ModalProvider } from '@/components/Modal';
import { ToastProvider } from '@/components/Toast';
import '@/styles/globals.css';

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{`${BRAND} — Hospital Appointment Booking`}</title>
      </Head>
      <ToastProvider>
        <ModalProvider>
          <Layout>
            <Component {...pageProps} />
          </Layout>
        </ModalProvider>
      </ToastProvider>
    </>
  );
}
