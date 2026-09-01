import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BackendClient } from '../client';
import { ok, err } from '../utils';

/** Matches backend `UpdateTestRunDto.status`. */
const testRunStatuses = [
  'not_started',
  'in_progress',
  'completed',
  'created',
  'pending',
  'running',
  'ingesting',
  'partial',
  'timed_out',
  'failed',
] as const;

export function registerTestRunTools(server: McpServer, client: BackendClient): void {
  server.tool(
    'list_test_runs',
    'List all test runs for a project, with their status and summary.',
    {
      projectId: z.number().int().positive().describe('The numeric project ID'),
    },
    async ({ projectId }) => {
      try {
        const runs = await client.get(`/projects/${projectId}/test-runs`);
        return ok(runs);
      } catch (e) {
        return err(e);
      }
    },
  );

  server.tool(
    'get_test_run',
    'Get full detail for a test run, including all its items, their execution statuses, notes, and artifacts.',
    {
      testRunId: z.number().int().positive().describe('The numeric test run ID'),
    },
    async ({ testRunId }) => {
      try {
        const run = await client.get(`/test-runs/${testRunId}`);
        return ok(run);
      } catch (e) {
        return err(e);
      }
    },
  );

  server.tool(
    'update_test_run',
    "Update a test run's name, description, or overall status. Status values include manual workflow states (not_started, in_progress, completed) and automated/ingestion states (created, pending, running, ingesting, partial, timed_out, failed).",
    {
      testRunId: z.number().int().positive().describe('The numeric test run ID'),
      name: z.string().optional().describe('New name for the test run'),
      description: z.string().optional().describe('New description'),
      status: z
        .enum(testRunStatuses)
        .optional()
        .describe('New overall status (aligned with backend test run lifecycle)'),
    },
    async ({ testRunId, name, description, status }) => {
      try {
        const body: Record<string, unknown> = {};
        if (name !== undefined) body.name = name;
        if (description !== undefined) body.description = description;
        if (status !== undefined) body.status = status;

        const run = await client.patch(`/test-runs/${testRunId}`, body);
        return ok(run);
      } catch (e) {
        return err(e);
      }
    },
  );

  server.tool(
    'update_test_run_item',
    'Update the execution result for a specific test case item within a test run. Use this to record pass/fail/skip results, add notes, or assign the item to a team member. Result fields (executionStatus, stepStatuses) are rejected for items in an automated test run — those results are reported by the CI pipeline; only notes and assignedTo can be changed there.',
    {
      itemId: z.number().int().positive().describe('The numeric test run item ID'),
      executionStatus: z
        .enum(['not_executed', 'passed', 'failed', 'skipped', 'error', 'other'])
        .optional()
        .describe('Execution outcome for this item'),
      assignedTo: z
        .string()
        .optional()
        .describe('Name or email of the person responsible'),
      notes: z.string().optional().describe('Freeform execution notes or failure description'),
      stepStatuses: z
        .array(
          z.object({
            index: z.number().int().nonnegative().describe('Step index (0-based)'),
            status: z.enum(['not_executed', 'passed', 'failed', 'skipped', 'error', 'other']).describe('Step execution status'),
            outlineRow: z.number().int().optional().describe('Scenario outline row index, if applicable'),
          }),
        )
        .optional()
        .describe('Array of per-step execution statuses'),
    },
    async ({ itemId, executionStatus, assignedTo, notes, stepStatuses }) => {
      try {
        const body: Record<string, unknown> = {};
        if (executionStatus !== undefined) body.executionStatus = executionStatus;
        if (assignedTo !== undefined) body.assignedTo = assignedTo;
        if (notes !== undefined) body.notes = notes;
        if (stepStatuses !== undefined) body.stepStatuses = stepStatuses;

        const item = await client.patch(`/test-run-items/${itemId}`, body);
        return ok(item);
      } catch (e) {
        return err(e);
      }
    },
  );
}
