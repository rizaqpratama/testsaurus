import type { NextConfig } from 'next';

const DOCS_URL = process.env.DOCS_URL ?? 'http://localhost:3006';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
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
