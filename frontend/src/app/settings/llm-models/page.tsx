'use client';

import { useCallback, useEffect, useState } from 'react';
import { llmModelCardsApi } from '@/lib/api/llm-model-cards';
import type { LlmModelCardPublic, LlmProviderId } from '@/types';
import { LLM_PROVIDERS, LLM_PROVIDER_LABELS } from '@/types';
import { useProviderModels } from '@/components/settings/useProviderModels';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';

export default function SettingsLlmModelsPage() {
  const [cards, setCards] = useState<LlmModelCardPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [form, setForm] = useState({
    displayName: '',
    provider: 'openai' as LlmProviderId,
    model: '',
    apiKey: '',
  });

  // Personal cards are BYOK, so the list is always fetched with the user's own key.
  const {
    models,
    loading: modelsLoading,
    error: modelsError,
    awaitingKey,
    reload: reloadModels,
  } = useProviderModels({ provider: form.provider, apiKey: form.apiKey });

  // Drop a selection that the newly-loaded list no longer offers (provider or key changed).
  useEffect(() => {
    setForm((f) => (f.model && !models.some((m) => m.id === f.model) ? { ...f, model: '' } : f));
  }, [models]);

  const load = useCallback(async () => {
    try {
      const res = await llmModelCardsApi.listMyCards();
      setCards(res.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load your model cards');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate() {
    if (!form.displayName.trim() || !form.model.trim() || !form.apiKey.trim()) {
      setError('Display name, model, and API key are required');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await llmModelCardsApi.createMyCard({
        displayName: form.displayName.trim(),
        provider: form.provider,
        model: form.model,
        supportsChatTools: true,
        secret: {
          apiKey: form.apiKey.trim(),
        },
      });
      setCards((prev) => [res.data, ...prev]);
      setForm({ displayName: '', provider: 'openai', model: '', apiKey: '' });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Create failed');
    } finally {
      setBusy(false);
    }
  }

  function requestDelete(id: number) {
    setDeleteTargetId(id);
    setError(null);
  }

  async function confirmDelete() {
    if (!deleteTargetId) return;
    setBusy(true);
    setError(null);
    try {
      await llmModelCardsApi.deleteMyCard(deleteTargetId);
      setCards((prev) => prev.filter((c) => c.id !== deleteTargetId));
      setDeleteTargetId(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="text-[var(--muted-foreground)]">Loading…</p>;
  }

  const modelPlaceholder = awaitingKey
    ? 'Enter an API key to load models'
    : modelsLoading
      ? 'Loading models…'
      : modelsError
        ? 'Could not load models'
        : 'Select a model';

  return (
    <div>
      <h2 className="font-display text-[var(--display-sm)] font-normal text-[var(--ink)]">My LLM models</h2>
      <p className="mt-2 max-w-2xl text-[var(--body-md)] text-[var(--body)]">
        Bring your own API keys for chat and generation. Keys are encrypted on the server and only ever sent to the
        provider they belong to. You still need a super-admin to configure system defaults unless only the Gemini env
        fallback is used.
      </p>

      {error && (
        <div className="mt-4 rounded-md bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
          {error}
        </div>
      )}

      <section className="mt-8 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
        <h3 className="text-sm font-semibold text-[var(--ink)]">Add personal card</h3>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-[13px] text-[var(--body)]">
            Display name
            <input
              className="rounded-md border border-[var(--border)] bg-[var(--canvas)] px-2 py-1.5 text-sm"
              value={form.displayName}
              onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-[var(--body)]">
            Provider
            <select
              className="rounded-md border border-[var(--border)] bg-[var(--canvas)] px-2 py-1.5 text-sm"
              value={form.provider}
              onChange={(e) =>
                setForm((f) => ({ ...f, provider: e.target.value as LlmProviderId, model: '' }))
              }
            >
              {LLM_PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {LLM_PROVIDER_LABELS[p]}
                </option>
              ))}
            </select>
          </label>
          {/* API key comes before the model picker: it is what unlocks the model list. */}
          <label className="flex flex-col gap-1 text-[13px] text-[var(--body)] md:col-span-2">
            API key
            <input
              type="password"
              autoComplete="off"
              className="rounded-md border border-[var(--border)] bg-[var(--canvas)] px-2 py-1.5 text-sm"
              value={form.apiKey}
              onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))}
            />
          </label>
          {/* The retry control sits outside the label: a button nested in a label
              inherits the label's text as its accessible name and re-targets clicks
              at the select. */}
          <div className="flex flex-col gap-1 md:col-span-2">
            <label className="flex flex-col gap-1 text-[13px] text-[var(--body)]">
              Model
              <select
                className="rounded-md border border-[var(--border)] bg-[var(--canvas)] px-2 py-1.5 text-sm disabled:opacity-50"
                value={form.model}
                disabled={models.length === 0}
                onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
              >
                <option value="">{modelPlaceholder}</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            {modelsError && (
              <span className="flex items-center gap-2 text-[12px] text-[var(--destructive)]">
                {modelsError}
                <button type="button" className="underline" onClick={reloadModels}>
                  Retry
                </button>
              </span>
            )}
          </div>
        </div>
        <div className="mt-3">
          <Button type="button" disabled={busy || models.length === 0} onClick={() => void handleCreate()}>
            Save card
          </Button>
        </div>
      </section>

      <section className="mt-8">
        <h3 className="text-sm font-semibold text-[var(--ink)]">Your cards</h3>
        {cards.length === 0 ? (
          <p className="mt-2 text-[13px] text-[var(--muted-foreground)]">No personal cards yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {cards.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between rounded-md border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-sm"
              >
                <div>
                  <div className="font-medium text-[var(--foreground)]">{c.displayName}</div>
                  <div className="text-[12px] text-[var(--muted-foreground)]">
                    {c.provider} · {c.model}
                    {c.hasSecret ? ' · credentials on file' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  className="text-[12px] text-[var(--destructive)] hover:underline disabled:opacity-40"
                  onClick={() => requestDelete(c.id)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={deleteTargetId !== null}
        title="Remove personal model card"
        description="Remove this personal model card? This cannot be undone."
        confirmLabel="Remove"
        confirmVariant="destructive"
        loading={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTargetId(null)}
      />
    </div>
  );
}
