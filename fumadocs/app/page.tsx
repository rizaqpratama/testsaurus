import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="flex flex-col justify-center items-center h-[calc(100vh-4rem)] text-center">
      <h1 className="text-4xl font-bold mb-4">Testsaurus Documentation</h1>
      <p className="text-lg text-fd-muted-foreground mb-8">
        Welcome to the Testsaurus docs. Get started below.
      </p>
      <Link
        href="/docs"
        className="px-6 py-3 rounded-lg bg-fd-primary text-fd-primary-foreground font-medium hover:bg-fd-primary/90 transition-colors"
      >
        Read the Docs
      </Link>
    </main>
  );
}
