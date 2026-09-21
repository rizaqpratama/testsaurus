'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ProjectGoogleChatNotificationConfig, ProjectGoogleChatNotificationTestRun } from '@testsaurus/shared';
import { validateGoogleChatWebhookUrl } from '@testsaurus/shared';
import type { TestRun } from '@/types';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Input from '@/components/ui/Input';
import Spinner from '@/components/ui/Spinner';
import { projectsApi } from '@/lib/api/projects';
import { testRunsApi } from '@/lib/api/test-runs';
import { Scope } from '@/lib/scopes';
import { useHasScope } from '@/lib/useProjectScope';

const INPUT_CLASS =
  'h-[44px] border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] focus-visible:border-[var(--hairline-strong)] focus-visible:ring-0';

export default function ProjectGoogleChatNotificationSettings({ projectId }: { projectId: number }) {
  const canEdit = useHasScope(Scope.WRITE_TEST_RUNS);
  const [config, setConfig] = useState<ProjectGoogleChatNotificationConfig | null>(null);
  const [selected, setSelected] = useState<ProjectGoogleChatNotificationTestRun[]>([]);
  const [candidates, setCandidates] = useState<TestRun[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [savingRuns, setSavingRuns] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [replaceWebhook, setReplaceWebhook] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selectedIds = useMemo(() => new Set(selected.map((run) => run.id)), [selected]);
  const savedRunIds = useMemo(
    () => new Set(config?.enabledTestRunIds ?? []),
    [config?.enabledTestRunIds],
  );
  const hasUnsavedRunChanges = useMemo(() => {
    if (selected.length !== savedRunIds.size) {
      return true;
    }
    return selected.some((run) => !savedRunIds.has(run.id));
  }, [selected, savedRunIds]);
  const needsWebhookInput = !config?.webhookConfigured || replaceWebhook;
  const webhookConfigured = config?.webhookConfigured ?? false;
  const hasSavedRuns = (config?.enabledTestRunIds.length ?? 0) > 0;
  const canSaveRunSelection = webhookConfigured || selected.length === 0;
  const showWebhookRequiredNotice = !webhookConfigured && (hasSavedRuns || (selected.length > 0 && hasUnsavedRunChanges));
  const isReady = webhookConfigured && hasSavedRuns && !hasUnsavedRunChanges;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [configResponse, runResponse] = await Promise.all([
        projectsApi.getGoogleChatNotifications(projectId),
        testRunsApi.list(projectId, { executionMode: 'automated', limit: 50, q: query || undefined }),
      ]);
      setConfig(configResponse.data);
      setCandidates(runResponse.data);
      setSelected(configResponse.data.enabledTestRuns);
      setWebhookUrl('');
      setReplaceWebhook(false);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to load notification settings');
    } finally {
      setLoading(false);
    }
  }, [projectId, query]);

  useEffect(() => {
    void load();
  }, [load]);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    await load();
  }

  function validateWebhookInput(): string | null {
    const trimmed = webhookUrl.trim();
    if (!needsWebhookInput || !trimmed) {
      return null;
    }
    try {
      validateGoogleChatWebhookUrl(trimmed);
      return null;
    } catch (caught: unknown) {
      return caught instanceof Error ? caught.message : 'Invalid Google Chat webhook URL';
    }
  }

  async function handleSaveWebhook() {
    if (!canEdit) return;
    setSavingWebhook(true);
    setError(null);
    setSuccess(null);
    const validationError = validateWebhookInput();
    if (validationError) {
      setError(validationError);
      setSavingWebhook(false);
      return;
    }
    try {
      const response = await projectsApi.saveGoogleChatWebhook(projectId, {
        webhookUrl: webhookUrl.trim() || undefined,
      });
      setConfig(response.data);
      setWebhookUrl('');
      setReplaceWebhook(false);
      setSuccess(
        (response.data.enabledTestRunIds.length ?? 0) > 0
          ? 'Webhook saved. Notifications are ready for the selected test runs.'
          : 'Webhook saved. Choose test runs in Step 2.',
      );
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to save webhook');
    } finally {
      setSavingWebhook(false);
    }
  }

  async function handleSendTest() {
    if (!canEdit || !config?.webhookConfigured) return;
    setTesting(true);
    setError(null);
    setSuccess(null);
    try {
      await projectsApi.testGoogleChatNotifications(projectId);
      setSuccess('Test message sent to Google Chat.');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to send test message');
    } finally {
      setTesting(false);
    }
  }

  async function handleDeleteWebhook() {
    if (!canEdit) return;
    setSavingWebhook(true);
    setError(null);
    setSuccess(null);
    try {
      await projectsApi.clearGoogleChatWebhook(projectId);
      setConfirmDelete(false);
      await load();
      setSuccess('Webhook removed.');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to remove webhook');
    } finally {
      setSavingWebhook(false);
    }
  }

  function add(run: TestRun) {
    if (selectedIds.has(run.id)) return;
    setSelected((current) => [...current, {
      id: run.id,
      name: run.name,
      branch: run.branch ?? null,
      status: run.status,
    }]);
    setSuccess(null);
  }

  function remove(id: number) {
    setSelected((current) => current.filter((run) => run.id !== id));
    setSuccess(null);
  }

  async function saveSelectedRuns() {
    if (!canEdit) return;
    setSavingRuns(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await projectsApi.saveGoogleChatNotificationRuns(projectId, {
        testRunIds: selected.map((run) => run.id),
      });
      setConfig(response.data);
      if (selected.length === 0) {
        setSuccess('Notification test runs cleared.');
      } else if (response.data.webhookConfigured) {
        setSuccess('Notification test runs saved.');
      } else {
        setSuccess('Test runs saved. Add a webhook in Step 1 to start sending Google Chat cards.');
      }
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to save notification test runs');
    } finally {
      setSavingRuns(false);
    }
  }

  if (loading) {
    return <div className="flex justify-center py-10"><Spinner /></div>;
  }

  return (
    <div className="space-y-8" data-testid="project-google-chat-notification-settings">
      {error && (
        <p className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">
          {error}
        </p>
      )}
      {success && (
        <p className="rounded-[var(--rounded-md)] bg-[var(--semantic-success)]/10 px-3 py-2 text-sm text-[var(--semantic-success)]">
          {success}
        </p>
      )}

      {isReady && (
        <p
          className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-sm text-[var(--body)]"
          data-testid="notifications-ready-banner"
        >
          Ready — {config?.enabledTestRunIds.length} test run{config?.enabledTestRunIds.length === 1 ? '' : 's'} will notify{' '}
          {config?.webhookSpaceHint ?? 'this Chat space'} after CI ingest completes.
        </p>
      )}

      {showWebhookRequiredNotice && (
        <p
          className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]"
          data-testid="notifications-webhook-required-banner"
        >
          {hasSavedRuns
            ? 'Test runs are enabled, but no webhook is configured. Notifications will not be sent until you add one in Step 1.'
            : 'Add a webhook in Step 1 before saving your test run selection.'}
        </p>
      )}

      <section className="space-y-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
        <div>
          <h3 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Step 1 — Incoming webhook</h3>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            One Google Chat Incoming Webhook for this project. The URL is encrypted and never shown again after saving.
          </p>
        </div>

        {config?.webhookConfigured && !replaceWebhook ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--muted-foreground)]">
            <span>Configured for {config.webhookSpaceHint ?? 'this Chat space'}.</span>
            {canEdit && (
              <>
                <Button type="button" size="xs" variant="outline" onClick={() => setReplaceWebhook(true)}>
                  Replace webhook
                </Button>
                <Button type="button" size="xs" variant="outline" onClick={() => void handleSendTest()} disabled={testing}>
                  {testing ? 'Sending…' : 'Send test message'}
                </Button>
                <Button type="button" size="xs" variant="outline" onClick={() => setConfirmDelete(true)}>
                  Remove webhook
                </Button>
              </>
            )}
          </div>
        ) : canEdit ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <label
                htmlFor="project-notification-webhook"
                className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
              >
                Incoming webhook URL
              </label>
              <Input
                id="project-notification-webhook"
                className={INPUT_CLASS}
                type="text"
                value={webhookUrl}
                onChange={(event) => setWebhookUrl(event.target.value)}
                placeholder="https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=..."
                autoComplete="off"
                spellCheck={false}
              />
              <p className="text-[var(--caption)] text-[var(--muted)]">
                In Google Chat, open the target space, add an Incoming Webhook app, then paste the full URL here.
                PR notifications should stay in the GitHub workflow.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleSaveWebhook()}
              disabled={savingWebhook || (needsWebhookInput && !webhookUrl.trim())}
            >
              {config?.webhookConfigured ? 'Save webhook' : 'Add webhook'}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-[var(--muted)]">No webhook configured.</p>
        )}
      </section>

      <section className={`space-y-4 ${!webhookConfigured ? 'opacity-80' : ''}`}>
        <div className="rounded-[var(--rounded-md)] border border-[var(--hairline-soft)] bg-[var(--canvas-soft)] p-4 text-sm text-[var(--body)]">
          <p className="font-medium text-[var(--ink)]">Step 2 — Choose test runs</p>
          <p className="mt-1">
            Choose which automated test runs send a Google Chat card after CI ingest completes.
            {webhookConfigured
              ? ' Notifications are off by default until a run is selected and saved here.'
              : ' Complete Step 1 first, then save your selection here.'}
          </p>
        </div>

        <div className="flex items-center justify-between">
          <h3 className="text-[var(--title-sm)] font-medium text-[var(--ink)]">
            Selected runs ({selected.length})
          </h3>
          {canEdit && (
            <Button
              variant="cta"
              onClick={() => void saveSelectedRuns()}
              disabled={savingRuns || !canSaveRunSelection}
              title={canSaveRunSelection ? undefined : 'Add a webhook in Step 1 before saving test runs'}
            >
              {savingRuns ? 'Saving…' : 'Save selection'}
            </Button>
          )}
        </div>

        {selected.length === 0 ? (
          <p className="rounded-[var(--rounded-md)] border border-dashed border-[var(--hairline)] p-4 text-sm text-[var(--muted)]">
            No test runs selected.
          </p>
        ) : (
          <div className="space-y-2">
            {selected.map((run) => (
              <div key={run.id} className="flex items-center justify-between rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-[var(--ink)]">{run.name}</p>
                  <p className="text-xs text-[var(--muted)]">{run.branch ?? 'No branch'} · {run.status.replace('_', ' ')}</p>
                </div>
                {canEdit && (
                  <Button variant="outline" size="sm" onClick={() => remove(run.id)}>Remove</Button>
                )}
              </div>
            ))}
          </div>
        )}

        <div>
          <h3 className="mb-3 text-[var(--title-sm)] font-medium text-[var(--ink)]">Automated test runs</h3>
          <form className="mb-3 flex gap-2" onSubmit={search}>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search automated test runs"
              className="h-9 flex-1 rounded-md border border-[var(--hairline)] bg-[var(--surface-card)] px-3 text-sm text-[var(--ink)]"
            />
            <Button type="submit" variant="outline">Search</Button>
          </form>
          {candidates.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">No automated test runs found.</p>
          ) : (
            <div className="space-y-2">
              {candidates.map((run) => (
                <div key={run.id} className="flex items-center justify-between rounded-[var(--rounded-md)] border border-[var(--hairline)] px-3 py-2">
                  <div>
                    <p className="text-sm font-medium text-[var(--ink)]">{run.name}</p>
                    <p className="text-xs text-[var(--muted)]">{run.branch ?? 'No branch'} · {run.status.replace('_', ' ')}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canEdit || selectedIds.has(run.id)}
                    onClick={() => add(run)}
                  >
                    {selectedIds.has(run.id) ? 'Selected' : 'Select'}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={confirmDelete}
        title="Remove Google Chat webhook?"
        description="Automated test runs keep their notification toggles, but no cards will be sent until a webhook is configured again."
        confirmLabel="Remove webhook"
        onConfirm={() => void handleDeleteWebhook()}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
