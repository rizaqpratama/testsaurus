import { Annotation } from '@langchain/langgraph';
import type { JiraQualityResult } from '@testsaurus/shared';
import type { ProposedTestCase } from '../../../intelligence/domain/test-case-generation';
import type { MessageReference } from '../../../intelligence/domain/ai-chat-message.entity';

export interface JiraTicketParent {
  id: string;
  summary: string;
  acceptanceCriteria: string | null;
  url: string;
}

export interface JiraTicketSubTask {
  key: string;
  summary: string;
  acceptanceCriteria: string | null;
}

export interface JiraTicketData {
  parent: JiraTicketParent;
  subTasks: JiraTicketSubTask[];
}

export interface TestCaseSummary {
  id: number;
  refId: string;
  title: string;
  similarity: number;
}

export const JiraPipelineAnnotation = Annotation.Root({
  jiraTicketId: Annotation<string>(),
  jiraTicketData: Annotation<JiraTicketData | undefined>(),
  jiraQualityResult: Annotation<JiraQualityResult | undefined>(),
  jiraClarifications: Annotation<string[]>({
    reducer: (a: string[], b: string[]) => [...a, ...b],
    default: () => [],
  }),
  relatedTestCases: Annotation<TestCaseSummary[]>({
    reducer: (a: TestCaseSummary[], b: TestCaseSummary[]) => [...a, ...b],
    default: () => [],
  }),
  generationProfileContent: Annotation<string | undefined>(),
  generatedProposals: Annotation<ProposedTestCase[] | undefined>(),
  selectedProfileId: Annotation<number | undefined>(),
  selectedFolderId: Annotation<number | undefined>(),
  proposalDecision: Annotation<'approved' | 'rejected' | 'revise' | undefined>(),
  proposalRevisionCount: Annotation<number>({
    reducer: (_: number, update: number) => update,
    default: () => 0,
  }),
  revisionFeedback: Annotation<string | undefined>(),
  references: Annotation<MessageReference[]>({
    reducer: (a: MessageReference[], b: MessageReference[]) => [...a, ...b],
    default: () => [],
  }),
  projectId: Annotation<number>(),
  actorId: Annotation<number>(),
  jiraCreds: Annotation<{ token: string; userEmail?: string } | undefined>(),
});

export type JiraPipelineState = typeof JiraPipelineAnnotation.State;
