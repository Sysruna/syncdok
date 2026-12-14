/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    // The console is a small client app; the API routes are the product surface.
    serverActions: { bodySizeLimit: '1mb' },
  },
};

export default nextConfig;
