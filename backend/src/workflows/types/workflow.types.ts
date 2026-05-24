export type WorkflowType = 'test_case_generation' | 'jira_generation' | 'coverage_analysis' | 'automation_task';

export type WorkflowEntrypoint = 'chat' | `page:${string}`;

export type RiskLevel = 'safe' | 'risky' | 'side_effect';

export type WorkflowExecutionMode = 'sync' | 'stream';

export interface WorkflowRunRequest<TInput = unknown> {
  workflowType: WorkflowType;
  entrypoint: WorkflowEntrypoint;
  input: TInput;
  actorUserId: number;
  projectId: number;
  idempotencyKey?: string;
  sessionId?: number;
}

export interface WorkflowRunResult<TResult = unknown> {
  runId: number;
  workflowType: WorkflowType;
  status: 'completed' | 'failed' | 'running';
  result?: TResult;
  error?: string;
  promptSnapshot?: ResolvedPromptSnapshot[];
}

export interface WorkflowRunEvent {
  type: 'status' | 'node_start' | 'node_end' | 'guardrail' | 'result' | 'error';
  runId: number;
  nodeKey?: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export interface ResolvedPromptSnapshot {
  nodeKey: string;
  templateKey: string;
  promptVersionLabel: string;
  resolvedText: string;
}

export type IntentType =
  | 'assistant_help'
  | 'test_case_generation'
  | 'jira_generation'
  | 'coverage_analysis'
  | 'automation_task';

export interface IntentDecision {
  intent: IntentType;
  mode: 'simple' | 'workflow';
  confidence: number;
  riskLevel: RiskLevel;
  switchType: 'stay' | 'auto_switch' | 'confirm';
  reason: string;
}
