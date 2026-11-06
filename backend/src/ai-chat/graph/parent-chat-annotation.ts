import { Annotation, messagesStateReducer } from '@langchain/langgraph';
import { BaseMessage } from '@langchain/core/messages';
import type { MessageReference, KnowledgeReference } from '../../intelligence/domain/ai-chat-message.entity';
import type {
  PendingProposalsPayload,
  FolderOption,
  PendingTestRunPayload,
  PendingTestCaseUpdatePayload,
  PendingJiraQualityPayload,
} from '../ai-chat.service';

export type ChatLane = 'chat' | 'jira_pipeline' | 'coverage_pipeline' | 'automation_task';

export const ParentChatAnnotation = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
    default: () => [],
  }),

  projectId: Annotation<number>(),
  sessionId: Annotation<number>(),
  actorId: Annotation<number>(),
  systemPrompt: Annotation<string>(),

  activeLane: Annotation<ChatLane>({
    reducer: (_: ChatLane, update: ChatLane) => update,
    default: () => 'chat' as ChatLane,
  }),

  references: Annotation<MessageReference[]>({
    reducer: (a: MessageReference[], b: MessageReference[]) => [...a, ...b],
    default: () => [],
  }),
  knowledgeReferences: Annotation<KnowledgeReference[]>({
    reducer: (a: KnowledgeReference[], b: KnowledgeReference[]) => [...a, ...b],
    default: () => [],
  }),

  pendingProposals: Annotation<PendingProposalsPayload | undefined>(),
  pendingFolderOptions: Annotation<FolderOption[] | undefined>(),
  pendingTestRun: Annotation<PendingTestRunPayload | undefined>(),
  pendingTestCaseUpdate: Annotation<PendingTestCaseUpdatePayload | undefined>(),
  pendingJiraQuality: Annotation<PendingJiraQualityPayload | undefined>(),

  jiraTicketId: Annotation<string | undefined>(),
  coverageQuery: Annotation<string | undefined>(),

  coverageSummary: Annotation<string | undefined>(),
  coverageTotals: Annotation<import('./coverage-pipeline/coverage-pipeline-annotation').CoverageAnalysisTotals | undefined>(),
});

export type ParentChatState = typeof ParentChatAnnotation.State;