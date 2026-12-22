/** @type {import('next').NextConfig} */

// GitHub Pages build (set by .github/workflows/pages.yml): the app is exported as static files served from
// https://<owner>.github.io/<repo>/. The app runs fully in the browser (mock backend), so no server is needed.
const pages = process.env.GITHUB_PAGES === 'true';
const repo = process.env.PAGES_BASE_PATH ?? '/Karuna-frontend';

const nextConfig = {
  reactStrictMode: true,
  // Lets a second dev server (e.g. the smoke run) use its own build directory.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  ...(pages
    ? {
      output: 'export',
      basePath: repo,
      // /login -> /login/index.html, which GitHub Pages serves directly.
      trailingSlash: true,
      images: { unoptimized: true },
    }
    : {
      // Static export has no server redirects; src/pages/my-appointments.tsx covers this one there.
      async redirects() {
        return [{ source: '/my-appointments', destination: '/patient', permanent: true }];
      },
    }),
};

export default nextConfig;
