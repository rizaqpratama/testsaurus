import { WorkflowExecutionContext } from './workflow-execution-context';
import { WorkflowType } from './types/workflow.types';

export interface WorkflowHandler<TInput = Record<string, unknown>, TOutput = Record<string, unknown>> {
  type: WorkflowType;
  execute(ctx: WorkflowExecutionContext<TInput>): Promise<TOutput>;
}

