import { Head, Html, Main, NextScript } from 'next/document';

const FAVICON =
  "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' rx='24' fill='%2300006e'/><path d='M40 20h20v20h20v20H60v20H40V60H20V40h20z' fill='%2300c3f0'/></svg>";

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <meta name="description" content="Book hospital appointments online or at the front desk across multiple hospitals." />
        <link rel="icon" href={FAVICON} />
        {/* Inter + DM Serif Display: free look-alikes for Suisse Intl + Domaine Display (used automatically if installed) */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&family=DM+Serif+Display:ital@0;1&display=swap"
        />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
