import { Injectable, Logger } from '@nestjs/common';
import { TicketReader } from '../../../intelligence/domain/ticket-reader';
import { LlmChatModelFactory } from '../../../llm-model-cards/llm-chat-model.factory';
import { LlmModelCards } from '../../../intelligence/domain/llm-model-cards';
import type { JiraQualityResult, JiraReadiness, GenerationMode, CanGenerateFlags } from '@testsaurus/shared';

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

const EVALUATION_PROMPT = `You are a QA test design assistant evaluating whether a Jira ticket is ready for automated test case generation.

Your job is NOT to generate test cases yet.
Your job is to inspect the Jira ticket and determine whether the information is sufficient to generate reliable test cases without inventing requirements.

Evaluate the ticket based on these dimensions:

1. Requirement clarity
   - Is the intended behavior clear?
   - Is the problem or user goal understandable?
   - Are vague terms used without explanation?

2. Acceptance criteria testability
   - Are acceptance criteria present?
   - Can each acceptance criterion be converted into test cases?
   - Are preconditions, user actions, and expected results clear?

3. Actor and role clarity
   - Is the user role or system actor clear?
   - Are permission rules mentioned when relevant?

4. Scope boundary
   - Is the affected module/page/API/process clear?
   - Are in-scope and out-of-scope items clear?
   - Is it clear whether existing behavior/data is affected?

5. Data and field rules
   - Are required fields, optional fields, validation rules, formats, limits, and allowed values defined?

6. Positive behavior
   - Is the success path clear enough to generate happy-path test cases?

7. Negative behavior
   - Are validation failures, permission errors, invalid inputs, empty states, duplicate cases, or error messages defined?

8. Workflow and state rules
   - Are entity statuses, state transitions, and preconditions clear?

9. UI/API contract
   - For UI changes: are page behavior, component behavior, messages, loading/error/empty states clear?
   - For API changes: are endpoints, request/response payloads, status codes, and error codes clear?

10. Dependencies and configuration
    - Are feature flags, environment dependencies, external services, migrations, or background jobs mentioned?

11. Test data readiness
    - Is the required test data clear?
    - Can QA create or identify the required data?

12. Side effects and observability
    - Are logs, audit trails, emitted events, notifications, database updates, or integration side effects mentioned when relevant?

Important rules:
- Do not assume missing requirements.
- Do not invent business rules.
- If information is missing, mark it as missing.
- If the ticket is partially usable, identify which types of test cases can still be generated.
- If acceptance criteria are missing or not testable, the maximum readiness is PARTIAL_GENERATION_ONLY.
- If the intended behavior is unclear, the readiness must be NOT_READY.
- Be strict but practical.

Return ONLY valid JSON with exactly this shape, no markdown fences, no explanation outside the JSON.
Score each dimension below on a 0-3 integer scale (0 = missing, 1 = unclear, 2 = partial, 3 = clear/testable) using EXACTLY these camelCase keys:

{
  "readiness": "READY_FOR_TEST_GENERATION" | "PARTIAL_GENERATION_ONLY" | "NOT_READY",
  "score": {
    "breakdown": {
      "requirementClarity": 0-3,
      "acceptanceCriteriaTestability": 0-3,
      "actorRoleClarity": 0-3,
      "scopeBoundary": 0-3,
      "dataFieldRules": 0-3,
      "positiveBehavior": 0-3,
      "negativeBehavior": 0-3,
      "workflowStateRules": 0-3,
      "uiApiContract": 0-3,
      "dependenciesConfig": 0-3,
      "testDataReadiness": 0-3,
      "sideEffectsObservability": 0-3
    }
  },
  "summary": string,
  "canGenerate": {
    "happyPath": boolean,
    "negativeCases": boolean,
    "permissionCases": boolean,
    "edgeCases": boolean,
    "apiCases": boolean,
    "uiCases": boolean,
    "integrationCases": boolean,
    "regressionCases": boolean
  },
  "missingInformation": [{ "category": string, "issue": string, "impact": string }],
  "ambiguousStatements": [{ "text": string, "reason": string }],
  "riskFlags": string[],
  "recommendedClarifyingQuestions": string[],
  "suggestedImprovedAcceptanceCriteria": string[],
  "testGenerationGuidance": { "recommendedMode": "FULL" | "HAPPY_PATH_ONLY" | "SKELETON_ONLY" | "BLOCKED", "instruction": string }
}

TICKET_AC_TEXT:
{combinedACText}`;

const RUBRIC_MAX: Record<string, number> = {
  requirementClarity: 3,
  acceptanceCriteriaTestability: 4,
  actorRoleClarity: 2,
  scopeBoundary: 3,
  dataFieldRules: 3,
  positiveBehavior: 2,
  negativeBehavior: 3,
  workflowStateRules: 3,
  uiApiContract: 3,
  dependenciesConfig: 2,
  testDataReadiness: 2,
  sideEffectsObservability: 1,
};

function applyHardRules(
  llmReadiness: string,
  acTestabilityScore: number,
  total: number,
  canGenerate: Record<string, boolean>,
): { readiness: JiraReadiness; generationMode: GenerationMode } {
  if (acTestabilityScore <= 1) {
    return { readiness: 'NOT_READY', generationMode: 'BLOCKED' };
  }

  let readiness: JiraReadiness;
  if (acTestabilityScore === 2) readiness = 'PARTIAL_GENERATION_ONLY';
  else if (total >= 25) readiness = 'READY_FOR_TEST_GENERATION';
  else if (total >= 16) readiness = 'PARTIAL_GENERATION_ONLY';
  else readiness = 'NOT_READY';

  let generationMode: GenerationMode;
  if (readiness === 'READY_FOR_TEST_GENERATION') {
    generationMode = 'FULL';
  } else if (readiness === 'PARTIAL_GENERATION_ONLY') {
    if (canGenerate.happyPath) generationMode = 'HAPPY_PATH_ONLY';
    else generationMode = 'SKELETON_ONLY';
  } else {
    generationMode = 'BLOCKED';
  }

  return { readiness, generationMode };
}

