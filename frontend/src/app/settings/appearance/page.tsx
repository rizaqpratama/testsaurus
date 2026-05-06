import DarkModeToggle from '@/components/ui/DarkModeToggle';

export default function AppearancePage() {
  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">Appearance</h2>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Dark mode</p>
            <p className="mt-0.5 text-[var(--caption)] text-[var(--muted)]">Switch between light and dark theme</p>
          </div>
          <DarkModeToggle />
        </div>
      </section>
    </div>
  );
}
