import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="flex flex-col justify-center items-center h-[calc(100vh-4rem)] text-center">
      <h1
        className="mb-4 font-normal"
        style={{
          fontSize: '36px',
          lineHeight: 1.2,
          letterSpacing: '-0.72px',
        }}
      >
        Testsaurus Documentation
      </h1>
      <p
        className="mb-8"
        style={{
          fontSize: '16px',
          lineHeight: 1.5,
          color: 'var(--color-fd-muted-foreground)',
        }}
      >
        Welcome to the Testsaurus docs. Get started below.
      </p>
      <Link
        href="/docs"
        className="inline-flex items-center justify-center transition-colors hover:opacity-90"
        style={{
          backgroundColor: 'var(--color-fd-primary)',
          color: 'var(--color-fd-primary-foreground)',
          fontSize: '14px',
          fontWeight: 500,
          lineHeight: 1.0,
          borderRadius: '8px',
          padding: '10px 18px',
          height: '40px',
        }}
      >
        Read the Docs
      </Link>
    </main>
  );
}