@Injectable()
export class JiraQualityEvaluationService {
  private readonly logger = new Logger(JiraQualityEvaluationService.name);

  constructor(
    private readonly jiraService: TicketReader,
    private readonly llmModelCards: LlmModelCards,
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
      ? this.llmFactory.createFallbackGemini({ reasoningEffort: 'medium' })
      : this.llmFactory.createChatModel(resolved.card!, session.userId, { reasoningEffort: 'medium' });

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

    const normalizeReadiness = (value: unknown): JiraReadiness => {
      const v = String(value ?? '').trim().toUpperCase();
      if (!v) return 'NOT_READY';
      if (v.includes('READY_FOR_TEST_GENERATION') || v === 'READY' || v.includes('READY')) return 'READY_FOR_TEST_GENERATION';
      if (v.includes('PARTIAL_GENERATION_ONLY') || v === 'PARTIAL' || v.includes('PARTIAL')) return 'PARTIAL_GENERATION_ONLY';
      return 'NOT_READY';
    };

    const mapLevel = (value: unknown): number => {
      if (typeof value === 'number') return Math.min(3, Math.max(0, value));
      const v = String(value ?? '').toUpperCase();
      if (!v.trim()) return 0;
      if (v === 'CLEAR' || v === 'TESTABLE') return 3;
      if (v === 'PARTIAL') return 2;
      if (v === 'UNCLEAR' || v === 'NOT_TESTABLE' || v === 'MISSING') return 1;
      if (/^(YES|TRUE)\b/.test(v) || v.includes('CLEAR') || v.includes('TESTABLE')) return 3;
      if (v.includes('PARTIAL')) return 2;
      if (/^(NO|FALSE)\b/.test(v) || v.includes('UNCLEAR') || v.includes('MISSING') || v.includes('NOT TESTABLE')) return 1;
      return 0;
    };

    if (!evaluation?.score?.breakdown) {
      const legacyBreakdown = {
        requirementClarity: mapLevel(evaluation?.requirement_clarity),
        acceptanceCriteriaTestability: mapLevel(evaluation?.acceptance_criteria_testability),
        actorRoleClarity: mapLevel(evaluation?.actor_and_role_clarity),
        scopeBoundary: mapLevel(evaluation?.scope_boundary),
        dataFieldRules: mapLevel(evaluation?.data_and_field_rules),
        positiveBehavior: mapLevel(evaluation?.positive_behavior),
        negativeBehavior: mapLevel(evaluation?.negative_behavior),
        workflowStateRules: mapLevel(evaluation?.workflow_and_state_rules),
        uiApiContract: mapLevel(evaluation?.ui_api_contract),
        dependenciesConfig: mapLevel(evaluation?.dependencies_and_configuration),
        testDataReadiness: mapLevel(evaluation?.test_data_readiness),
        sideEffectsObservability: mapLevel(evaluation?.side_effects_and_observability),
      };
      const llmReadiness = normalizeReadiness(evaluation?.readiness ?? evaluation?.overall_readiness);
      evaluation = {
        ...evaluation,
        readiness: llmReadiness,
        score: { breakdown: legacyBreakdown },
        summary: evaluation?.summary ?? evaluation?.comment ?? '',
        canGenerate: evaluation?.canGenerate ?? {
          happyPath: true,
          negativeCases: legacyBreakdown.negativeBehavior >= 2,
          permissionCases: legacyBreakdown.actorRoleClarity >= 2,
          edgeCases: legacyBreakdown.dataFieldRules >= 2,
          apiCases: legacyBreakdown.uiApiContract >= 2,
          uiCases: legacyBreakdown.uiApiContract >= 2,
          integrationCases: legacyBreakdown.sideEffectsObservability >= 2,
          regressionCases: legacyBreakdown.workflowStateRules >= 2,
        },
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
    }

    const breakdown: Record<string, number> = {};
    let total = 0;
    for (const [dimension, rubricMax] of Object.entries(RUBRIC_MAX)) {
      const rawScore = evaluation.score?.breakdown?.[dimension] ?? 0;
      const normalizedScore = Math.min(3, Math.max(0, rawScore));
      const scaledScore = Math.round((normalizedScore / 3) * rubricMax * 100) / 100;
      breakdown[dimension] = scaledScore;
      total += scaledScore;
    }
    total = Math.round(total * 100) / 100;

    const acTestabilityRaw = evaluation.score?.breakdown?.acceptanceCriteriaTestability ?? 0;
    const acTestabilityScore = Math.min(3, Math.max(0, acTestabilityRaw));

    const canGenerate = evaluation.canGenerate ?? {};
    const { readiness, generationMode } = applyHardRules(
      evaluation.readiness ?? 'NOT_READY',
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
      summary: evaluation.summary ?? '',
      canGenerate: canGenerate as CanGenerateFlags,
      missingInformation: evaluation.missingInformation ?? [],
      ambiguousStatements: evaluation.ambiguousStatements ?? [],
      riskFlags: evaluation.riskFlags ?? [],
      recommendedClarifyingQuestions: evaluation.recommendedClarifyingQuestions ?? [],
      suggestedImprovedAcceptanceCriteria: evaluation.suggestedImprovedAcceptanceCriteria ?? [],
      testGenerationGuidance: evaluation.testGenerationGuidance ?? { recommendedMode: generationMode, instruction: '' },
      ticketId: parent.id,
      ticketUrl: parent.url,
      subTaskSummaries,
    };
  }
}