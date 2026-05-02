import DarkModeToggle from '@/components/ui/DarkModeToggle';

export default function AppearancePage() {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-[var(--foreground)] uppercase tracking-wider">Appearance</h2>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-[var(--foreground)]">Dark mode</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Switch between light and dark theme</p>
          </div>
          <DarkModeToggle />
        </div>
      </section>
    </div>
  );
}