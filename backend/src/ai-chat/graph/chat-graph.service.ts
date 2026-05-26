import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { MemorySaver } from '@langchain/langgraph-checkpoint';
import { Command } from '@langchain/langgraph';
import { LangGraphRunnableConfig } from '@langchain/langgraph';
import { HumanMessage, AIMessageChunk, BaseMessage } from '@langchain/core/messages';
import { DataSource } from 'typeorm';
import { EmbeddingService } from '../../embedding/embedding.service';
import { ProductKnowledgeService } from '../../product-knowledge/product-knowledge.service';
import { AiGenerationService } from '../../ai-generation/ai-generation.service';
import { FoldersService } from '../../folders/folders.service';
import { GenerationProfilesService } from '../../generation-profiles/generation-profiles.service';
import { JiraService } from '../../jira/jira.service';
import { TestCasesService } from '../../test-cases/test-cases.service';
import { buildChatGraph } from './chat-graph';
import { makeChatTools, ChatToolConfigurable } from './chat-tools';
import { AiChatMessage } from '../ai-chat-message.entity';
import { AiChatSession } from '../ai-chat-session.entity';
import { StreamEvent, PendingProposalsPayload, PendingJiraQualityPayload } from '../ai-chat.service';
import { LlmModelCardsService, ResolvedLlmForChat } from '../../llm-model-cards/llm-model-cards.service';
import { LlmChatModelFactory } from '../../llm-model-cards/llm-chat-model.factory';
import { summarizeLlmError } from '../../llm-model-cards/llm-error-logging';

const SUMMARY_THRESHOLD = 24;
const RECENT_KEEP = 10;
const THINKING_STARTED_AT = Symbol('thinking_started_at');

@Injectable()
export class ChatGraphService implements OnModuleInit {
  private readonly logger = new Logger(ChatGraphService.name);
  private graph!: ReturnType<typeof buildChatGraph>;
  private checkpointer!: PostgresSaver | MemorySaver;
  private initialized = false;

  constructor(
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly embeddingService: EmbeddingService,
    private readonly knowledgeService: ProductKnowledgeService,
    private readonly aiGenerationService: AiGenerationService,
    private readonly foldersService: FoldersService,
    private readonly profilesService: GenerationProfilesService,
    private readonly jiraService: JiraService,
    private readonly testCasesService: TestCasesService,
    private readonly llmModelCards: LlmModelCardsService,
    private readonly llmFactory: LlmChatModelFactory,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!(await this.llmModelCards.isChatLlmAvailable())) {
      this.logger.warn('LLM chat unavailable — configure a default model card or set GOOGLE_API_KEY');
      return;
    }

    const resolveChatModel = async (cfg: LangGraphRunnableConfig) => {
      const c = cfg.configurable as ChatToolConfigurable;
      const r = c.__resolvedChatLlm;
      if (!r) throw new Error('Missing __resolvedChatLlm in graph configurable');
      if (r.useFallbackGemini) return this.llmFactory.createFallbackGemini();
      if (!r.card) throw new Error('Missing resolved model card');
      return this.llmFactory.createChatModel(r.card, c.actorId);
    };

    const tools = makeChatTools({
      embeddingService: this.embeddingService,
      knowledgeService: this.knowledgeService,
      aiGenerationService: this.aiGenerationService,
      foldersService: this.foldersService,
      profilesService: this.profilesService,
      jiraService: this.jiraService,
      testCasesService: this.testCasesService,
      dataSource: this.dataSource,
      resolveChatModel,
    });

    const dbHost = this.config.get<string>('DB_HOST', 'localhost');
    const dbPort = this.config.get<string>('DB_PORT', '5432');
    const dbUser = this.config.get<string>('DB_USERNAME', 'testsaurus_dev');
    const dbPass = this.config.get<string>('DB_PASSWORD', 'testsaurus_dev');
    const dbName = this.config.get<string>('DB_NAME', 'testsaurus');
    const dbUrl = `postgresql://${dbUser}:${dbPass}@${dbHost}:${dbPort}/${dbName}`;
    this.checkpointer = PostgresSaver.fromConnString(dbUrl);
    try {
      await this.checkpointer.setup();
      this.logger.log('LangGraph PostgresSaver checkpointer ready');
    } catch (err: any) {
      this.logger.warn(`LangGraph checkpointer setup failed: ${err.message} — falling back to in-memory`);
      this.checkpointer = new MemorySaver();
    }

