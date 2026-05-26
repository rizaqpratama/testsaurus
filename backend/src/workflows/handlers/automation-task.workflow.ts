import { Injectable } from '@nestjs/common';
import { WorkflowExecutionContext } from '../workflow-execution-context';
import { WorkflowHandler } from '../workflow-handler.interface';

@Injectable()
export class AutomationTaskWorkflowHandler implements WorkflowHandler<Record<string, unknown>, Record<string, unknown>> {
  readonly type = 'automation_task' as const;

  async execute(ctx: WorkflowExecutionContext<Record<string, unknown>>): Promise<Record<string, unknown>> {
    const input = ctx.input;
    const startedAt = Date.now();
    const goal = String(input.goal ?? '');
    const constraints = Array.isArray(input.constraints) ? input.constraints.map((c) => String(c)) : [];
    const output = {
      taskType: 'draft_plan' as const,
      plan: [
        { title: 'Clarify desired outcome', action: `Refine objective: ${goal}`, risk: 'low' as const },
        { title: 'Assess impacted artifacts', action: 'Identify affected test cases, folders, and integrations.', risk: 'medium' as const },
        { title: 'Create execution checklist', action: 'Draft ordered actions and rollback checkpoints for approval.', risk: 'medium' as const },
        { title: 'Await explicit confirmation', action: 'Do not execute side effects until user confirmation is provided.', risk: 'high' as const },
      ],
      requiresConfirmation: true as const,
      safetyNotes: [
        'This workflow is plan-only in M1 and executes no side effects.',
        ...(constraints.length ? [`User constraints: ${constraints.join('; ')}`] : []),
      ],
    };

    await ctx.emitEvent({
      type: 'guardrail',
      payload: {
        gate: 'side_effect_confirmation',
        action: 'confirm_required',
        reason: 'automation_task is side_effect risk profile',
        details: { requiresConfirmation: true },
      },
    });

    await ctx.persistNodeExecution({
      nodeKey: 'run',
      promptTemplateKey: 'core',
      input,
      output,
      startedAt,
      outcome: 'completed',
    });

    return output;
  }
}

