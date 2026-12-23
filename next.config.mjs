/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    // The console is a small client app; the API routes are the product surface.
    serverActions: { bodySizeLimit: '1mb' },
  },
  async rewrites() {
    return [
      { source: '/v1/rooms', destination: '/api/v1/rooms' },
      { source: '/v1/rooms/:path*', destination: '/api/v1/rooms/:path*' },
    ];
  },
};

export default nextConfig;
