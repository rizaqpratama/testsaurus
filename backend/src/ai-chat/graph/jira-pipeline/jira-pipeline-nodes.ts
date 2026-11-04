import { interrupt } from '@langchain/langgraph';
import type { JiraQualityResult } from '@testsaurus/shared';
import { AiGenerationService } from '../../../ai-generation/ai-generation.service';
import { EmbeddingService } from '../../../embedding/embedding.service';
import { GenerationProfilesService } from '../../../generation-profiles/generation-profiles.service';
import { JiraService } from '../../../jira/jira.service';
import { LlmChatModelFactory } from '../../../llm-model-cards/llm-chat-model.factory';
import { LlmModelCardsService } from '../../../llm-model-cards/llm-model-cards.service';
import { CatalogCasesFacade } from '../../../test-management/public/catalog-cases.facade';
import { JiraQualityEvaluationService } from '../shared/jira-quality-evaluation.service';
import type { JiraPipelineState, TestCaseSummary } from './jira-pipeline-annotation';

type ProposalReviewDecision = {
  action?: 'approved' | 'rejected' | 'revise';
  feedback?: string;
  folderId?: number;
};

function parseClarifications(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v) => typeof v === 'string').map((v) => v.trim()).filter(Boolean);
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
}

function parseProposalDecision(value: unknown): { action: 'approved' | 'rejected' | 'revise'; feedback?: string; folderId?: number } {
  if (typeof value === 'string') {
    if (value === 'approved' || value === 'rejected' || value === 'revise') return { action: value };
    return { action: 'rejected' };
  }
  if (!value || typeof value !== 'object') return { action: 'rejected' };
  const v = value as ProposalReviewDecision;
  const action = v.action === 'approved' || v.action === 'rejected' || v.action === 'revise' ? v.action : 'rejected';
  const feedback = typeof v.feedback === 'string' && v.feedback.trim() ? v.feedback.trim() : undefined;
  const folderId = typeof v.folderId === 'number' && Number.isFinite(v.folderId) ? v.folderId : undefined;
  return { action, feedback, folderId };
}

export interface JiraPipelineServices {
  jiraQualityEvaluation: JiraQualityEvaluationService;
  jiraService: JiraService;
  embeddingService: EmbeddingService;
  profilesService: GenerationProfilesService;
  aiGenerationService: AiGenerationService;
  testCasesService: CatalogCasesFacade;
  llmModelCards: LlmModelCardsService;
  llmFactory: LlmChatModelFactory;
}

export async function fetchJiraNode(
  state: JiraPipelineState,
  services: JiraPipelineServices,
): Promise<Partial<JiraPipelineState>> {
  const ticketId = state.jiraTicketId;
  if (!ticketId) return { jiraTicketData: undefined };

  try {
    const result = await services.jiraService.getTicketWithSubtasks(ticketId, state.jiraCreds);
    return {
      jiraTicketData: {
        parent: {
          id: result.parent.id,
          summary: result.parent.summary,
          acceptanceCriteria: result.parent.acceptanceCriteria,
          url: result.parent.url,
        },
        subTasks: result.subTasks.map((st) => ({
          key: st.id,
          summary: st.summary,
          acceptanceCriteria: st.acceptanceCriteria,
        })),
      },
    };
  } catch {
    return { jiraTicketData: undefined };
  }
}

