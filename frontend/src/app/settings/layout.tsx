import SettingsSidebar from '@/components/settings/SettingsSidebar';

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl bg-[var(--canvas)] px-6 py-[var(--space-section)]">
      <div className="mb-8">
        <h1 className="font-display text-[var(--display-lg)] font-normal leading-[1.2] tracking-[-0.72px] text-[var(--ink)]">Settings</h1>
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Manage your account and preferences
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[260px_1fr]">
        <aside className="self-start rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4 lg:sticky lg:top-6">
          <SettingsSidebar />
        </aside>
        <main>{children}</main>
      </div>
    </div>
  );
}
