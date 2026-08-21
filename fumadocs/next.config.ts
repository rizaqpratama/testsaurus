import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  // Issue #98: the docs site is served under the same host via the frontend's
  // /docs rewrite, so it has to keep its sources off the wire too.
  productionBrowserSourceMaps: false,
  async redirects() {
    return [
      {
        source: '/intro.md',
        destination: '/docs/intro',
        permanent: false,
      },
      {
        source: '/docs/intro.md',
        destination: '/docs/intro',
        permanent: false,
      },
    ];
  },
};

export default withMDX(config);
