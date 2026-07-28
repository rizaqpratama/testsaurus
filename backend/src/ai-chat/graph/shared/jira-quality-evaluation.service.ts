import { Injectable, Logger } from '@nestjs/common';
import { JiraService } from '../../../jira/jira.service';
import { LlmChatModelFactory } from '../../../llm-model-cards/llm-chat-model.factory';
import { LlmModelCardsService } from '../../../llm-model-cards/llm-model-cards.service';
import type { JiraQualityResult, JiraReadiness, GenerationMode, CanGenerateFlags } from '@testsaurus/shared';
import {
  EVALUATION_PROMPT,
  applyHardRules,
  extractBreakdown,
  normalizeReadiness,
  rubricScore,
} from './jira-quality-rubric';

export interface JiraQualityEvaluationInput {
  parent: {
    id: string;
    summary: string;
    acceptanceCriteria: string | null;
    url: string;
  };
  subTasks: Array<{
    id: string;
    summary: string;
    acceptanceCriteria: string | null;
  }>;
}

@Injectable()
export class JiraQualityEvaluationService {
  private readonly logger = new Logger(JiraQualityEvaluationService.name);

  constructor(
    private readonly jiraService: JiraService,
    private readonly llmModelCards: LlmModelCardsService,
    private readonly llmFactory: LlmChatModelFactory,
  ) {}

