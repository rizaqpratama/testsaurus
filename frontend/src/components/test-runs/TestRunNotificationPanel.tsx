'use client';

import { useCallback, useEffect, useState } from 'react';
import type { TestRunNotificationConfig } from '@testsaurus/shared';
import { validateGoogleChatWebhookUrl } from '@testsaurus/shared';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Input from '@/components/ui/Input';
import Spinner from '@/components/ui/Spinner';
import { testRunsApi } from '@/lib/api/test-runs';
import { ApiError } from '@/lib/api/client';
import { Scope } from '@/lib/scopes';
import { useHasScope } from '@/lib/useProjectScope';

const INPUT_CLASS =
  'h-[44px] border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] focus-visible:border-[var(--hairline-strong)] focus-visible:ring-0';

function formatDate(value: string | Date | null | undefined) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

export default function TestRunNotificationPanel({ testRunId }: { testRunId: number }) {
  const canEdit = useHasScope(Scope.WRITE_TEST_RUNS);
  const [config, setConfig] = useState<TestRunNotificationConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [replaceWebhook, setReplaceWebhook] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await testRunsApi.getTestRunNotifications(testRunId);
      setConfig(res.data);
      setEnabled(res.data.enabled);
      setEditing(false);
      setReplaceWebhook(false);
      setWebhookUrl('');
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 404) {
        setConfig(null);
        setEnabled(false);
        setEditing(true);
        setWebhookUrl('');
        setReplaceWebhook(false);
      } else {
        setError(caught instanceof Error ? caught.message : 'Failed to load notifications');
      }
    } finally {
      setLoading(false);
    }
  }, [testRunId]);

  useEffect(() => {
    void load();
  }, [load]);

  const needsWebhookInput = !config?.webhookConfigured || replaceWebhook;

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

  async function handleSave() {
    if (!canEdit) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    const validationError = validateWebhookInput();
    if (validationError) {
      setError(validationError);
      setSaving(false);
      return;
    }
    try {
      const payload = {
        enabled,
        webhookUrl: webhookUrl.trim() || undefined,
      };
      const res = await testRunsApi.upsertTestRunNotifications(testRunId, payload);
      setConfig(res.data);
      setEnabled(res.data.enabled);
      setWebhookUrl('');
      setReplaceWebhook(false);
      setEditing(false);
      setSuccess('Notification settings saved.');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to save notification settings');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnabled(nextEnabled: boolean) {
    if (!canEdit || !config) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await testRunsApi.upsertTestRunNotifications(testRunId, { enabled: nextEnabled });
      setConfig(res.data);
      setEnabled(res.data.enabled);
      setSuccess(nextEnabled ? 'Notifications enabled.' : 'Notifications disabled.');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to update notifications');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!canEdit) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await testRunsApi.deleteTestRunNotifications(testRunId);
      setConfig(null);
      setEnabled(false);
      setWebhookUrl('');
      setReplaceWebhook(false);
      setEditing(true);
      setConfirmDelete(false);
      setSuccess('Notification settings removed.');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to delete notification settings');
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTest() {
    if (!canEdit || !config?.webhookConfigured) return;
    setTesting(true);
    setError(null);
    setSuccess(null);
    try {
      await testRunsApi.testTestRunNotifications(testRunId);
      await load();
      setSuccess('Test message sent to Google Chat.');
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to send test message');
      await load();
    } finally {
      setTesting(false);
    }
  }

  const showForm = !config || editing;

  return (
    <>
      <section
        className="flex flex-col gap-3 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4"
        data-testid="test-run-notification-panel"
      >
        <div className="flex flex-col gap-1" data-testid="test-run-notification-page-header">
          <h2 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Google Chat notifications</h2>
          <p className="text-sm text-[var(--muted-foreground)]">
            {config?.enabled
              ? `Notify this Chat space after each CI ingest completes.${config.webhookSpaceHint ? ` Configured for ${config.webhookSpaceHint}.` : ''}`
              : 'Send a Google Chat card after each CI ingest completes for this test run.'}
          </p>
        </div>

        <div className="flex flex-col gap-4 border-t border-[var(--hairline)] pt-4">
          {loading ? (
            <div className="flex min-h-20 items-center justify-center">
              <Spinner />
            </div>
          ) : (
            <>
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

              {config && !showForm && (
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-[var(--muted-foreground)]">Status</dt>
                    <dd className="text-[var(--foreground)]">{config.enabled ? 'Enabled' : 'Disabled'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--muted-foreground)]">Webhook</dt>
                    <dd className="text-[var(--foreground)]">
                      {config.webhookConfigured
                        ? config.webhookSpaceHint ?? 'Configured'
                        : 'Not configured'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--muted-foreground)]">Last notified</dt>
                    <dd className="text-[var(--foreground)]">{formatDate(config.lastNotifiedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--muted-foreground)]">Last error</dt>
                    <dd className="text-[var(--foreground)]">{config.lastError ?? '—'}</dd>
                  </div>
                </dl>
              )}

              {showForm && canEdit && (
                <div className="grid gap-4">
                  <label className="flex items-center gap-3 text-sm text-[var(--foreground)]">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(event) => setEnabled(event.target.checked)}
                      className="h-4 w-4 rounded border-[var(--hairline)]"
                    />
                    Enable Google Chat notifications after ingest
                  </label>

                  {config?.webhookConfigured && !replaceWebhook ? (
                    <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--muted-foreground)]">
                      <span>
                        Webhook configured for {config.webhookSpaceHint ?? 'this Chat space'}.
                      </span>
                      <Button type="button" size="xs" variant="outline" onClick={() => setReplaceWebhook(true)}>
                        Replace webhook
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <label
                        htmlFor="test-run-notification-webhook"
                        className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]"
                      >
                        Incoming webhook URL
                      </label>
                      <Input
                        id="test-run-notification-webhook"
                        className={INPUT_CLASS}
                        type="text"
                        value={webhookUrl}
                        onChange={(event) => setWebhookUrl(event.target.value)}
                        placeholder="https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=..."
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <p className="text-[var(--caption)] text-[var(--muted)]">
                        In Google Chat, open the target space, add an Incoming Webhook app, then paste the full URL here
                        (not the space name or ID). PR notifications should stay in the GitHub workflow.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  {showForm ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handleSave()}
                      disabled={saving || (enabled && needsWebhookInput && !webhookUrl.trim())}
                    >
                      {config ? 'Save notifications' : 'Create notifications'}
                    </Button>
                  ) : (
                    <>
                      <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>
                        Edit notifications
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleSendTest()}
                        disabled={testing || !config?.webhookConfigured}
                      >
                        {testing ? 'Sending…' : 'Send test message'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleToggleEnabled(!config?.enabled)}
                        disabled={saving || !config}
                      >
                        {config?.enabled ? 'Disable' : 'Enable'}
                      </Button>
                      {config && (
                        <Button type="button" size="sm" variant="outline" onClick={() => setConfirmDelete(true)}>
                          Remove
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={confirmDelete}
        title="Remove Google Chat notifications?"
        description="This deletes the webhook configuration for this test run. You can add it again later."
        confirmLabel="Remove"
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
