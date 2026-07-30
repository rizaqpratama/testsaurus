import { Button } from '@/components/ui/Button';

export const metadata = {
  title: 'Sign-in failed · Testsaurus',
};

const KNOWN_ERRORS: Record<string, { title: string; hint: string }> = {
  access_denied: {
    title: "You don't have access to Testsaurus",
    hint: 'Sign in with your company Google account. If you used a personal account, clear your session and try again.',
  },
  invalid_state: {
    title: 'Your sign-in session expired',
    hint: 'The login attempt took too long or was started in another tab. Clearing cookies and signing in again fixes this.',
  },
  missing_state: {
    title: 'Your sign-in session expired',
    hint: 'The login attempt took too long or was started in another tab. Clearing cookies and signing in again fixes this.',
  },
};

/**
 * `error_description` is reflected user input from the authorization server, so
 * only render plain, length-capped text (React escapes it; this drops control
 * characters and anything long enough to be an injection attempt).
 */
function sanitizeDescription(value: string | undefined): string | null {
  if (!value) return null;
  const cleaned = value.replace(/[^\p{L}\p{N}\p{P}\p{Zs}]/gu, ' ').trim();
  if (!cleaned) return null;
  return cleaned.length > 300 ? `${cleaned.slice(0, 300)}…` : cleaned;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const code = firstParam(params.code) ?? firstParam(params.error);
  const description = sanitizeDescription(
    firstParam(params.description) ?? firstParam(params.error_description),
  );
  const known = code ? KNOWN_ERRORS[code] : undefined;

  return (
    <div className="flex min-h-full items-center justify-center p-8">
      <div className="w-full max-w-md rounded-lg border border-[var(--border-primary)] bg-[var(--surface-200)] p-6">
        <h1 className="text-lg font-semibold text-[var(--primary)] dark:text-[var(--primary-foreground)]">
          {known?.title ?? 'Sign-in failed'}
        </h1>

        {description && (
          <p className="mt-3 text-sm text-[rgba(38,37,30,0.75)] dark:text-[rgba(242,241,237,0.75)]">
            {description}
          </p>
        )}

        <p className="mt-3 text-sm text-[rgba(38,37,30,0.55)] dark:text-[rgba(242,241,237,0.55)]">
          {known?.hint ?? 'Clearing your session cookies and signing in again usually resolves this.'}
        </p>

        {code && (
          <p className="mt-4 font-mono text-xs text-[rgba(38,37,30,0.45)] dark:text-[rgba(242,241,237,0.45)]">
            {code}
          </p>
        )}

        <div className="mt-6 flex items-center gap-2">
          <Button asChild variant="cta">
            <a href="/auth/reset">Clear cookies and sign in</a>
          </Button>
          <Button asChild variant="outline">
            <a href="/auth/login">Back to login</a>
          </Button>
        </div>
      </div>
    </div>
  );
}
