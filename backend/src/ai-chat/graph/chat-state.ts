import { Annotation, messagesStateReducer } from '@langchain/langgraph';
import { BaseMessage } from '@langchain/core/messages';
import type { MessageReference, KnowledgeReference } from '../ai-chat-message.entity';
import type {
  PendingProposalsPayload,
  FolderOption,
  PendingTestRunPayload,
  PendingTestCaseUpdatePayload,
  PendingJiraQualityPayload,
} from '../ai-chat.service';

export const ChatAnnotation = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
    default: () => [],
  }),

  // ── Per-invocation context (single-write before graph runs) ──────────────
  projectId: Annotation<number>(),
  sessionId: Annotation<number>(),
  actorId: Annotation<number>(),
  systemPrompt: Annotation<string>(),
  jiraCreds: Annotation<{ token: string; baseUrl: string; userEmail?: string } | undefined>(),

  // ── Accumulating side-effects from tools ──────────────────────────────────
  references: Annotation<MessageReference[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),
  knowledgeReferences: Annotation<KnowledgeReference[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),

  // ── Interrupt payloads (last-write wins) ──────────────────────────────────
  pendingProposals: Annotation<PendingProposalsPayload | undefined>(),
  pendingFolderOptions: Annotation<FolderOption[] | undefined>(),
  pendingTestRun: Annotation<PendingTestRunPayload | undefined>(),
  pendingTestCaseUpdate: Annotation<PendingTestCaseUpdatePayload | undefined>(),
  pendingJiraQuality: Annotation<PendingJiraQualityPayload | undefined>(),
});

export type ChatState = typeof ChatAnnotation.State;
