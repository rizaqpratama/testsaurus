import ApiKeysSettingsForm from '@/components/settings/ApiKeysSettingsForm';

export default function ApiKeysPage() {
  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <ApiKeysSettingsForm />
      </section>
    </div>
  );
}
