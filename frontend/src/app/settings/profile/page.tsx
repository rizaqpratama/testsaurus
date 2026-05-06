import { auth0 } from '@/lib/auth0';

export default async function ProfilePage() {
  const session = await auth0.getSession();
  const user = session?.user;

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">Profile</h2>
        {user ? (
          <div className="flex items-center gap-4">
            {user.picture && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.picture} alt={user.name ?? ''} className="w-14 h-14 rounded-full" />
            )}
            <div>
              <p className="text-[var(--title-md)] font-semibold text-[var(--ink)]">{user.name}</p>
              <p className="text-[var(--body-sm)] text-[var(--muted)]">{user.email}</p>
              {user.email_verified && (
                <span className="mt-1 inline-flex items-center gap-1 text-[var(--caption)] text-[var(--semantic-success)]">
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                  Email verified
                </span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-[var(--body-sm)] text-[var(--muted)]">Not logged in</p>
        )}
      </section>
    </div>
  );
}
