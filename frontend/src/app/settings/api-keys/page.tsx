import ApiKeysSettingsForm from '@/components/settings/ApiKeysSettingsForm';

export default function ApiKeysPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 flex flex-col gap-4">
        <ApiKeysSettingsForm />
      </section>
    </div>
  );
}