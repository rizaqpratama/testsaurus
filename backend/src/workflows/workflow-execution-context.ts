import { ResolvedPromptSnapshot, WorkflowRunEvent } from './types/workflow.types';

export interface WorkflowEventInput {
  type: WorkflowRunEvent['type'];
  nodeKey?: string;
  payload: Record<string, unknown>;
}

export interface PersistNodeExecutionInput {
  nodeKey: string;
  promptTemplateKey: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  startedAt: number;
  outcome?: 'completed' | 'failed';
}

export interface WorkflowExecutionContext<TInput = Record<string, unknown>> {
  runId: number;
  projectId: number;
  actorUserId: number;
  entrypoint: string;
  input: TInput;
  promptSnapshot: ResolvedPromptSnapshot[];
  emitEvent: (event: WorkflowEventInput) => Promise<void>;
  persistNodeExecution: (entry: PersistNodeExecutionInput) => Promise<void>;
}

