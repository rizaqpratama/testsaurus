'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/store';
import { adminLlmModelCardsApi } from '@/lib/api/llm-model-cards';
import type { LlmModelCardPublic, LlmProviderId } from '@/types';
import { LLM_PROVIDERS, LLM_PROVIDER_LABELS } from '@/types';
import { useProviderModels } from '@/components/settings/useProviderModels';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';

export default function AdminLlmModelsPage() {
  const router = useRouter();
  const { currentUser, userReady } = useAppStore();
  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;

  const [cards, setCards] = useState<LlmModelCardPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);

  const [form, setForm] = useState({
    displayName: '',
    provider: 'gemini' as LlmProviderId,
    model: '',
    supportsChatTools: true,
    enabled: true,
    apiKey: '',
  });

  // System cards may run on the server's env credentials, so the list can load
  // before any key is typed.
  const {
    models,
    loading: modelsLoading,
    error: modelsError,
    reload: reloadModels,
  } = useProviderModels({ provider: form.provider, apiKey: form.apiKey, allowEnvFallback: true });

  useEffect(() => {
    setForm((f) => (f.model && !models.some((m) => m.id === f.model) ? { ...f, model: '' } : f));
  }, [models]);

  const [editing, setEditing] = useState<LlmModelCardPublic | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    apiKey: '',
    clearCredentials: false,
  });

  const load = useCallback(async () => {
    try {
      const res = await adminLlmModelCardsApi.list();
      setCards(res.data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load model cards');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userReady) return;
    if (!isSuperAdmin) {
      router.replace('/');
      return;
    }
    void load();
  }, [isSuperAdmin, load, router, userReady]);

  function openEdit(card: LlmModelCardPublic) {
    setEditing(card);
    setEditForm({ apiKey: '', clearCredentials: false });
    setError(null);
  }

  function closeEdit() {
    setEditing(null);
    setEditForm({ apiKey: '', clearCredentials: false });
  }

  async function saveEdit() {
    if (!editing) return;
    setSavingId(editing.id);
    setError(null);
    try {
      const body: Parameters<typeof adminLlmModelCardsApi.update>[1] = {};
      if (editForm.clearCredentials) {
        body.clearCredentials = true;
      }
      if (editForm.apiKey.trim().length >= 8) {
        body.secret = {
          apiKey: editForm.apiKey.trim(),
        };
      }
      const res = await adminLlmModelCardsApi.update(editing.id, body);
      setCards((prev) => prev.map((c) => (c.id === editing.id ? res.data : c)));
      closeEdit();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setSavingId(null);
    }
  }

  async function toggleEnabled(card: LlmModelCardPublic) {
    setSavingId(card.id);
    setError(null);
    try {
      const res = await adminLlmModelCardsApi.update(card.id, { enabled: !card.enabled });
      setCards((prev) => prev.map((c) => (c.id === card.id ? res.data : c)));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setSavingId(null);
    }
  }

  async function setDefault(id: number) {
    setSavingId(id);
    setError(null);
    try {
      await adminLlmModelCardsApi.setPlatformDefault(id);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not set default');
    } finally {
      setSavingId(null);
    }
  }

  async function createCard() {
    if (!form.displayName.trim() || !form.model.trim()) {
      setError('Display name and model are required');
      return;
    }
    setSavingId(-1);
    setError(null);
    try {
      const res = await adminLlmModelCardsApi.create({
        displayName: form.displayName.trim(),
        provider: form.provider,
        model: form.model,
        supportsChatTools: form.supportsChatTools,
        enabled: form.enabled,
        ...(form.apiKey.trim().length >= 8
          ? {
              secret: {
                apiKey: form.apiKey.trim(),
              },
            }
          : {}),
      });
      setCards((prev) => [...prev, res.data]);
      setForm({
        displayName: '',
        provider: 'gemini',
        model: '',
        supportsChatTools: true,
        enabled: true,
        apiKey: '',
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Create failed');
    } finally {
      setSavingId(null);
    }
  }

  function requestRemoveCard(id: number) {
    setDeleteTargetId(id);
    setError(null);
  }

  async function confirmRemoveCard() {
    if (!deleteTargetId) return;
    setSavingId(deleteTargetId);
    setError(null);
    try {
      await adminLlmModelCardsApi.remove(deleteTargetId);
      setCards((prev) => prev.filter((c) => c.id !== deleteTargetId));
      setDeleteTargetId(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setSavingId(null);
    }
  }

  if (loading) {
    return <div className="p-8 text-[var(--muted-foreground)]">Loading…</div>;
  }

  const modelPlaceholder = modelsLoading
    ? 'Loading models…'
    : modelsError
      ? 'Could not load models'
      : 'Select a model';

  return (
    <div className="mx-auto max-w-6xl p-8">
      <h1 className="mb-2 text-xl font-semibold text-[var(--foreground)]">LLM model cards</h1>
      <p className="mb-6 text-sm text-[var(--muted-foreground)]">
        System models can use server environment credentials, or you can store an encrypted API key on the card. The
        model list is fetched live from the provider using whichever of those two credentials applies. Set the platform
        default so chat and generation resolve a card when users do not override the session model.
      </p>

      {error && (
        <div className="mb-4 rounded-md bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
          {error}
        </div>
      )}

      <section className="mb-10 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-4">
        <h2 className="mb-3 text-sm font-semibold text-[var(--ink)]">Add system card</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-[13px] text-[var(--body)]">
            Display name
            <input
              className="rounded-md border border-[var(--border)] bg-[var(--surface-card)] px-2 py-1.5 text-sm"
              value={form.displayName}
              onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-[var(--body)]">
            Provider
            <select
              className="rounded-md border border-[var(--border)] bg-[var(--surface-card)] px-2 py-1.5 text-sm"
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
          <label className="flex flex-col gap-1 text-[13px] text-[var(--body)] md:col-span-2">
            API key (optional — leave empty to use server env vars)
            <input
              type="password"
              autoComplete="off"
              className="rounded-md border border-[var(--border)] bg-[var(--surface-card)] px-2 py-1.5 text-sm"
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
                className="rounded-md border border-[var(--border)] bg-[var(--surface-card)] px-2 py-1.5 text-sm disabled:opacity-50"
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
          <div className="flex flex-col justify-end gap-2 md:col-span-2">
            <label className="flex items-center gap-2 text-[13px] text-[var(--body)]">
              <input
                type="checkbox"
                checked={form.supportsChatTools}
                onChange={(e) => setForm((f) => ({ ...f, supportsChatTools: e.target.checked }))}
              />
              Supports chat tools
            </label>
            <label className="flex items-center gap-2 text-[13px] text-[var(--body)]">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
              />
              Enabled
            </label>
            <Button
              type="button"
              disabled={savingId === -1 || models.length === 0}
              onClick={() => void createCard()}
            >
              Create
            </Button>
          </div>
        </div>
      </section>

      <div className="overflow-hidden rounded-lg border border-[var(--border)]">
        <table className="w-full text-sm">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-100)]">
            <tr>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Name</th>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Provider</th>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Model</th>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Auth</th>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Tools</th>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Enabled</th>
              <th className="px-4 py-2 text-left text-[13px] font-semibold text-[var(--ink)]">Default</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {cards.map((c) => (
              <tr key={c.id} className="bg-[var(--surface-card)]">
                <td className="px-4 py-3 font-medium text-[var(--foreground)]">{c.displayName}</td>
                <td className="px-4 py-3 text-[var(--muted-foreground)]">{c.provider}</td>
                <td className="px-4 py-3 text-[var(--muted-foreground)]">{c.model}</td>
                <td className="px-4 py-3 text-[var(--muted-foreground)]">
                  {c.hasSecret ? 'Stored key' : 'Environment'}
                </td>
                <td className="px-4 py-3 text-[var(--muted-foreground)]">{c.supportsChatTools ? 'yes' : 'no'}</td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    disabled={savingId === c.id}
                    onClick={() => void toggleEnabled(c)}
                    className="rounded-md border border-[var(--border)] px-2 py-1 text-[12px] text-[var(--foreground)] hover:bg-[var(--surface-200)]"
                  >
                    {c.enabled ? 'Disable' : 'Enable'}
                  </button>
                </td>
                <td className="px-4 py-3">
                  {c.isDefault ? (
                    <span className="text-[12px] text-[var(--accent)]">Default</span>
                  ) : (
                    <button
                      type="button"
                      disabled={savingId === c.id || !c.enabled}
                      onClick={() => void setDefault(c.id)}
                      className="rounded-md border border-[var(--border)] px-2 py-1 text-[12px] text-[var(--foreground)] hover:bg-[var(--surface-200)] disabled:opacity-50"
                    >
                      Set default
                    </button>
                  )}
                </td>
                <td className="space-x-2 px-4 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    disabled={savingId === c.id}
                    onClick={() => openEdit(c)}
                    className="text-[12px] text-[var(--accent)] hover:underline disabled:opacity-40"
                  >
                    Credentials
                  </button>
                  <button
                    type="button"
                    disabled={c.isDefault || savingId === c.id}
                    onClick={() => requestRemoveCard(c.id)}
                    className="text-[12px] text-[var(--destructive)] hover:underline disabled:opacity-40"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {cards.length === 0 && (
          <p className="px-4 py-6 text-center text-[13px] text-[var(--muted-foreground)]">No system cards yet.</p>
        )}
      </div>

      <Dialog open={!!editing} onOpenChange={(open) => !open && closeEdit()}>
        <DialogContent className="sm:max-w-md" showCloseButton>
          <DialogHeader>
            <DialogTitle>Credentials</DialogTitle>
            <DialogDescription>
              {editing ? `${editing.displayName} · ${editing.provider}` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            <label className="flex flex-col gap-1 text-[13px] text-[var(--body)]">
              New API key (min 8 chars; leave blank to keep current)
              <input
                type="password"
                autoComplete="off"
                className="rounded-md border border-[var(--border)] bg-[var(--surface-card)] px-2 py-1.5 text-sm"
                value={editForm.apiKey}
                onChange={(e) => setEditForm((f) => ({ ...f, apiKey: e.target.value, clearCredentials: false }))}
              />
            </label>
            {editing?.hasSecret && (
              <label className="flex items-center gap-2 text-[13px] text-[var(--body)]">
                <input
                  type="checkbox"
                  checked={editForm.clearCredentials}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, clearCredentials: e.target.checked, apiKey: e.target.checked ? '' : f.apiKey }))
                  }
                />
                Remove stored key and use environment variables
              </label>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeEdit}>
              Cancel
            </Button>
            <Button type="button" disabled={savingId === editing?.id} onClick={() => void saveEdit()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTargetId !== null}
        title="Delete system model card"
        description="Delete this system model card? This cannot be undone."
        confirmLabel="Delete"
        confirmVariant="destructive"
        loading={savingId === deleteTargetId}
        onConfirm={() => void confirmRemoveCard()}
        onCancel={() => setDeleteTargetId(null)}
      />
    </div>
  );
}