    this.graph = buildChatGraph(tools, this.checkpointer, resolveChatModel);
    this.initialized = true;
    this.logger.log('Chat agent graph compiled');
  }

  get isReady(): boolean {
    return this.initialized;
  }

  buildHistory(messages: AiChatMessage[]): BaseMessage[] {
    if (messages.length <= SUMMARY_THRESHOLD) {
      return messages.map((m) =>
        m.role === 'user' ? new HumanMessage(m.content) : new AIMessageChunk(m.content),
      );
    }

    const toSummarize = messages.slice(0, messages.length - RECENT_KEEP);
    const recent = messages.slice(messages.length - RECENT_KEEP);

    const summaryText = toSummarize
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 500)}`)
      .join('\n');

    const result: BaseMessage[] = [
      new HumanMessage(`[Earlier conversation summary]\n${summaryText}`),
      new AIMessageChunk('Understood. I have the context from our earlier conversation.'),
    ];
    result.push(
      ...recent.map((m) =>
        m.role === 'user' ? new HumanMessage(m.content) : new AIMessageChunk(m.content),
      ),
    );
    return result;
  }

  buildSummaryAsync(messages: AiChatMessage[]): void {
    if (messages.length <= SUMMARY_THRESHOLD) return;
    const toSummarize = messages.slice(0, messages.length - RECENT_KEEP);
    const transcript = toSummarize
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 500)}`)
      .join('\n');
    const run = async () => {
      try {
        if (!this.config.get<string>('GOOGLE_API_KEY')) return;
        const llm = this.llmFactory.createFallbackGemini();
        await llm.invoke(
          `Summarize the following QA assistant conversation in 3-5 bullet points. Focus on what was discussed, what was found or generated, and any pending actions. Be concise.\n\n${transcript}`,
        );
      } catch {
        /* ignore */
      }
    };
    void run();
  }

  async *stream(
    sessionId: number,
    userMessage: string,
    systemPrompt: string,
    history: AiChatMessage[],
    configurable: Omit<ChatToolConfigurable, 'thread_id' | 'userMessage' | 'sessionId'>,
    resolvedLlm: ResolvedLlmForChat,
  ): AsyncGenerator<StreamEvent> {
    const threadId = String(sessionId);
    const baseMessages = this.buildHistory(history);

    const graphConfig = {
      configurable: {
        thread_id: threadId,
        sessionId,
        userMessage,
        ...configurable,
        __resolvedChatLlm: resolvedLlm,
      } satisfies ChatToolConfigurable,
      streamMode: 'messages' as const,
    };

    const input = {
      messages: [...baseMessages, new HumanMessage(userMessage)],
      projectId: configurable.projectId,
      sessionId,
      actorId: configurable.actorId,
      systemPrompt,
    };

    this.logger.debug(`graph.stream:start ${JSON.stringify({
      sessionId,
      actorId: configurable.actorId,
      projectId: configurable.projectId,
      userMessage: userMessage.slice(0, 240),
      historyCount: history.length,
    })}`);

    try {
      for await (const [msg] of await this.graph.stream(input, graphConfig) as any) {
        this.logger.debug(`graph.stream:event ${JSON.stringify({
          sessionId,
          messageType: msg?.constructor?.name ?? 'unknown',
          hasToolCalls: !!msg?.additional_kwargs?.tool_calls,
          content: extractChunkContent(msg instanceof AIMessageChunk ? msg.content : '') 
        })}`);
        if (msg instanceof AIMessageChunk) {
          const extracted = extractChunkContent(msg.content);
          if (extracted.thinking) {
            const now = Date.now();
            const startedAt = ((graphConfig as any)[THINKING_STARTED_AT] as number | undefined) ?? now;
            (graphConfig as any)[THINKING_STARTED_AT] = startedAt;
            yield {
              type: 'thinking',
              data: {
                text: extracted.thinking,
                elapsedSeconds: Math.max(1, Math.floor((now - startedAt) / 1000)),
              },
            };
          }
          if (extracted.text) {
            yield { type: 'token', data: { text: extracted.text } };
          }
          if (msg.additional_kwargs?.tool_calls) {
            for (const tc of msg.additional_kwargs.tool_calls as any[]) {
              const name = tc?.function?.name as string | undefined;
              if (name) {
                const statusText = TOOL_STATUS[name];
                if (statusText) yield { type: 'status', data: { text: statusText } };
              }
            }
          }
        }
      }
    } catch (err: any) {
      this.logger.error(
        `Chat stream failed: ${JSON.stringify({
          context: {
            sessionId,
            actorId: configurable.actorId,
            projectId: configurable.projectId,
            model: resolvedLlm.snapshot,
          },
          summary: summarizeLlmError(err),
        })}`,
      );
      yield { type: 'error', data: { message: err.message ?? 'Stream error' } };
      return;
    }

    const snapshot = await this.graph.getState({ configurable: { thread_id: threadId } });
    const snapshotValues = (snapshot?.values ?? {}) as {
      references?: { id: number; similarity?: number }[];
      knowledgeReferences?: any[];
      pendingProposals?: PendingProposalsPayload;
      pendingFolderOptions?: any[];
      pendingTestRun?: any;
      pendingTestCaseUpdate?: any;
      pendingJiraQuality?: PendingJiraQualityPayload;
    };

    const interrupts = snapshot?.tasks?.[0]?.interrupts ?? [];
    this.logger.debug(`graph.stream:snapshot ${JSON.stringify({
      sessionId,
      interrupts: interrupts.length,
      hasPendingProposals: !!snapshotValues.pendingProposals,
      hasPendingJiraQuality: !!snapshotValues.pendingJiraQuality,
      hasPendingTestRun: !!snapshotValues.pendingTestRun,
      hasPendingTestCaseUpdate: !!snapshotValues.pendingTestCaseUpdate,
      references: (snapshotValues.references ?? []).length,
      knowledgeReferences: (snapshotValues.knowledgeReferences ?? []).length,
    })}`);
    if (interrupts.length > 0) {
      const jiraPayload = snapshotValues.pendingJiraQuality;
      const proposalsPayload = snapshotValues.pendingProposals;
      if (proposalsPayload) {
        yield {
          type: 'interrupt' as unknown as 'done',
          data: {
            interruptType: 'proposal_review',
            payload: proposalsPayload,
          } as any,
        };
        return;
      }
      if (jiraPayload) {
        yield {
          type: 'interrupt' as unknown as 'done',
          data: {
            interruptType: 'jira_quality',
            payload: jiraPayload,
          } as any,
        };
        return;
      }
    }

    const references = deduplicateRefs(snapshotValues.references ?? []);
    const knowledgeReferences = snapshotValues.knowledgeReferences ?? [];

    yield {
      type: 'done',
      data: {
        messageId: -1,
        references,
        knowledgeReferences,
        ...(snapshotValues.pendingProposals ? { pendingProposals: snapshotValues.pendingProposals } : {}),
        ...(snapshotValues.pendingFolderOptions ? { pendingFolderOptions: snapshotValues.pendingFolderOptions } : {}),
        ...(snapshotValues.pendingTestRun ? { pendingTestRun: snapshotValues.pendingTestRun } : {}),
        ...(snapshotValues.pendingTestCaseUpdate ? { pendingTestCaseUpdate: snapshotValues.pendingTestCaseUpdate } : {}),
        ...(snapshotValues.pendingJiraQuality ? { pendingJiraQuality: snapshotValues.pendingJiraQuality } : {}),
      },
    };
  }

  async *resume(
    sessionId: number,
    decision: 'approved' | 'rejected',
    resolvedLlm: ResolvedLlmForChat,
    actorId: number,
  ): AsyncGenerator<StreamEvent> {
    const threadId = String(sessionId);
    const graphConfig = {
      configurable: {
        thread_id: threadId,
        __resolvedChatLlm: resolvedLlm,
        sessionId,
        actorId,
      } as ChatToolConfigurable,
      streamMode: 'messages' as const,
    };

    this.logger.debug(`graph.resume:start ${JSON.stringify({ sessionId, actorId, decision })}`);

    try {
      for await (const [msg] of await this.graph.stream(new Command({ resume: decision }), graphConfig as any) as any) {
        this.logger.debug(`graph.resume:event ${JSON.stringify({
          sessionId,
          messageType: msg?.constructor?.name ?? 'unknown',
          hasToolCalls: !!msg?.additional_kwargs?.tool_calls,
        })}`);
        if (msg instanceof AIMessageChunk) {
          const extracted = extractChunkContent(msg.content);
          if (extracted.thinking) {
            const now = Date.now();
            const startedAt = ((graphConfig as any)[THINKING_STARTED_AT] as number | undefined) ?? now;
            (graphConfig as any)[THINKING_STARTED_AT] = startedAt;
            yield {
              type: 'thinking',
              data: {
                text: extracted.thinking,
                elapsedSeconds: Math.max(1, Math.floor((now - startedAt) / 1000)),
              },
            };
          }
          if (extracted.text) {
            yield { type: 'token', data: { text: extracted.text } };
          }
        }
      }
    } catch (err: any) {
      this.logger.error(
        `Chat resume failed: ${JSON.stringify({
          context: {
            sessionId,
            actorId,
            model: resolvedLlm.snapshot,
          },
          summary: summarizeLlmError(err),
        })}`,
      );
      yield { type: 'error', data: { message: err.message ?? 'Resume stream error' } };
      return;
    }

    const snapshot = await this.graph.getState({ configurable: { thread_id: threadId } });
    const snapshotValues = (snapshot?.values ?? {}) as {
      references?: { id: number; similarity?: number }[];
      knowledgeReferences?: any[];
      pendingProposals?: PendingProposalsPayload;
      pendingFolderOptions?: any[];
      pendingTestRun?: any;
      pendingTestCaseUpdate?: any;
      pendingJiraQuality?: PendingJiraQualityPayload;
    };

    const references = deduplicateRefs(snapshotValues.references ?? []);
    const knowledgeReferences = snapshotValues.knowledgeReferences ?? [];

    this.logger.debug(`graph.resume:snapshot ${JSON.stringify({
      sessionId,
      hasPendingProposals: !!snapshotValues.pendingProposals,
      hasPendingJiraQuality: !!snapshotValues.pendingJiraQuality,
      hasPendingTestRun: !!snapshotValues.pendingTestRun,
      hasPendingTestCaseUpdate: !!snapshotValues.pendingTestCaseUpdate,
      references: references.length,
      knowledgeReferences: knowledgeReferences.length,
    })}`);

    yield {
      type: 'done',
      data: {
        messageId: -1,
        references,
        knowledgeReferences,
        ...(snapshotValues.pendingProposals ? { pendingProposals: snapshotValues.pendingProposals } : {}),
        ...(snapshotValues.pendingFolderOptions ? { pendingFolderOptions: snapshotValues.pendingFolderOptions } : {}),
        ...(snapshotValues.pendingTestRun ? { pendingTestRun: snapshotValues.pendingTestRun } : {}),
        ...(snapshotValues.pendingTestCaseUpdate ? { pendingTestCaseUpdate: snapshotValues.pendingTestCaseUpdate } : {}),
        ...(snapshotValues.pendingJiraQuality ? { pendingJiraQuality: snapshotValues.pendingJiraQuality } : {}),
      },
    };
  }

  async generateTitle(
    sessionId: number,
    userId: number,
    userMessage: string,
    assistantReply: string,
  ): Promise<string | null> {
    try {
      const session = await this.dataSource.getRepository(AiChatSession).findOne({ where: { id: sessionId } });
      if (!session) return null;
      const resolved = await this.llmModelCards.resolveForChat(session, userId);
      const llm = resolved.useFallbackGemini
        ? this.llmFactory.createFallbackGemini()
        : this.llmFactory.createChatModel(resolved.card!, userId);
      const response = await llm.invoke(
        `Summarize the following conversation in 4 to 7 words as a concise chat title. Return only the title, no punctuation, no quotes.\n\nUser: ${userMessage.slice(0, 300)}\nAssistant: ${assistantReply.slice(0, 300)}`,
      );
      return extractChunkContent(response.content).text.trim().slice(0, 80) || null;
    } catch (err) {
      this.logger.warn(
        `Title generation failed: ${JSON.stringify({
          context: { sessionId, userId },
          summary: summarizeLlmError(err),
        })}`,
      );
      return null;
    }
  }
}

