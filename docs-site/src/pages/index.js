import React from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';

import Heading from '@theme/Heading';
import styles from './index.module.css';

function HomepageHeader() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <header className={clsx('hero hero--primary', styles.heroBanner)}>
      <div className="container">
        <Heading as="h1" className="hero__title">
          {siteConfig.title}
        </Heading>
        <p className="hero__subtitle">{siteConfig.tagline}</p>
        <div className={styles.buttons}>
          <Link
            className="button button--secondary button--lg"
            to="/intro">
            Getting Started - 5min ⏱️
          </Link>
        </div>
      </div>
    </header>
  );
}

export default function Home() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <Layout
      title={siteConfig.title}
      description="Current documentation for the Testsaurus workspace">
      <HomepageHeader />
      <main>
        <section className="container padding-vert--xl">
          <div className="row">
            <div className="col col--4">
              <h3>Comprehensive Documentation</h3>
              <p>Everything you need to know about setting up and using Testsaurus.</p>
            </div>
            <div className="col col--4">
              <h3>AI-Powered Features</h3>
              <p>Learn how Gemini-backed generation, product knowledge retrieval, and AI chat work today.</p>
            </div>
            <div className="col col--4">
              <h3>Developer Guides</h3>
              <p>Contribution guidelines, infrastructure setup, and API references.</p>
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
