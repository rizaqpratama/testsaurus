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
    <header className={styles.heroBanner}>
      <div className="container">
        <Heading as="h1" className={styles.heroTitle}>
          {siteConfig.title}
        </Heading>
        <p className={styles.heroSubtitle}>{siteConfig.tagline}</p>
        <div className={styles.buttons}>
          <Link
            className={styles.ctaPrimary}
            to="/intro">
            Get Started
          </Link>
          <Link
            className={styles.ctaSecondary}
            to="/intro">
            Browse Guides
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
      description="Documentation for the Testsaurus workspace">
      <HomepageHeader />
      <main>
        <section className={styles.featuresSection}>
          <div className="container">
            <div className="row">
              <div className="col col--4 margin-bottom--lg">
                <div className={styles.featureCard}>
                  <h3>Comprehensive Documentation</h3>
                  <p>Everything you need to know about setting up and using Testsaurus.</p>
                </div>
              </div>
              <div className="col col--4 margin-bottom--lg">
                <div className={styles.featureCard}>
                  <h3>AI-Powered Features</h3>
                  <p>Learn how Gemini-backed generation, product knowledge retrieval, and AI chat work today.</p>
                </div>
              </div>
              <div className="col col--4 margin-bottom--lg">
                <div className={styles.featureCard}>
                  <h3>Developer Guides</h3>
                  <p>Contribution guidelines, infrastructure setup, and API references.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className={styles.ctaBand}>
          <div className="container">
            <h2>Ready to streamline your QA workflow?</h2>
            <Link className={styles.ctaPrimary} to="/intro">
              Read the Docs
            </Link>
          </div>
        </section>
      </main>
    </Layout>
  );
}