function extractChunkContent(content: unknown): { text: string; thinking: string } {
  if (typeof content === 'string') {
    return { text: content, thinking: '' };
  }
  if (!Array.isArray(content)) {
    return { text: '', thinking: '' };
  }

  const textParts: string[] = [];
  const thinkingParts: string[] = [];

  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    const entry = block as { type?: unknown; text?: unknown; thinking?: unknown };
    if (entry.type === 'text' && typeof entry.text === 'string') {
      textParts.push(entry.text);
    } else if (entry.type === 'thinking' && typeof entry.thinking === 'string') {
      thinkingParts.push(entry.thinking);
    }
  }

  return {
    text: textParts.join(''),
    thinking: thinkingParts.join('\n\n'),
  };
}

function deduplicateRefs(refs: { id: number; similarity?: number }[]) {
  const map = new Map<number, any>();
  for (const r of refs) {
    const ex = map.get(r.id);
    if (!ex || (r.similarity ?? 0) > (ex.similarity ?? 0)) map.set(r.id, r);
  }
  return [...map.values()];
}

const TOOL_STATUS: Record<string, string> = {
  search_test_cases: 'Searching test cases…',
  find_related_test_cases: 'Finding related test cases…',
  get_test_case: 'Fetching test case…',
  reformat_test_case: 'Reformatting Gherkin…',
  update_test_case: 'Preparing update…',
  delete_test_case: 'Deleting test case…',
  search_knowledge: 'Searching knowledge base…',
  check_coverage: 'Checking coverage…',
  suggest_test_run_scenarios: 'Suggesting test scenarios…',
  list_folders: 'Loading folders…',
  create_folder: 'Creating folder…',
  delete_folder: 'Deleting folder…',
  list_generation_profiles: 'Loading generation profiles…',
  fetch_jira_ticket: 'Fetching Jira ticket…',
  check_jira_ticket_quality: 'Checking Jira ticket quality…',
  generate_test_cases: 'Generating test cases…',
  refine_proposals: 'Refining proposals…',
};
