// @ts-check
// `@type` JSDoc annotations allow editor autocompletion and type checking
// (when used with `@ts-check`).
// See: https://docusaurus.io/docs/api/docusaurus-config

import { themes as prismThemes } from 'prism-react-renderer';

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: 'Testsaurus Docs',
  tagline: 'Modern test case management documentation',
  favicon: 'img/logo.png',

  // Set the production url of your site here
  url: 'http://testsaurus.qa.tech.nv',
  // Set the /<baseUrl>/ pathname under which your site is served
  // For GitHub pages deployment, it is often '/<projectName>/'
  baseUrl: '/docs/',

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'rizaqpratama', // Usually your GitHub org/user name.
  projectName: 'testsaurus', // Usually your repo name.

  onBrokenLinks: 'throw',
  markdown: {
    format: 'mdx',
    hooks: {
      onBrokenMarkdownLinks: 'warn',
    },
  },

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          sidebarPath: './sidebars.js',
          // Source docs from the root /docs folder
          path: '../docs',
          // Serve them under / (which will be /docs/ in the final URL)
          routeBasePath: '/',
          editUrl:
            'https://github.com/rizaqpratama/testsaurus/tree/master/',
        },
        blog: false, // Disable blog for now
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      // Replace with your project's social card
      image: 'img/docusaurus-social-card.jpg',
      navbar: {
        title: 'Testsaurus',
        logo: {
          alt: 'Testsaurus Logo',
          src: 'img/logo.png',
          href: '/',
          target: '_self',
        },
        items: [
          {
            to: '/intro',
            position: 'left',
            label: 'Documentation',
          },
          {
            href: '/',
            label: '← Back to App',
            position: 'right',
            target: '_self',
          },
          {
            href: 'https://github.com/rizaqpratama/testsaurus',
            label: 'GitHub',
            position: 'right',
          },
        ],
      },
      footer: {
        style: 'light',
        links: [
          {
            title: 'Docs',
            items: [
              {
                label: 'Introduction',
                to: '/',
              },
            ],
          },
          {
            title: 'Community',
            items: [
              {
                label: 'Stack Overflow',
                href: 'https://stackoverflow.com/questions/tagged/docusaurus',
              },
            ],
          },
        ],
        copyright: `Copyright © ${new Date().getFullYear()} Testsaurus, Inc. Built with Docusaurus.`,
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
      },
    }),
};

export default config;
