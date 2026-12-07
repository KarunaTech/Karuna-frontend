/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Lets a second dev server (e.g. the smoke run) use its own build directory.
  async redirects() {
    return [{ source: '/my-appointments', destination: '/patient', permanent: true }];
  },
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
};

export default nextConfig;
