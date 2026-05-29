import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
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