export async function checkJiraQualityNode(
  state: JiraPipelineState,
  services: JiraPipelineServices,
): Promise<Partial<JiraPipelineState>> {
  if (!state.jiraTicketData) {
    return {
      jiraQualityResult: {
        readiness: 'NOT_READY',
        generationMode: 'BLOCKED',
        score: { total: 0, max: 31, breakdown: {} },
        summary: 'No ticket data available',
        canGenerate: { happyPath: false, negativeCases: false, permissionCases: false, edgeCases: false, apiCases: false, uiCases: false, integrationCases: false, regressionCases: false },
        missingInformation: [],
        ambiguousStatements: [],
        riskFlags: ['no_ticket_data'],
        recommendedClarifyingQuestions: ['Provide a Jira ticket ID.'],
        suggestedImprovedAcceptanceCriteria: [],
        testGenerationGuidance: { recommendedMode: 'BLOCKED', instruction: '' },
        ticketId: state.jiraTicketId ?? '',
        ticketUrl: '',
      } as JiraQualityResult,
    };
  }

  const clarifications = (state.jiraClarifications ?? []).filter((c) => c.trim().length > 0);
  const parentForEval = {
    id: state.jiraTicketData.parent.id,
    summary: state.jiraTicketData.parent.summary,
    acceptanceCriteria: clarifications.length
      ? [state.jiraTicketData.parent.acceptanceCriteria ?? '', '', 'Clarifications:', ...clarifications.map((c) => `- ${c}`)].join('\n').trim()
      : state.jiraTicketData.parent.acceptanceCriteria,
    url: state.jiraTicketData.parent.url,
  };
  const subTasksForEval = state.jiraTicketData.subTasks.map((st) => ({
    id: st.key,
    summary: st.summary,
    acceptanceCriteria: st.acceptanceCriteria,
  }));

  const result = await services.jiraQualityEvaluation.evaluateWithLlm(
    parentForEval,
    subTasksForEval,
    { projectId: state.projectId, userId: state.actorId },
  );

  return { jiraQualityResult: result };
}

export async function askClarificationNode(
  state: JiraPipelineState,
  _services: JiraPipelineServices,
): Promise<Partial<JiraPipelineState>> {
  const questions = state.jiraQualityResult?.recommendedClarifyingQuestions ?? [];
  const decision = interrupt({
    type: 'jira_quality_clarification' as const,
    quality: state.jiraQualityResult,
    questions,
  });

  const clarifications = typeof decision === 'object' && decision !== null && 'clarifications' in decision
    ? parseClarifications((decision as { clarifications?: unknown }).clarifications)
    : parseClarifications(decision);
  return { jiraClarifications: clarifications };
}

export async function fetchRelatedNode(
  state: JiraPipelineState,
  services: JiraPipelineServices,
): Promise<Partial<JiraPipelineState>> {
  if (!state.jiraTicketData) return { relatedTestCases: [] };

  try {
    const acText = [
      state.jiraTicketData.parent.acceptanceCriteria ?? '',
      ...state.jiraTicketData.subTasks.map((st) => st.acceptanceCriteria ?? ''),
    ].join('\n');

    // TODO: Phase 3 - use SemanticSearchService.findSimilar or EmbeddingService.searchByText
    const results = await services.embeddingService.searchByText(state.projectId, acText, 12) as any[];
    const testCases: TestCaseSummary[] = (results ?? []).map((r: any) => ({
      id: r.id ?? r.testCaseId,
      refId: r.refId ?? '',
      title: r.title ?? '',
      similarity: r.similarity ?? r.score ?? 0,
    }));
    const deduped = new Map<number, TestCaseSummary>();
    for (const tc of testCases) {
      if (!tc.id) continue;
      const prev = deduped.get(tc.id);
      if (!prev || tc.similarity > prev.similarity) deduped.set(tc.id, tc);
    }
    const ranked = [...deduped.values()].sort((a, b) => b.similarity - a.similarity).slice(0, 5);
    return { relatedTestCases: ranked };
  } catch {
    return { relatedTestCases: [] };
  }
}

export async function applyProfileNode(
  state: JiraPipelineState,
  services: JiraPipelineServices,
): Promise<Partial<JiraPipelineState>> {
  try {
    if (state.selectedProfileId) {
      const selected = await services.profilesService.findOne(state.selectedProfileId);
      return {
        generationProfileContent: selected.content ?? undefined,
        selectedProfileId: selected.id,
      };
    }

    const profiles = await services.profilesService.findByProject(state.projectId);
    if (!profiles.length) {
      return { generationProfileContent: undefined, selectedProfileId: undefined };
    }
    const selected = profiles[0];
    const full = await services.profilesService.findOne(selected.id);
    return { generationProfileContent: full.content ?? undefined, selectedProfileId: full.id };
  } catch {
    return { generationProfileContent: undefined, selectedProfileId: undefined };
  }
}

