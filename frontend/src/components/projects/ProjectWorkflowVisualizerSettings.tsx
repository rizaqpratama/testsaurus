'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { WorkflowType } from '@/types';
import { workflowsApi, type WorkflowGraphDetail, type WorkflowGraphSummary } from '@/lib/api/workflows';
import Button from '@/components/ui/Button';

const WORKFLOW_TYPES: WorkflowType[] = ['test_case_generation', 'jira_generation', 'coverage_analysis', 'automation_task'];

function formatJson(value: unknown) {
  return JSON.stringify(value, null, 2);
}

export default function ProjectWorkflowVisualizerSettings() {
  const [loadingGraphs, setLoadingGraphs] = useState(true);
  const [graphSummaries, setGraphSummaries] = useState<WorkflowGraphSummary[]>([]);
  const [selectedWorkflowType, setSelectedWorkflowType] = useState<WorkflowType>('test_case_generation');
  const [graphDetail, setGraphDetail] = useState<WorkflowGraphDetail | null>(null);
  const [graphError, setGraphError] = useState<string | null>(null);

  const [runIdInput, setRunIdInput] = useState('');
  const [loadingRun, setLoadingRun] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runMetadata, setRunMetadata] = useState<{ run: unknown; events: unknown[]; nodeExecutions: unknown[] } | null>(null);

  useEffect(() => {
    workflowsApi
      .listGraphs()
      .then((res) => {
        const list = res.data;
        setGraphSummaries(list);
        if (list.length > 0) setSelectedWorkflowType(list[0].workflowType);
      })
      .catch((e: unknown) => setGraphError(e instanceof Error ? e.message : 'Failed to load workflow graphs.'))
      .finally(() => setLoadingGraphs(false));
  }, []);

  useEffect(() => {
    setGraphError(null);
    workflowsApi
      .getGraph(selectedWorkflowType)
      .then((res) => setGraphDetail(res.data))
      .catch((e: unknown) => {
        setGraphDetail(null);
        setGraphError(e instanceof Error ? e.message : 'Failed to load workflow graph detail.');
      });
  }, [selectedWorkflowType]);

  const selectedSummary = useMemo(
    () => graphSummaries.find((item) => item.workflowType === selectedWorkflowType),
    [graphSummaries, selectedWorkflowType],
  );

  async function inspectRun() {
    const runId = Number(runIdInput);
    if (!Number.isInteger(runId) || runId <= 0) {
      setRunError('Run ID must be a positive integer.');
      return;
    }
    setLoadingRun(true);
    setRunError(null);
    setRunMetadata(null);
    try {
      const res = await workflowsApi.getRunReplayMetadata(runId);
      setRunMetadata(res.data);
    } catch (e: unknown) {
      setRunError(e instanceof Error ? e.message : 'Failed to load run replay metadata.');
    } finally {
      setLoadingRun(false);
    }
  }

  const workflowOptions = graphSummaries.length > 0 ? graphSummaries.map((g) => g.workflowType) : WORKFLOW_TYPES;

  return (
    <div className="space-y-8">
      <section className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
        <div className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)] p-6">
          <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.2] text-[var(--ink)]">Workflow Graph Visualizer</h2>
          <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
            Inspect workflow nodes, edges, prompt bindings, and replay metadata from workflow runs.
          </p>
        </div>

        <div className="space-y-6 p-6">
          <div className="grid gap-4 md:grid-cols-[280px_1fr]">
            <div>
              <label className="mb-2 block text-[var(--title-sm)] font-semibold text-[var(--ink)]" htmlFor="workflow-type">
                Workflow Type
              </label>
              <select
                id="workflow-type"
                value={selectedWorkflowType}
                onChange={(e) => setSelectedWorkflowType(e.target.value as WorkflowType)}
                className="h-[44px] w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 text-[var(--body-md)] text-[var(--ink)] outline-none focus:border-[var(--hairline-strong)]"
              >
                {workflowOptions.map((workflowType) => (
                  <option key={workflowType} value={workflowType}>
                    {workflowType}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas)] p-3">
                <div className="text-[var(--caption)] text-[var(--muted)]">Risk Level</div>
                <div className="mt-1 font-mono text-[var(--body-sm)] text-[var(--ink)]">{selectedSummary?.riskLevel ?? '-'}</div>
              </div>
              <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas)] p-3">
                <div className="text-[var(--caption)] text-[var(--muted)]">Version Label</div>
                <div className="mt-1 font-mono text-[var(--body-sm)] text-[var(--ink)]">{selectedSummary?.versionLabel ?? '-'}</div>
              </div>
            </div>
          </div>

          {loadingGraphs && <p className="text-[var(--body)]">Loading workflow graph metadata...</p>}
          {graphError && <div className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">{graphError}</div>}

          {graphDetail && (
            <div className="grid gap-4 lg:grid-cols-3">
              <article className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas)] p-4">
                <h3 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Nodes ({graphDetail.nodes.length})</h3>
                <pre className="mt-3 max-h-[320px] overflow-auto rounded-[var(--rounded-sm)] bg-[var(--surface-card)] p-3 text-[12px] text-[var(--body)]">
                  {formatJson(graphDetail.nodes)}
                </pre>
              </article>
              <article className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas)] p-4">
                <h3 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Edges ({graphDetail.edges.length})</h3>
                <pre className="mt-3 max-h-[320px] overflow-auto rounded-[var(--rounded-sm)] bg-[var(--surface-card)] p-3 text-[12px] text-[var(--body)]">
                  {formatJson(graphDetail.edges)}
                </pre>
              </article>
              <article className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas)] p-4">
                <h3 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Prompt Bindings ({graphDetail.bindings.length})</h3>
                <pre className="mt-3 max-h-[320px] overflow-auto rounded-[var(--rounded-sm)] bg-[var(--surface-card)] p-3 text-[12px] text-[var(--body)]">
                  {formatJson(graphDetail.bindings)}
                </pre>
              </article>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.2] text-[var(--ink)]">Run Inspector</h2>
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Inspect run header, timeline events, and node input/output snapshots by run ID.
        </p>

        <div className="mt-5 flex flex-col gap-3 md:flex-row">
          <input
            value={runIdInput}
            onChange={(e) => setRunIdInput(e.target.value)}
            placeholder="Enter workflow run ID (e.g. 128)"
            className="h-[44px] flex-1 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none focus:border-[var(--hairline-strong)]"
          />
          <Button type="button" variant="cta" disabled={loadingRun} onClick={inspectRun}>
            {loadingRun ? 'Loading...' : 'Inspect Run'}
          </Button>
        </div>

        {runError && <div className="mt-4 rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">{runError}</div>}

        {runMetadata && (
          <div className="mt-5 grid gap-4 lg:grid-cols-3">
            <article className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas)] p-4">
              <h3 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Run</h3>
              <pre className="mt-3 max-h-[320px] overflow-auto rounded-[var(--rounded-sm)] bg-[var(--surface-card)] p-3 text-[12px] text-[var(--body)]">
                {formatJson(runMetadata.run)}
              </pre>
            </article>
            <article className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas)] p-4">
              <h3 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Events ({runMetadata.events.length})</h3>
              <pre className="mt-3 max-h-[320px] overflow-auto rounded-[var(--rounded-sm)] bg-[var(--surface-card)] p-3 text-[12px] text-[var(--body)]">
                {formatJson(runMetadata.events)}
              </pre>
            </article>
            <article className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas)] p-4">
              <h3 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Node Executions ({runMetadata.nodeExecutions.length})</h3>
              <pre className="mt-3 max-h-[320px] overflow-auto rounded-[var(--rounded-sm)] bg-[var(--surface-card)] p-3 text-[12px] text-[var(--body)]">
                {formatJson(runMetadata.nodeExecutions)}
              </pre>
            </article>
          </div>
        )}

        <p className="mt-5 text-[var(--caption)] text-[var(--muted)]">
          Prompt template editing is managed in Prompt Templates. Deep-link target: <Link className="text-[var(--ink)] underline underline-offset-2" href="/settings">Workspace settings</Link>.
        </p>
      </section>
    </div>
  );
}
