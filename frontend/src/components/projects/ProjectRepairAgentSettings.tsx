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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSettings(null); setError(null);
    const load = async (initial: boolean) => {
      try {
        const response = await automationRepairsApi.settings(projectId);
        if (cancelled) return;
        if (initial) setSettings(response.data);
        else setSettings((current) => current ? { ...current, workerOnline: response.data.workerOnline, workerLastSeenAt: response.data.workerLastSeenAt, publishingConfigured: response.data.publishingConfigured } : current);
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
        sourceMode: settings.sourceMode,
      });
      setSettings(response.data); setSaved(true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save repair settings'); }
    finally { setSaving(false); }
  }

  if (!settings) return error ? <Alert variant="destructive"><AlertTitle>Could not load repair settings</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : <div className="flex justify-center py-10"><Spinner /></div>;

  return <div className="flex flex-col gap-6">
    <Alert>
      <AlertTitle className="flex items-center justify-between gap-3">Background worker <Badge variant="outline">{settings.workerOnline ? 'Online' : 'Offline'}</Badge></AlertTitle>
      <AlertDescription>
        <p>The worker processes queued repairs on your server. Closing Testsaurus does not stop it.</p>
        <p>{settings.workerLastSeenAt ? `Last seen ${new Date(settings.workerLastSeenAt).toLocaleString()}.` : 'No worker has connected yet. Start the repair-worker Docker service and configure the Cursor API key on the server.'}</p>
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
      <Alert><AlertTitle>{settings.autoQueueEnabled ? 'Automatic build investigation enabled' : 'Automatic build investigation off'}</AlertTitle><AlertDescription>{settings.autoQueueEnabled ? 'After final results and evidence are uploaded, opted-in runs queue one investigation for the whole build.' : 'Use Investigate this build in Repair Lab for local testing. Automatic triggering is enabled separately at deployment.'}</AlertDescription></Alert>
      <Alert variant={settings.publishingConfigured ? 'default' : 'destructive'}>
        <AlertTitle>{settings.publishingConfigured ? 'Draft PR publishing configured' : 'Draft PR publishing unavailable'}</AlertTitle>
        <AlertDescription>
          <p>Repairs that produce a code fix automatically create a draft PR. Review the changes and validate the failed scenarios in GitHub before merging.</p>
          <p>{settings.publishingConfigured ? 'Publishing uses the platform GitHub account. No personal token is needed here.' : 'Ask the platform administrator to configure GitHub publishing. Investigations can continue, but code fixes cannot be published until setup is complete.'}</p>
        </AlertDescription>
      </Alert>
      {error && <Alert variant="destructive"><AlertTitle>Could not save settings</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {saved && <p role="status" className="text-sm text-[var(--body)]">Repair settings saved. New jobs use this configuration.</p>}
      <div><Button type="submit" variant="cta" disabled={saving}>{saving ? 'Saving…' : 'Save repair settings'}</Button></div>
    </form>
  </div>;
}
