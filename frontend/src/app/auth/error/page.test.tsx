import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import AuthErrorPage from './page';

afterEach(cleanup);

async function renderPage(params: Record<string, string>) {
  render(await AuthErrorPage({ searchParams: Promise.resolve(params) }));
}

describe('AuthErrorPage', () => {
  it('explains access_denied and offers a cookie reset', async () => {
    await renderPage({
      code: 'access_denied',
      description: 'Only Google accounts from approved company domains are allowed.',
    });

    expect(screen.getByText("You don't have access to Testsaurus")).toBeDefined();
    expect(
      screen.getByText('Only Google accounts from approved company domains are allowed.'),
    ).toBeDefined();
    expect(screen.getByText('Clear cookies and sign in').getAttribute('href')).toBe('/auth/reset');
    expect(screen.getByText('Back to login').getAttribute('href')).toBe('/auth/login');
  });

  it('reads the raw Auth0 error params when redirected to directly', async () => {
    await renderPage({
      error: 'access_denied',
      error_description: 'Blocked by policy.',
    });

    expect(screen.getByText('Blocked by policy.')).toBeDefined();
    expect(screen.getByText('access_denied')).toBeDefined();
  });

  it('falls back to a generic message for unknown codes', async () => {
    await renderPage({ code: 'unknown_error' });

    expect(screen.getByText('Sign-in failed')).toBeDefined();
  });

  it('truncates an overlong description', async () => {
    await renderPage({ code: 'access_denied', description: 'x'.repeat(400) });

    expect(screen.getByText(`${'x'.repeat(300)}…`)).toBeDefined();
  });
});
