import { BadRequestException, Injectable } from '@nestjs/common';
import { AiGenerationService } from '../../ai-generation/ai-generation.service';
import { JiraService } from '../../jira/jira.service';
import { WorkflowExecutionContext } from '../workflow-execution-context';
import { WorkflowHandler } from '../workflow-handler.interface';
import { buildJiraGenerationGraph, JiraQualityResult } from '../graphs/jira-generation.graph';

@Injectable()
export class JiraGenerationWorkflowHandler implements WorkflowHandler<Record<string, unknown>, Record<string, unknown>> {
  readonly type = 'jira_generation' as const;

  constructor(
    private readonly aiGeneration: AiGenerationService,
    private readonly jiraService: JiraService,
  ) {}

  async execute(ctx: WorkflowExecutionContext<Record<string, unknown>>): Promise<Record<string, unknown>> {
    const input = ctx.input;
    const ticketId = String(input.ticketId ?? '');
    const jiraCreds = (typeof input.jiraCreds === 'object' && input.jiraCreds !== null)
      ? (input.jiraCreds as { token: string; baseUrl: string; userEmail?: string })
      : undefined;
    const fetched = await this.jiraService.getTicketWithSubtasks(ticketId, jiraCreds);
    const quality = this.evaluateJiraGenerationQuality(fetched.parent, fetched.subTasks);
    await ctx.emitEvent({
      type: 'guardrail',
      payload: {
        gate: 'jira_quality',
        action: quality.readiness === 'NOT_READY' || quality.generationMode === 'BLOCKED' ? 'block' : 'allow',
        reason: `Jira quality readiness=${quality.readiness} mode=${quality.generationMode}`,
        details: quality,
      },
    });

    if (quality.readiness === 'NOT_READY' || quality.generationMode === 'BLOCKED') {
      const questions = quality.recommendedClarifyingQuestions.length
        ? ` Clarifying questions: ${quality.recommendedClarifyingQuestions.join(' | ')}`
        : '';
      throw new BadRequestException(`Jira quality gate blocked generation for ${input.ticketId}.${questions}`);
    }

    const startedAt = Date.now();
    const graph = buildJiraGenerationGraph({
      fetchTicket: async () => fetched,
      evaluateQuality: (ticket, subTasks) => this.evaluateJiraGenerationQuality(ticket, subTasks),
      generateFromJira: (graphInput) => this.aiGeneration.generateFromJira({
        projectId: ctx.projectId,
        userId: ctx.actorUserId,
        ticketId: graphInput.ticketId,
        profileId: graphInput.profileId,
        modelCardId: graphInput.modelCardId,
        jiraCreds: graphInput.jiraCreds,
      }),
    });
    const graphResult = await graph.invoke({
      input: {
        ticketId,
        profileId: typeof input.profileId === 'number' ? input.profileId : undefined,
        modelCardId: typeof input.modelCardId === 'number' ? input.modelCardId : undefined,
        jiraCreds,
      },
    });
    const output = (graphResult as any).output as Record<string, unknown>;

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

  private evaluateJiraGenerationQuality(
    parent: { id: string; summary: string; acceptanceCriteria: string | null },
    subTasks: Array<{ acceptanceCriteria: string | null }>,
  ): JiraQualityResult {
    const parentAc = (parent.acceptanceCriteria ?? '').trim();
    const hasParentAc = parentAc.length > 0;
    const subTaskAcCount = subTasks.filter((st) => (st.acceptanceCriteria ?? '').trim().length > 0).length;
    const summaryLength = (parent.summary ?? '').trim().length;

    const questions: string[] = [];
    if (!hasParentAc) {
      questions.push('Add explicit acceptance criteria to the parent ticket.');
    }
    if (summaryLength < 12) {
      questions.push('Provide a clearer ticket summary with expected behavior.');
    }
    if (subTasks.length > 0 && subTaskAcCount === 0) {
      questions.push('Add acceptance criteria to at least one sub-task or consolidate into the parent AC.');
    }

    if (!hasParentAc && subTaskAcCount === 0) {
      return {
        ticketId: parent.id,
        readiness: 'NOT_READY',
        generationMode: 'BLOCKED',
        recommendedClarifyingQuestions: questions,
      };
    }

    if (!hasParentAc || summaryLength < 12) {
      return {
        ticketId: parent.id,
        readiness: 'PARTIAL_GENERATION_ONLY',
        generationMode: 'HAPPY_PATH_ONLY',
        recommendedClarifyingQuestions: questions,
      };
    }

    return {
      ticketId: parent.id,
      readiness: 'READY_FOR_TEST_GENERATION',
      generationMode: 'FULL',
      recommendedClarifyingQuestions: questions,
    };
  }
}
