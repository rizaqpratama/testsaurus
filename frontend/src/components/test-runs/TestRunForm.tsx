'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Folder, TestCase, TestSuite, TestSuiteWorkflow, TestSuiteBambooPlan } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import { testSuitePlansApi } from '@/lib/api/test-suite-plans';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import TestCaseSelector from './TestCaseSelector';

interface Props {
  projectId: number;
  folders: Folder[];
  testCases: TestCase[];
  testSuites: TestSuite[];
}

export default function TestRunForm({ projectId, folders, testCases, testSuites }: Props) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [executionMode, setExecutionMode] = useState<'manual' | 'automated'>('manual');
  const [integrationProvider, setIntegrationProvider] = useState<'github' | 'bamboo'>('github');
  const [scopeType, setScopeType] = useState<'explicit' | 'full'>('explicit');
  const defaultSuiteId = testSuites.find((s) => s.isDefault)?.id;
  const [testSuiteId, setTestSuiteId] = useState<number | undefined>(defaultSuiteId);
  const [branch, setBranch] = useState('master');
  const [commit, setCommit] = useState('');
  const [workflows, setWorkflows] = useState<TestSuiteWorkflow[]>([]);
  const [bambooPlans, setBambooPlans] = useState<TestSuiteBambooPlan[]>([]);
  const [testSuiteWorkflowId, setTestSuiteWorkflowId] = useState<number | undefined>(undefined);
  const [testSuiteBambooPlanId, setTestSuiteBambooPlanId] = useState<number | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suiteFolderIds = new Set(
    folders.filter((folder) => folder.testSuiteId === testSuiteId).map((folder) => folder.id),
  );
  const suiteTestCases = testCases.filter((tc) => tc.folderId != null && suiteFolderIds.has(tc.folderId));
  const suiteFolders = folders.filter((folder) => folder.testSuiteId === testSuiteId);
  const selectedSuite = testSuites.find((suite) => suite.id === testSuiteId);
  const plansAndWorkflowsHref = `/projects/${projectId}/settings/plans-workflows`;
  const configureLinkLabel =
    integrationProvider === 'github' ? 'Configure GitHub workflows' : 'Configure Bamboo plans';

  const submitBlockedReason = (() => {
    if (!name.trim()) return 'Enter a name for this test run.';
    if (!testSuiteId) return 'Select a test suite.';
    if (executionMode !== 'automated') return null;
    if (integrationProvider === 'github' && !testSuiteWorkflowId) {
      return workflows.length === 0
        ? 'This test suite has no GitHub workflow configured. Add one before creating an automated run.'
        : 'Select a workflow.';
    }
    if (integrationProvider === 'bamboo' && !testSuiteBambooPlanId) {
      return bambooPlans.length === 0
        ? 'This test suite has no Bamboo plan configured. Add one before creating an automated run.'
        : 'Select a Bamboo plan.';
    }
    return null;
  })();

  useEffect(() => {
    const allowedIds = new Set(suiteTestCases.map((tc) => tc.id));
    setSelectedIds((prev) => prev.filter((id) => allowedIds.has(id)));
  }, [testSuiteId]);

  useEffect(() => {
    async function loadOptions() {
      if (!testSuiteId || executionMode !== 'automated') {
        setWorkflows([]);
        setBambooPlans([]);
        setTestSuiteWorkflowId(undefined);
        setTestSuiteBambooPlanId(undefined);
        return;
      }
      try {
        const [wfRes, bpRes] = await Promise.all([
          testSuitePlansApi.listWorkflows(projectId, testSuiteId),
          testSuitePlansApi.listBambooPlans(projectId, testSuiteId),
        ]);
        setWorkflows(wfRes.data);
        setBambooPlans(bpRes.data);
        const defaultWorkflow = wfRes.data.find((w) => w.isDefault) ?? wfRes.data[0];
        const defaultPlan = bpRes.data.find((p) => p.isDefault) ?? bpRes.data[0];
        setTestSuiteWorkflowId(defaultWorkflow?.id);
        setTestSuiteBambooPlanId(defaultPlan?.id);
      } catch {
        setWorkflows([]);
        setBambooPlans([]);
        setTestSuiteWorkflowId(undefined);
        setTestSuiteBambooPlanId(undefined);
      }
    }
    loadOptions();
  }, [projectId, testSuiteId, executionMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (scopeType === 'explicit' && selectedIds.length === 0) {
      setError('Please select at least one test case.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const baseScopeFilter = scopeType === 'full'
        ? {}
        : { testCaseIds: selectedIds };
      const scopeFilter = {
        ...baseScopeFilter,
        integrationProvider: executionMode === 'automated' ? integrationProvider : undefined,
      };

      const res = await testRunsApi.create(projectId, {
        name: name.trim(),
        description: description.trim() || undefined,
        testCaseIds: scopeType === 'full' ? suiteTestCases.map((tc) => tc.id) : selectedIds,
        testSuiteId,
        testSuiteWorkflowId:
          executionMode === 'automated' && integrationProvider === 'github'
            ? testSuiteWorkflowId
            : undefined,
        testSuiteBambooPlanId:
          executionMode === 'automated' && integrationProvider === 'bamboo'
            ? testSuiteBambooPlanId
            : undefined,
        executionMode,
        scope: scopeType === 'full' ? 'full' : 'subset',
        scopeFilter,
        branch:
          executionMode === 'automated' && integrationProvider === 'github'
            ? branch.trim() || 'master'
            : undefined,
        commit:
          executionMode === 'automated' && integrationProvider === 'github'
            ? commit.trim() || undefined
            : undefined,
      });
      router.push(`/projects/${projectId}/test-runs/${res.data.id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to create test run.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Name <span className="text-[var(--destructive)]">*</span>
        </label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Sprint 12 Regression"
          required
          data-testid="test-run-form-name"
        />
      </div>

      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Description
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional description…"
          rows={3}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-3 focus:ring-ring/20 dark:bg-input/30 resize-none"
          data-testid="test-run-form-description"
        />
      </div>

      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Test Suite
        </label>
        <Select
          value={testSuiteId ? String(testSuiteId) : ''}
          onValueChange={(v) => setTestSuiteId(v ? Number(v) : undefined)}
        >
          <SelectTrigger className="w-full h-9 bg-[var(--card)]">
            <SelectValue placeholder="Select test suite…" />
          </SelectTrigger>
          <SelectContent>
            {testSuites.map((suite) => (
              <SelectItem key={suite.id} value={String(suite.id)}>
                {suite.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Execution Mode
        </label>
        <div className="flex items-center gap-4 rounded-lg border border-input bg-transparent px-3 py-2 text-sm">
          <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
            <input
              type="radio"
              name="executionMode"
              value="manual"
              checked={executionMode === 'manual'}
              onChange={() => setExecutionMode('manual')}
            />
            Manual
          </label>
          <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
            <input
              type="radio"
              name="executionMode"
              value="automated"
              checked={executionMode === 'automated'}
              onChange={() => setExecutionMode('automated')}
            />
            Automated
          </label>
        </div>
      </div>

      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Scope
        </label>
        <div className="flex items-center gap-4 rounded-lg border border-input bg-transparent px-3 py-2 text-sm">
          <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
            <input
              type="radio"
              name="scopeType"
              value="explicit"
              checked={scopeType === 'explicit'}
              onChange={() => setScopeType('explicit')}
            />
            Selected test cases
          </label>
          <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
            <input
              type="radio"
              name="scopeType"
              value="full"
              checked={scopeType === 'full'}
              onChange={() => setScopeType('full')}
            />
            Full suite
          </label>
        </div>
      </div>

      {executionMode === 'automated' && (
        <>
          <div className="space-y-1">
            <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Integration
            </label>
            <div className="flex items-center gap-4 rounded-lg border border-input bg-transparent px-3 py-2 text-sm">
              <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
                <input
                  type="radio"
                  name="integrationProvider"
                  value="github"
                  checked={integrationProvider === 'github'}
                  onChange={() => setIntegrationProvider('github')}
                />
                GitHub
              </label>
              <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
                <input
                  type="radio"
                  name="integrationProvider"
                  value="bamboo"
                  checked={integrationProvider === 'bamboo'}
                  onChange={() => setIntegrationProvider('bamboo')}
                />
                Bamboo
              </label>
            </div>
            <p className="text-[var(--body-sm)] text-[var(--muted-foreground)]">
              Need to update the suite mapping?{' '}
              <a
                href={plansAndWorkflowsHref}
                className="font-semibold text-[var(--primary)] hover:underline"
              >
                {configureLinkLabel}
              </a>
              .
            </p>
          </div>

          {integrationProvider === 'github' ? (
            <>
              <div className="space-y-1">
                <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
                  Branch
                </label>
                <Input
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="master"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
                  Commit (optional)
                </label>
                <Input
                  value={commit}
                  onChange={(e) => setCommit(e.target.value)}
                  placeholder="abc123def"
                />
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
                  Bamboo Plan
                </label>
                <Select
                  value={testSuiteBambooPlanId ? String(testSuiteBambooPlanId) : ''}
                  onValueChange={(v) => setTestSuiteBambooPlanId(v ? Number(v) : undefined)}
                >
                  <SelectTrigger className="w-full h-9 bg-[var(--card)]">
                    <SelectValue placeholder="Select bamboo plan…" />
                  </SelectTrigger>
                  <SelectContent>
                    {bambooPlans.map((plan) => (
                      <SelectItem key={plan.id} value={String(plan.id)}>
                        {plan.name} ({plan.planKey})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {bambooPlans.length === 0 && (
                  <p className="text-[var(--body-sm)] text-[var(--destructive)]">
                    No Bamboo plans configured for this test suite.{' '}
                    <a href={plansAndWorkflowsHref} className="font-semibold underline">
                      Add one
                    </a>{' '}
                    to create an automated run.
                  </p>
                )}
              </div>
              <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-[var(--body-sm)] text-[var(--body)]">
                <p>
                  <span className="font-semibold text-[var(--ink)]">Bamboo Plan URL:</span>{' '}
                  {selectedSuite?.bambooPlanUrl ? (
                    <a
                      href={selectedSuite.bambooPlanUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--primary)] hover:underline"
                    >
                      {selectedSuite.bambooPlanUrl}
                    </a>
                  ) : (
                    <span className="text-[var(--muted)]">Not configured for this suite</span>
                  )}
                </p>
                <p className="mt-1">
                  <span className="font-semibold text-[var(--ink)]">Bamboo Build URL:</span>{' '}
                  {selectedSuite?.bambooBuildUrl ? (
                    <a
                      href={selectedSuite.bambooBuildUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--primary)] hover:underline"
                    >
                      {selectedSuite.bambooBuildUrl}
                    </a>
                  ) : (
                    <span className="text-[var(--muted)]">Not configured for this suite</span>
                  )}
                </p>
              </div>
            </>
          )}
          {integrationProvider === 'github' && (
            <div className="space-y-1">
              <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
                Workflow
              </label>
              <Select
                value={testSuiteWorkflowId ? String(testSuiteWorkflowId) : ''}
                onValueChange={(v) => setTestSuiteWorkflowId(v ? Number(v) : undefined)}
              >
                <SelectTrigger className="w-full h-9 bg-[var(--card)]">
                  <SelectValue placeholder="Select workflow…" />
                </SelectTrigger>
                <SelectContent>
                  {workflows.map((workflow) => (
                    <SelectItem key={workflow.id} value={String(workflow.id)}>
                      {workflow.name} ({workflow.workflowFile})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {workflows.length === 0 && (
                <p className="text-[var(--body-sm)] text-[var(--destructive)]">
                  No GitHub workflows configured for this test suite.{' '}
                  <a href={plansAndWorkflowsHref} className="font-semibold underline">
                    Add one
                  </a>{' '}
                  to create an automated run.
                </p>
              )}
            </div>
          )}
        </>
      )}

      {scopeType === 'explicit' && (
        <div className="space-y-1">
          <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
            Test Cases <span className="text-[var(--destructive)]">*</span>
          </label>
          <TestCaseSelector
            folders={suiteFolders}
            testCases={suiteTestCases}
            selected={selectedIds}
            onChange={setSelectedIds}
          />
        </div>
      )}

      {error && (
        <p className="text-sm text-[var(--destructive)]">{error}</p>
      )}

      {submitBlockedReason && (
        <p
          className="text-[var(--body-sm)] text-[var(--muted-foreground)]"
          data-testid="test-run-form-blocked-reason"
        >
          {submitBlockedReason}
        </p>
      )}

      <div className="flex gap-3 pt-2">
        <Button
          type="submit"
          disabled={saving || submitBlockedReason !== null}
          title={submitBlockedReason ?? undefined}
          data-testid="test-run-form-submit"
        >
          {saving ? 'Creating…' : 'Create Test Run'}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push(`/projects/${projectId}/test-runs`)}
          data-testid="test-run-form-cancel"
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
