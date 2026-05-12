'use client';

import { useState } from 'react';
import { testSuitesApi } from '@/lib/api/test-suites';
import type { TestSuite } from '@/types';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';

interface TestSuiteFormProps {
  projectId: number;
  suite?: TestSuite;
  onSuccess: (s: TestSuite) => void;
  onCancel: () => void;
}

export default function TestSuiteForm({ projectId, suite, onSuccess, onCancel }: TestSuiteFormProps) {
  const [name, setName] = useState(suite?.name || '');
  const [description, setDescription] = useState(suite?.description || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [githubRepoUrl, setGithubRepoUrl] = useState(suite?.githubRepoUrl || '');
  const [githubRepoOwner, setGithubRepoOwner] = useState(suite?.githubRepoOwner || '');
  const [githubRepoName, setGithubRepoName] = useState(suite?.githubRepoName || '');
  const [githubInstallationId, setGithubInstallationId] = useState(suite?.githubInstallationId || '');
  const [defaultBranch, setDefaultBranch] = useState(suite?.defaultBranch || 'main');
  const [workflowFile, setWorkflowFile] = useState(suite?.workflowFile || '');
  const [bambooPlanUrl, setBambooPlanUrl] = useState(suite?.bambooPlanUrl || '');
  const [bambooBuildUrl, setBambooBuildUrl] = useState(suite?.bambooBuildUrl || '');
  const [bitbucketUrl, setBitbucketUrl] = useState(suite?.bitbucketUrl || '');
  const [githubStatus, setGithubStatus] = useState('');

  const storageKey = 'testsaurus:github-connect-state';

  const handleGithubConnect = async () => {
    if (!suite?.id) {
      setError('Create the suite first, then connect GitHub.');
      return;
    }
    setLoading(true);
    setError('');
    setGithubStatus('');
    try {
      const res = await testSuitesApi.startGithubConnect(projectId, suite.id);
      localStorage.setItem(storageKey, JSON.stringify({
        state: res.data.state,
        projectId,
        suiteId: suite.id,
        githubRepoOwner: githubRepoOwner.trim() || undefined,
        githubRepoName: githubRepoName.trim() || undefined,
        githubRepoUrl: githubRepoUrl.trim() || undefined,
        defaultBranch: defaultBranch.trim() || undefined,
        workflowFile: workflowFile.trim() || undefined,
      }));
      window.location.href = res.data.authorizeUrl;
    } catch (err: any) {
      setError(err.message || 'Failed to start GitHub connect flow');
    } finally {
      setLoading(false);
    }
  };

  const handleGithubDisconnect = async () => {
    if (!suite?.id) {
      setError('Suite must exist before disconnecting GitHub.');
      return;
    }
    setLoading(true);
    setError('');
    setGithubStatus('');
    try {
      const res = await testSuitesApi.disconnectGithub(projectId, suite.id);
      setGithubInstallationId(res.data.githubInstallationId || '');
      setGithubRepoUrl(res.data.githubRepoUrl || '');
      setGithubRepoOwner(res.data.githubRepoOwner || '');
      setGithubRepoName(res.data.githubRepoName || '');
      setWorkflowFile(res.data.workflowFile || '');
      setGithubStatus('GitHub disconnected.');
      onSuccess(res.data);
    } catch (err: any) {
      setError(err.message || 'Failed to disconnect GitHub');
    } finally {
      setLoading(false);
    }
  };

  const handleValidateGithub = async () => {
    if (!suite?.id) {
      setError('Create the suite first, then validate GitHub settings.');
      return;
    }
    setLoading(true);
    setError('');
    setGithubStatus('');
    try {
      const res = await testSuitesApi.validateGithubConfig(projectId, suite.id, {
        githubInstallationId: githubInstallationId.trim() || undefined,
        githubRepoOwner: githubRepoOwner.trim() || undefined,
        githubRepoName: githubRepoName.trim() || undefined,
        githubRepoUrl: githubRepoUrl.trim() || undefined,
        defaultBranch: defaultBranch.trim() || undefined,
        workflowFile: workflowFile.trim() || undefined,
      });
      if (res.data.ok) {
        setGithubStatus('GitHub connection validated successfully.');
      } else {
        setGithubStatus([...res.data.errors, ...res.data.warnings].join(' | ') || 'Validation failed');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to validate GitHub configuration');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Name is required');
    setLoading(true);
    setError('');
    try {
      const res = suite
        ? await testSuitesApi.update(projectId, suite.id, {
            name,
            description,
            githubInstallationId: githubInstallationId.trim() || undefined,
            githubRepoUrl: githubRepoUrl.trim() || undefined,
            githubRepoOwner: githubRepoOwner.trim() || undefined,
            githubRepoName: githubRepoName.trim() || undefined,
            defaultBranch: defaultBranch.trim() || undefined,
            workflowFile: workflowFile.trim() || undefined,
            bambooPlanUrl: bambooPlanUrl.trim() || undefined,
            bambooBuildUrl: bambooBuildUrl.trim() || undefined,
            bitbucketUrl: bitbucketUrl.trim() || undefined,
          })
        : await testSuitesApi.create(projectId, {
            name,
            description,
            githubInstallationId: githubInstallationId.trim() || undefined,
            githubRepoUrl: githubRepoUrl.trim() || undefined,
            githubRepoOwner: githubRepoOwner.trim() || undefined,
            githubRepoName: githubRepoName.trim() || undefined,
            defaultBranch: defaultBranch.trim() || undefined,
            workflowFile: workflowFile.trim() || undefined,
            bambooPlanUrl: bambooPlanUrl.trim() || undefined,
            bambooBuildUrl: bambooBuildUrl.trim() || undefined,
            bitbucketUrl: bitbucketUrl.trim() || undefined,
          });
      onSuccess(res.data);
    } catch (err: any) {
      setError(err.message || 'Failed to save test suite');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 text-xs">
      {/* ─── General ─────────────────────────────────────────────── */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-[var(--ink)]">General</h3>
        <Input
          label="Suite name"
          labelClassName="text-xs"
          className="h-7 text-xs px-2 py-1"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Mobile App"
          error={error}
          autoFocus
        />
        <Input
          label="Description"
          labelClassName="text-xs"
          className="h-7 text-xs px-2 py-1"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional description"
        />
      </div>

      {/* ─── Automation integration ───────────────────────────────── */}
      <div className="space-y-3 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3">
        <h3 className="text-xs font-semibold text-[var(--ink)]">Automation integration</h3>

        {/* GitHub */}
        <div className="space-y-2">
          <h4 className="text-[11px] font-medium text-[var(--muted)]">GitHub</h4>
          <div className="grid grid-cols-2 gap-2">
            <Input
              label="Installation ID"
              labelClassName="text-xs"
              className="h-7 text-xs px-2 py-1"
              value={githubInstallationId}
              onChange={(e) => setGithubInstallationId(e.target.value)}
              placeholder="Set after GitHub app install"
            />
            <Input
              label="Repo URL"
              labelClassName="text-xs"
              className="h-7 text-xs px-2 py-1"
              value={githubRepoUrl}
              onChange={(e) => setGithubRepoUrl(e.target.value)}
              placeholder="https://github.com/org/repo"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input
              label="Owner"
              labelClassName="text-xs"
              className="h-7 text-xs px-2 py-1"
              value={githubRepoOwner}
              onChange={(e) => setGithubRepoOwner(e.target.value)}
              placeholder="org-or-user"
            />
            <Input
              label="Repository"
              labelClassName="text-xs"
              className="h-7 text-xs px-2 py-1"
              value={githubRepoName}
              onChange={(e) => setGithubRepoName(e.target.value)}
              placeholder="repository-name"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input
              label="Default Branch"
              labelClassName="text-xs"
              className="h-7 text-xs px-2 py-1"
              value={defaultBranch}
              onChange={(e) => setDefaultBranch(e.target.value)}
              placeholder="main"
            />
            <Input
              label="Workflow File"
              labelClassName="text-xs"
              className="h-7 text-xs px-2 py-1"
              value={workflowFile}
              onChange={(e) => setWorkflowFile(e.target.value)}
              placeholder="run-tests.yml"
            />
          </div>
          {githubStatus && <p className="text-[11px] text-[var(--muted)]">{githubStatus}</p>}
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="secondary" size="xs" onClick={handleGithubConnect} disabled={loading || !suite}>
              Connect GitHub App
            </Button>
            <Button type="button" variant="secondary" size="xs" onClick={handleValidateGithub} disabled={loading || !suite}>
              Validate GitHub
            </Button>
            <Button type="button" variant="secondary" size="xs" onClick={handleGithubDisconnect} disabled={loading || !suite || !githubInstallationId}>
              Disconnect GitHub
            </Button>
          </div>
        </div>

        {/* Bamboo */}
        <div className="space-y-2">
          <h4 className="text-[11px] font-medium text-[var(--muted)]">Bamboo</h4>
          <Input
            label="Plan URL"
            labelClassName="text-xs"
            className="h-7 text-xs px-2 py-1"
            value={bambooPlanUrl}
            onChange={(e) => setBambooPlanUrl(e.target.value)}
            placeholder="https://bamboo.example.com/browse/PROJ-PLAN"
          />
          <Input
            label="Build URL"
            labelClassName="text-xs"
            className="h-7 text-xs px-2 py-1"
            value={bambooBuildUrl}
            onChange={(e) => setBambooBuildUrl(e.target.value)}
            placeholder="https://bamboo.example.com/browse/PROJ-PLAN-123"
          />
        </div>

        {/* Bitbucket */}
        <div className="space-y-2">
          <h4 className="text-[11px] font-medium text-[var(--muted)]">Bitbucket</h4>
          <Input
            label="Repository URL"
            labelClassName="text-xs"
            className="h-7 text-xs px-2 py-1"
            value={bitbucketUrl}
            onChange={(e) => setBitbucketUrl(e.target.value)}
            placeholder="https://bitbucket.org/workspace/repo"
          />
        </div>
      </div>

      {/* ─── Actions ──────────────────────────────────────────────── */}
      <div className="flex justify-end gap-1.5 pt-1">
        <Button type="button" variant="secondary" size="xs" onClick={onCancel}>Cancel</Button>
        <Button type="submit" size="xs" disabled={loading}>
          {loading ? 'Saving...' : suite ? 'Update' : 'Create'}
        </Button>
      </div>
    </form>
  );
}