export async function generateGherkinNode(
  state: JiraPipelineState,
  services: JiraPipelineServices,
): Promise<Partial<JiraPipelineState>> {
  if (!state.jiraTicketData) return { generatedProposals: undefined };

  try {
    const isRevision = state.proposalDecision === 'revise' && !!state.revisionFeedback?.trim() && !!state.generatedProposals?.length;
    const revisionCount = state.proposalRevisionCount ?? 0;

    if (isRevision && revisionCount < 3) {
      const acText = [
        state.jiraTicketData.parent.acceptanceCriteria ?? state.jiraTicketData.parent.summary,
        ...(state.jiraTicketData.subTasks ?? []).map((st) => st.acceptanceCriteria ?? '').filter(Boolean),
      ].join('\n\n');
      const revised = await services.aiGenerationService.refineProposals({
        projectId: state.projectId,
        userId: state.actorId,
        acText,
        feedback: state.revisionFeedback!.trim(),
        existingProposals: state.generatedProposals!,
        profileId: state.selectedProfileId,
      });
      return {
        generatedProposals: revised.proposals,
        proposalRevisionCount: revisionCount + 1,
        proposalDecision: undefined,
        revisionFeedback: undefined,
      };
    }

    const result = await services.aiGenerationService.generateFromJira({
      projectId: state.projectId,
      userId: state.actorId,
      ticketId: state.jiraTicketData.parent.id,
      jiraCreds: state.jiraCreds,
      profileId: state.selectedProfileId,
    });

    return {
      generatedProposals: result.proposals,
      proposalRevisionCount: state.proposalRevisionCount ?? 0,
      proposalDecision: undefined,
      revisionFeedback: undefined,
    };
  } catch {
    return { generatedProposals: undefined };
  }
}

export async function proposeCasesNode(
  state: JiraPipelineState,
  _services: JiraPipelineServices,
): Promise<Partial<JiraPipelineState>> {
  const decision = interrupt({
    type: 'proposal_review' as const,
    proposals: state.generatedProposals,
    jiraTicketId: state.jiraTicketId,
    relatedTestCases: state.relatedTestCases,
    maxRevisionReached: (state.proposalRevisionCount ?? 0) >= 3,
  });
  const parsed = parseProposalDecision(decision);
  return {
    proposalDecision: parsed.action,
    revisionFeedback: parsed.feedback,
    selectedFolderId: parsed.folderId ?? state.selectedFolderId,
  };
}

export async function writeCasesNode(
  state: JiraPipelineState,
  services: JiraPipelineServices,
): Promise<Partial<JiraPipelineState>> {
  if (!state.generatedProposals?.length || !state.selectedFolderId) {
    return { references: [] };
  }

  // TODO: Phase 3 - CatalogCasesFacade doesn't have bulkCreate, need to use create() in a loop
  // or add a bulk create method
  try {
    const created: { id: number; refId: string; title: string }[] = [];
    for (const proposal of state.generatedProposals) {
      try {
        const tc = await services.testCasesService.create(state.selectedFolderId, {
          title: proposal.title,
          content: proposal.content,
          priority: proposal.priority,
          status: 'draft',
        });
        created.push({ id: tc.id, refId: tc.refId, title: tc.title });
      } catch {
        // continue partial write
      }
    }

    return { references: created, generatedProposals: undefined, proposalDecision: undefined, revisionFeedback: undefined };
  } catch {
    return { references: [] };
  }
}

export function routeJiraQuality(state: JiraPipelineState): 'quality_passed' | 'quality_blocked' {
  const q = state.jiraQualityResult;
  if (!q) return 'quality_blocked';
  if (q.readiness === 'NOT_READY' || q.generationMode === 'BLOCKED') {
    return 'quality_blocked';
  }
  return 'quality_passed';
}

export function routeProposalDecision(state: JiraPipelineState): 'approved' | 'rejected' | 'revise' {
  const proposals = state.generatedProposals;
  if (!proposals?.length) return 'rejected';
  const count = state.proposalRevisionCount ?? 0;
  if (count >= 3) return 'approved';
  if (state.proposalDecision === 'approved') return 'approved';
  if (state.proposalDecision === 'revise') return 'revise';
  return 'rejected';
}
