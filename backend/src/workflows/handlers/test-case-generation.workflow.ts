import { Injectable } from '@nestjs/common';
import { AiGenerationService } from '../../ai-generation/ai-generation.service';
import { WorkflowHandler } from '../workflow-handler.interface';
import { WorkflowExecutionContext } from '../workflow-execution-context';
import { buildTestCaseGenerationGraph } from '../graphs/test-case-generation.graph';

@Injectable()
export class TestCaseGenerationWorkflowHandler implements WorkflowHandler<Record<string, unknown>, Record<string, unknown>> {
  readonly type = 'test_case_generation' as const;

  constructor(private readonly aiGeneration: AiGenerationService) {}

  async execute(ctx: WorkflowExecutionContext<Record<string, unknown>>): Promise<Record<string, unknown>> {
    const input = ctx.input;
    const startedAt = Date.now();
    const graph = buildTestCaseGenerationGraph({
      generateFromAC: (graphInput) => this.aiGeneration.generateFromAC({
        projectId: ctx.projectId,
        userId: ctx.actorUserId,
        acText: graphInput.acText,
        ticketRef: graphInput.ticketRef,
        profileId: graphInput.profileId,
        folderId: graphInput.folderId,
        modelCardId: graphInput.modelCardId,
      }),
    });
    const graphInput = {
      acText: String(input.acText ?? input.prompt ?? ''),
      ticketRef: typeof input.ticketRef === 'string' ? input.ticketRef : undefined,
      profileId: typeof input.profileId === 'number' ? input.profileId : undefined,
      folderId: typeof input.folderId === 'number' ? input.folderId : undefined,
      modelCardId: typeof input.modelCardId === 'number' ? input.modelCardId : undefined,
    };
    const result = await graph.invoke({ input: graphInput });
    const output = (result as any).output as Record<string, unknown>;

    await ctx.persistNodeExecution({
      nodeKey: 'generate',
      promptTemplateKey: 'generation',
      input,
      output,
      startedAt,
      outcome: 'completed',
    });

    return output;
  }
}
