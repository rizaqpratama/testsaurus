'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { automationRepairsApi, type AutomationRepairSettings, type AutomationRepairSourceMode } from '@/lib/api/automation-repairs';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Spinner from '@/components/ui/Spinner';
import { Badge } from '@/components/ui/Badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/Field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';

export default function ProjectRepairAgentSettings({ projectId }: { projectId: number }) {
  const [settings, setSettings] = useState<AutomationRepairSettings | null>(null);
  const [token, setToken] = useState('');
  const [clearToken, setClearToken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSettings(null); setToken(''); setClearToken(false); setError(null);
    const load = async (initial: boolean) => {
      try {
        const response = await automationRepairsApi.settings(projectId);
        if (cancelled) return;
        if (initial) setSettings(response.data);
        else setSettings((current) => current ? { ...current, workerOnline: response.data.workerOnline, workerLastSeenAt: response.data.workerLastSeenAt } : current);
      } catch (failure) {
        if (!cancelled && initial) setError(failure instanceof Error ? failure.message : 'Could not load repair settings');
      }
    };
    void load(true);
    const timer = window.setInterval(() => { void load(false); }, 10_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [projectId]);

  function change<K extends keyof AutomationRepairSettings>(key: K, value: AutomationRepairSettings[K]) {
    setSettings((current) => current ? { ...current, [key]: value } : current);
    setSaved(false);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!settings) return;
    setSaving(true); setError(null); setSaved(false);
    try {
      const response = await automationRepairsApi.updateSettings(projectId, {
        baseBranch: settings.baseBranch,
        sourceMode: settings.sourceMode, autoPublishDraft: settings.autoPublishDraft,
        queueMode: settings.queueMode ?? 'manual', dailyTime: settings.dailyTime ?? '02:00', timeZone: settings.timeZone ?? 'UTC',
        ...(token.trim() ? { publisherToken: token.trim() } : {}),
        ...(clearToken ? { clearPublisherToken: true } : {}),
      });
      setSettings(response.data); setToken(''); setClearToken(false); setSaved(true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save repair settings'); }
    finally { setSaving(false); }
  }

  if (!settings) return error ? <Alert variant="destructive"><AlertTitle>Could not load repair settings</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : <div className="flex justify-center py-10"><Spinner /></div>;

  return <div className="flex flex-col gap-6">
    <Alert>
      <AlertTitle className="flex items-center justify-between gap-3">Background worker <Badge variant="outline">{settings.workerOnline ? 'Online' : 'Offline'}</Badge></AlertTitle>
      <AlertDescription>
        <p>The worker processes queued repairs on your server. Closing Testsaurus does not stop it.</p>
        <p>{settings.workerLastSeenAt ? `Last seen ${new Date(settings.workerLastSeenAt).toLocaleString()}.` : 'No worker has connected yet. Start the repair-worker Docker service and complete Codex sign-in on the server.'}</p>
      </AlertDescription>
    </Alert>
    <form onSubmit={save} className="flex flex-col gap-6">
      <FieldSet disabled={saving}>
        <FieldLegend>Shared repair behavior</FieldLegend>
        <FieldGroup>
          <FieldDescription>Repair is off by default. Enable it when creating or editing each automated test run; these shared settings do not activate any run.</FieldDescription>
          <Field><FieldLabel>Repositories</FieldLabel><FieldDescription>Each repair uses the repository recorded by the failed execution’s workflow. If the execution has no repository recorded, latest-branch repair uses the test run’s configured workflow.</FieldDescription><div className="flex flex-wrap gap-2">{settings.repositories?.length ? settings.repositories.map((repository) => <Badge key={repository} variant="outline">{repository}</Badge>) : <p className="text-sm text-[var(--muted-foreground)]">No workflow repositories configured yet.</p>}</div><FieldDescription>Configure repositories in <Link href={`/projects/${projectId}/settings/plans-workflows`} className="underline underline-offset-2">Plans and Workflows</Link> and choose the workflow in the test run settings.</FieldDescription></Field>
          <Field><FieldLabel htmlFor="repair-base-branch">Base branch</FieldLabel><Input id="repair-base-branch" value={settings.baseBranch} onChange={(e) => change('baseBranch', e.target.value)} placeholder="Use the test run’s workflow branch" maxLength={255} /><FieldDescription>Optional override for new jobs. Leave blank to use each execution’s workflow branch. Existing jobs keep their recorded branch.</FieldDescription></Field>
          <Field>
            <FieldLabel htmlFor="repair-source-mode">Revision to repair</FieldLabel>
            <Select value={settings.sourceMode} onValueChange={(value) => change('sourceMode', value as AutomationRepairSourceMode)}>
              <SelectTrigger id="repair-source-mode"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup><SelectItem value="latest_branch">Latest base branch</SelectItem><SelectItem value="execution_commit">Failed execution commit</SelectItem></SelectGroup></SelectContent>
            </Select>
            <FieldDescription>{settings.sourceMode === 'latest_branch' ? 'Fetch the latest branch and record its SHA automatically. The failed run does not need a commit SHA.' : 'Use the commit recorded by the failed execution. A full SHA or accessible linked GitHub Actions run is required.'}</FieldDescription>
          </Field>
        </FieldGroup>
      </FieldSet>
      <FieldSet disabled={saving}>
        <FieldLegend>Daily repair queue</FieldLegend>
        <FieldGroup>
          <Field orientation="horizontal">
            <input id="repair-daily-enabled" type="checkbox" checked={settings.queueMode === 'daily'} onChange={(e) => change('queueMode', e.target.checked ? 'daily' : 'manual')} className="size-4 accent-[var(--primary)]" />
            <FieldContent><FieldLabel htmlFor="repair-daily-enabled">Automatically queue repairs daily</FieldLabel><FieldDescription>At the selected time, classify failures from each opted-in run’s latest execution after reports finish importing. Original test results are preserved; retry recommendations never rerun tests.</FieldDescription></FieldContent>
          </Field>
          {settings.queueMode === 'daily' && <>
            <Field><FieldLabel htmlFor="repair-daily-time">Daily time</FieldLabel><Input id="repair-daily-time" type="time" value={settings.dailyTime ?? '02:00'} onChange={(e) => change('dailyTime', e.target.value)} required /></Field>
            <Field><FieldLabel htmlFor="repair-timezone">Timezone</FieldLabel><Input id="repair-timezone" value={settings.timeZone ?? 'UTC'} onChange={(e) => change('timeZone', e.target.value)} placeholder="Asia/Jakarta" maxLength={100} required /><FieldDescription>Use an IANA timezone such as Asia/Jakarta. Only executions finished within the last 24 hours with imported reports are eligible.</FieldDescription></Field>
            {settings.nextScheduledAt && <FieldDescription>Next queue: {new Date(settings.nextScheduledAt).toLocaleString('en-GB', { timeZone: settings.timeZone ?? 'UTC' })} ({settings.timeZone}).</FieldDescription>}
            {settings.scheduleError && <Alert variant="destructive"><AlertTitle>Last schedule needs attention</AlertTitle><AlertDescription>{settings.scheduleError}</AlertDescription></Alert>}
          </>}
        </FieldGroup>
      </FieldSet>
      <FieldSet disabled={saving}>
        <FieldLegend>Draft PR publishing</FieldLegend>
        <FieldGroup>
          <Field orientation="horizontal">
            <input id="repair-auto-publish" type="checkbox" checked={settings.autoPublishDraft} onChange={(e) => change('autoPublishDraft', e.target.checked)} className="size-4 accent-[var(--primary)]" />
            <FieldContent><FieldLabel htmlFor="repair-auto-publish">Automatically create draft PRs</FieldLabel><FieldDescription>Publish accepted patches from new repair jobs. Drafts include the failure context and remain explicitly unvalidated.</FieldDescription></FieldContent>
          </Field>
          <Field>
            <FieldLabel htmlFor="repair-publisher-token">GitHub publishing token</FieldLabel>
            <Input id="repair-publisher-token" type="password" autoComplete="new-password" value={token} disabled={!settings.encryptionReady || clearToken} onChange={(e) => { setToken(e.target.value); setSaved(false); }} placeholder={settings.publisherTokenConfigured ? 'Leave blank to keep the saved credential' : 'GitHub personal access token'} />
            <FieldDescription>{settings.publisherTokenConfigured ? 'A credential is saved. It is encrypted and never returned to this page.' : 'No publishing credential is saved.'} Use a token covering the workflow repositories: fine-grained Contents and Pull requests read/write, or classic repo scope. It stays in the backend and is not sent to Codex.</FieldDescription>
          </Field>
          {settings.publisherTokenConfigured && <Field orientation="horizontal"><input id="repair-clear-token" type="checkbox" checked={clearToken} onChange={(e) => { setClearToken(e.target.checked); setToken(''); setSaved(false); if (e.target.checked) change('autoPublishDraft', false); }} className="size-4 accent-[var(--primary)]" /><FieldLabel htmlFor="repair-clear-token">Remove the saved publishing credential when saving</FieldLabel></Field>}
        </FieldGroup>
      </FieldSet>
      {!settings.encryptionReady && <Alert variant="destructive"><AlertTitle>Credential storage is unavailable</AlertTitle><AlertDescription>Configure INTEGRATION_TOKENS_MASTER_KEY on the backend before saving a publishing credential.</AlertDescription></Alert>}
      {error && <Alert variant="destructive"><AlertTitle>Could not save settings</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {saved && <p role="status" className="text-sm text-[var(--body)]">Repair settings saved. New jobs use this configuration.</p>}
      <div><Button type="submit" variant="cta" disabled={saving}>{saving ? 'Saving…' : 'Save repair settings'}</Button></div>
    </form>
  </div>;
}
