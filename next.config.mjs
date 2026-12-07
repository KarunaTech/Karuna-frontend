/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Lets a second dev server (e.g. the smoke run) use its own build directory.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
};

export default nextConfig;
