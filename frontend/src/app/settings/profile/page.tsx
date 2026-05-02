import { auth0 } from '@/lib/auth0';

export default async function ProfilePage() {
  const session = await auth0.getSession();
  const user = session?.user;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-[var(--foreground)] uppercase tracking-wider">Profile</h2>
        {user ? (
          <div className="flex items-center gap-4">
            {user.picture && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.picture} alt={user.name ?? ''} className="w-14 h-14 rounded-full" />
            )}
            <div>
              <p className="font-medium text-[var(--foreground)]">{user.name}</p>
              <p className="text-sm text-[var(--muted-foreground)]">{user.email}</p>
              {user.email_verified && (
                <span className="inline-flex items-center gap-1 text-xs text-[var(--success)] mt-1">
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                  Email verified
                </span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-[var(--muted-foreground)]">Not logged in</p>
        )}
      </section>
    </div>
  );
}