  evaluateHeuristic(
    parent: { id: string; summary: string; acceptanceCriteria: string | null; url?: string },
    subTasks: Array<{ acceptanceCriteria: string | null; id?: string; summary?: string }>,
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
        readiness: 'NOT_READY',
        generationMode: 'BLOCKED',
        score: { total: 0, max: 31, breakdown: {} },
        summary: `Ticket ${parent.id} has no acceptance criteria anywhere.`,
        canGenerate: { happyPath: false, negativeCases: false, permissionCases: false, edgeCases: false, apiCases: false, uiCases: false, integrationCases: false, regressionCases: false },
        missingInformation: [{ category: 'acceptance_criteria', issue: 'No AC found', impact: 'Cannot generate test cases' }],
        ambiguousStatements: [],
        riskFlags: ['no_acceptance_criteria'],
        recommendedClarifyingQuestions: questions,
        suggestedImprovedAcceptanceCriteria: [],
        testGenerationGuidance: { recommendedMode: 'BLOCKED', instruction: 'Add acceptance criteria before generating.' },
        ticketId: parent.id,
        ticketUrl: '',
      };
    }

    if (!hasParentAc || summaryLength < 12) {
      return {
        readiness: 'PARTIAL_GENERATION_ONLY',
        generationMode: 'HAPPY_PATH_ONLY',
        score: { total: 16, max: 31, breakdown: { acceptanceCriteriaTestability: 2 } },
        summary: `Ticket ${parent.id} has limited AC. Happy-path only.`,
        canGenerate: { happyPath: true, negativeCases: false, permissionCases: false, edgeCases: false, apiCases: false, uiCases: false, integrationCases: false, regressionCases: false },
        missingInformation: [],
        ambiguousStatements: [],
        riskFlags: [],
        recommendedClarifyingQuestions: questions,
        suggestedImprovedAcceptanceCriteria: [],
        testGenerationGuidance: { recommendedMode: 'HAPPY_PATH_ONLY', instruction: 'Generate happy-path tests only.' },
        ticketId: parent.id,
        ticketUrl: '',
      };
    }

    return {
      readiness: 'READY_FOR_TEST_GENERATION',
      generationMode: 'FULL',
      score: { total: 25, max: 31, breakdown: { acceptanceCriteriaTestability: 3 } },
      summary: `Ticket ${parent.id} has sufficient AC for full generation.`,
      canGenerate: { happyPath: true, negativeCases: true, permissionCases: true, edgeCases: true, apiCases: true, uiCases: true, integrationCases: true, regressionCases: true },
      missingInformation: [],
      ambiguousStatements: [],
      riskFlags: [],
      recommendedClarifyingQuestions: questions,
      suggestedImprovedAcceptanceCriteria: [],
      testGenerationGuidance: { recommendedMode: 'FULL', instruction: 'Generate full test suite.' },
      ticketId: parent.id,
      ticketUrl: '',
    };
  }

  async evaluateWithLlm(
    parent: { id: string; summary: string; acceptanceCriteria: string | null; url: string },
    subTasks: Array<{ id: string; summary: string; acceptanceCriteria: string | null }>,
    session: { projectId: number; userId: number },
  ): Promise<JiraQualityResult> {
    const combinedACText = [
      parent.acceptanceCriteria ? `[Parent: ${parent.id}]\n${parent.acceptanceCriteria}` : `[Parent: ${parent.id}] No acceptance criteria.`,
      ...subTasks.map((st) =>
        st.acceptanceCriteria ? `[Sub-task: ${st.id}]\n${st.acceptanceCriteria}` : `[Sub-task: ${st.id}] No acceptance criteria.`,
      ),
    ].join('\n\n');

    if (!combinedACText.trim() || combinedACText === `[Parent: ${parent.id}] No acceptance criteria.`) {
      return this.evaluateHeuristic(parent, subTasks);
    }

    if (!(await this.llmModelCards.isChatLlmAvailable())) {
      return this.evaluateHeuristic(parent, subTasks);
    }

    const resolved = await this.llmModelCards.resolveForChat(
      { projectId: session.projectId } as any,
      session.userId,
    );
    const llm = resolved.useFallbackGemini
      ? this.llmFactory.createFallbackGemini()
      : this.llmFactory.createChatModel(resolved.card!, session.userId);

    let llmResponse: any;
    try {
      const prompt = EVALUATION_PROMPT.replace('{combinedACText}', combinedACText);
      llmResponse = await llm.invoke(prompt, { callbacks: [] });
    } catch (err: any) {
      this.logger.warn(`LLM Jira quality evaluation failed: ${err.message}`);
      return this.evaluateHeuristic(parent, subTasks);
    }

    let evaluation: any;
    try {
      const rawContent = typeof llmResponse.content === 'string'
        ? llmResponse.content
        : JSON.stringify(llmResponse.content);
      const cleaned = rawContent.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      evaluation = JSON.parse(cleaned);
    } catch {
      this.logger.warn('Failed to parse LLM Jira quality evaluation response');
      return this.evaluateHeuristic(parent, subTasks);
    }

    // Always go through the shared extractor so the LLM can emit any historical
    // shape (score.breakdown.<camelCase> | flat snake_case | flat camelCase) and we
    // still get a fully populated camelCase breakdown. This is the fix for the
    // "review says ready but score is 0/31 NOT_READY" bug, where the LLM returned
    // camelCase keys and the legacy parser only inspected snake_case → all zeros.
    const rawBreakdown = extractBreakdown(evaluation);

    const llmReadiness = normalizeReadiness(evaluation?.readiness ?? evaluation?.overall_readiness);
    const fallbackCanGenerate = evaluation?.canGenerate ?? {
      happyPath: true,
      negativeCases: rawBreakdown.negativeBehavior >= 2,
      permissionCases: rawBreakdown.actorRoleClarity >= 2,
      edgeCases: rawBreakdown.dataFieldRules >= 2,
      apiCases: rawBreakdown.uiApiContract >= 2,
      uiCases: rawBreakdown.uiApiContract >= 2,
      integrationCases: rawBreakdown.sideEffectsObservability >= 2,
      regressionCases: rawBreakdown.workflowStateRules >= 2,
    };

    const normalizedEvaluation = {
      ...evaluation,
      readiness: llmReadiness,
      summary: evaluation?.summary ?? evaluation?.comment ?? '',
      canGenerate: fallbackCanGenerate,
      missingInformation: evaluation?.missingInformation ?? [],
      ambiguousStatements: evaluation?.ambiguousStatements ?? [],
      riskFlags: evaluation?.riskFlags ?? [],
      recommendedClarifyingQuestions: evaluation?.recommendedClarifyingQuestions ?? [],
      suggestedImprovedAcceptanceCriteria: evaluation?.suggestedImprovedAcceptanceCriteria ?? [],
      testGenerationGuidance: evaluation?.testGenerationGuidance ?? {
        recommendedMode: 'FULL' as const,
        instruction: 'Generate test cases from the ticket acceptance criteria and quality findings.',
      },
    };

    const { total, breakdown } = rubricScore(rawBreakdown);
    const acTestabilityScore = rawBreakdown.acceptanceCriteriaTestability ?? 0;

    const canGenerate = normalizedEvaluation.canGenerate ?? {};
    const { readiness, generationMode } = applyHardRules(
      normalizedEvaluation.readiness,
      acTestabilityScore,
      total,
      canGenerate,
    );

    const subTaskSummaries = subTasks.map((st) => ({
      key: st.id,
      summary: st.summary,
      ac: st.acceptanceCriteria,
    }));

    return {
      readiness,
      generationMode,
      score: { total, max: 31, breakdown },
      summary: normalizedEvaluation.summary ?? '',
      canGenerate: canGenerate as CanGenerateFlags,
      missingInformation: normalizedEvaluation.missingInformation ?? [],
      ambiguousStatements: normalizedEvaluation.ambiguousStatements ?? [],
      riskFlags: normalizedEvaluation.riskFlags ?? [],
      recommendedClarifyingQuestions: normalizedEvaluation.recommendedClarifyingQuestions ?? [],
      suggestedImprovedAcceptanceCriteria: normalizedEvaluation.suggestedImprovedAcceptanceCriteria ?? [],
      testGenerationGuidance: normalizedEvaluation.testGenerationGuidance ?? { recommendedMode: generationMode, instruction: '' },
      ticketId: parent.id,
      ticketUrl: parent.url,
      subTaskSummaries,
    };
  }
}