import type { NextConfig } from 'next';
import { securityHeaders } from './src/lib/security-headers';

const DOCS_URL = process.env.DOCS_URL ?? 'http://localhost:3006';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  // Issue #92: applied to every response rather than per-page, so the proxied
  // /docs routes are covered too.
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders(),
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/docs',
        destination: `${DOCS_URL}/docs`,
      },
      {
        source: '/docs/:path*',
        destination: `${DOCS_URL}/docs/:path*`,
      },
    ];
  },
};

export default nextConfig;
