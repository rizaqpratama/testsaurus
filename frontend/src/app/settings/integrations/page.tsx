import JiraSettingsForm from '@/components/settings/JiraSettingsForm';
import BambooSettingsForm from '@/components/settings/BambooSettingsForm';
import ConfluenceSettingsForm from '@/components/settings/ConfluenceSettingsForm';
import CucumberSettingsForm from '@/components/settings/CucumberSettingsForm';
import GithubSettingsForm from '@/components/settings/GithubSettingsForm';

export default function IntegrationsPage() {
  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <GithubSettingsForm />
      </section>

      <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <JiraSettingsForm />
      </section>

      <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <BambooSettingsForm />
      </section>

      <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <ConfluenceSettingsForm />
      </section>

      <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <CucumberSettingsForm />
      </section>
    </div>
  );
}
