import JiraSettingsForm from '@/components/settings/JiraSettingsForm';
import ConfluenceSettingsForm from '@/components/settings/ConfluenceSettingsForm';
import CucumberSettingsForm from '@/components/settings/CucumberSettingsForm';

export default function IntegrationsPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 flex flex-col gap-4">
        <JiraSettingsForm />
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 flex flex-col gap-4">
        <ConfluenceSettingsForm />
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 flex flex-col gap-4">
        <CucumberSettingsForm />
      </section>
    </div>
  );
}