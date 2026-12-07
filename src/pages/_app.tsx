import { QueryClientProvider } from '@tanstack/react-query';
import type { AppProps } from 'next/app';
import Head from 'next/head';
import { useState } from 'react';
import { t } from '@/i18n';
import { BRAND } from '@/lib/brand';
import { createQueryClient } from '@/lib/query';
import { SessionProvider } from '@/lib/session';
import Layout from '@/components/Layout';
import { ModalProvider } from '@/components/Modal';
import { ToastProvider } from '@/components/Toast';
import '@/styles/globals.css';

export default function App({ Component, pageProps }: AppProps) {
  const [queryClient] = useState(createQueryClient);
  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{`${BRAND} — ${t('app.tagline')}`}</title>
      </Head>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <ToastProvider>
            <ModalProvider>
              <Layout>
                <Component {...pageProps} />
              </Layout>
            </ModalProvider>
          </ToastProvider>
        </SessionProvider>
      </QueryClientProvider>
    </>
  );
}
