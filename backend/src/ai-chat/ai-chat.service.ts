import { Injectable, Logger, ServiceUnavailableException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GoogleGenAI, Content, Part, Tool, Type } from '@google/genai';
import { wrapGemini } from 'langsmith/wrappers/gemini';
import { DataSource } from 'typeorm';
import { EmbeddingService } from '../embedding/embedding.service';
import { ProductKnowledgeService } from '../product-knowledge/product-knowledge.service';
import { AiGenerationService, ProposedTestCase } from '../ai-generation/ai-generation.service';
import { FoldersService, FolderNode } from '../folders/folders.service';
import { GenerationProfilesService } from '../generation-profiles/generation-profiles.service';
import { JiraService } from '../jira/jira.service';
import { UsersService } from '../users/users.service';
import { TestCasesService } from '../test-cases/test-cases.service';
import { AiChatSession } from './ai-chat-session.entity';
import { AiChatMessage, MessageReference, KnowledgeReference } from './ai-chat-message.entity';
import { AiChatFeedback } from './ai-chat-feedback.entity';
import { AppManualService } from './app-manual.service';
import { PromptComposerService } from './prompt-composer.service';
import { PROMPT_VERSION } from './prompt-skills';
import { ChatGraphService } from './graph/chat-graph.service';

export interface ChatSessionDto {
  id: number;
  projectId: number;
  title: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChatMessageDto {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  references: MessageReference[] | null;
  knowledgeReferences: KnowledgeReference[] | null;
  createdAt: Date;
  feedback: 'thumbs_up' | 'thumbs_down' | null;
}

export interface SessionWithMessagesDto extends ChatSessionDto {
  messages: ChatMessageDto[];
}

export interface PendingProposalsPayload {
  proposals: ProposedTestCase[];
  folderId: number;
  folderName: string;
  ticketRef?: string;
  suggestedBackground?: string;
}

export interface FolderOption {
  id: number;
  name: string;
  depth: number;
}

export interface PendingTestRunPayload {
  testCases: { id: number; refId: string; title: string }[];
  context: string;
}

export interface PendingTestCaseUpdatePayload {
  testCase: {
    id: number;
    projectId: number;
    refId?: string;
    title: string;
  };
  current: {
    title: string;
    content: string;
    status: string;
    priority: string;
    isEmbedded: boolean;
  };
  proposed: {
    title: string;
    content: string;
    status: string;
    priority: string;
    isEmbedded: boolean;
  };
  changedFields: string[];
  reason?: string;
}

export interface SendMessageResult {
  reply: string;
  references: MessageReference[];
  knowledgeReferences: KnowledgeReference[];
  messageId: number;
  pendingProposals?: PendingProposalsPayload;
  pendingFolderOptions?: FolderOption[];
  pendingTestRun?: PendingTestRunPayload;
  pendingTestCaseUpdate?: PendingTestCaseUpdatePayload;
}

export type StreamEvent =
  | { type: 'token'; data: { text: string } }
  | { type: 'status'; data: { text: string } }
  | { type: 'clear_tokens'; data: Record<string, never> }
  | { type: 'done'; data: Omit<SendMessageResult, 'reply'> }
  | { type: 'interrupt'; data: { payload: PendingProposalsPayload } }
  | { type: 'error'; data: { message: string } };

interface AgentLoopResult {
  reply: string;
  references: MessageReference[];
  knowledgeReferences: KnowledgeReference[];
  pendingProposals?: PendingProposalsPayload;
  pendingFolderOptions?: FolderOption[];
  pendingTestRun?: PendingTestRunPayload;
  pendingTestCaseUpdate?: PendingTestCaseUpdatePayload;
}

const TOOL_STATUS_TEXT: Record<string, string> = {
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
  generate_test_cases: 'Generating test cases…',
  refine_proposals: 'Refining proposals…',
};

@Injectable()
export class AiChatService {
  private readonly logger = new Logger(AiChatService.name);
  private readonly genAI: ReturnType<typeof wrapGemini> | null;
  private readonly MODEL = 'gemini-3-flash-preview';
  private readonly toolResultCache = new Map<string, { output: unknown; expiresAt: number }>();
  private static readonly TOOL_CACHE_TTL_MS = 5 * 60 * 1000;
  private static readonly CACHEABLE_TOOLS = new Set(['search_test_cases', 'search_knowledge', 'check_coverage', 'list_folders', 'list_generation_profiles']);

  private getToolCacheKey(sessionId: number, name: string, args: Record<string, unknown>): string {
    return `${sessionId}:${name}:${JSON.stringify(args)}`;
  }

  private getCachedToolResult(sessionId: number, name: string, args: Record<string, unknown>): unknown | undefined {
    if (!AiChatService.CACHEABLE_TOOLS.has(name)) return undefined;
    const key = this.getToolCacheKey(sessionId, name, args);
    const entry = this.toolResultCache.get(key);
    if (!entry || entry.expiresAt <= Date.now()) { this.toolResultCache.delete(key); return undefined; }
    return entry.output;
  }

  private setCachedToolResult(sessionId: number, name: string, args: Record<string, unknown>, output: unknown): void {
    if (!AiChatService.CACHEABLE_TOOLS.has(name)) return;
    const key = this.getToolCacheKey(sessionId, name, args);
    this.toolResultCache.set(key, { output, expiresAt: Date.now() + AiChatService.TOOL_CACHE_TTL_MS });
  }

  private readonly pendingProposalCache = new Map<number, {
    payload: PendingProposalsPayload;
    expiresAt: number;
    acText: string;
    profileId?: number;
  }>();
  private static readonly PROPOSAL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

  constructor(
    private readonly config: ConfigService,
    private readonly embeddingService: EmbeddingService,
    private readonly knowledgeService: ProductKnowledgeService,
    private readonly dataSource: DataSource,
    private readonly aiGenerationService: AiGenerationService,
    private readonly foldersService: FoldersService,
    private readonly profilesService: GenerationProfilesService,
    private readonly jiraService: JiraService,
    private readonly usersService: UsersService,
    private readonly appManualService: AppManualService,
    private readonly testCasesService: TestCasesService,
    private readonly promptComposer: PromptComposerService,
    private readonly chatGraph: ChatGraphService,
    @InjectRepository(AiChatSession)
    private readonly sessionRepo: Repository<AiChatSession>,
    @InjectRepository(AiChatMessage)
    private readonly messageRepo: Repository<AiChatMessage>,
    @InjectRepository(AiChatFeedback)
    private readonly feedbackRepo: Repository<AiChatFeedback>,
  ) {
    const apiKey = config.get<string>('GOOGLE_API_KEY');
    this.genAI = apiKey ? wrapGemini(new GoogleGenAI({ apiKey })) : null;
  }

  get isEnabled(): boolean {
    return this.genAI !== null;
  }

  // ── Session CRUD ──────────────────────────────────────────────────────────

  async createSession(projectId: number, userId: number): Promise<ChatSessionDto> {
    const session = this.sessionRepo.create({ projectId, userId, title: null });
    return this.toSessionDto(await this.sessionRepo.save(session));
  }

  async listSessions(projectId: number, userId: number): Promise<ChatSessionDto[]> {
    const sessions = await this.sessionRepo.find({
      where: { projectId, userId },
      order: { updatedAt: 'DESC' },
      take: 20,
    });
    return sessions.map(this.toSessionDto);
  }

  async getSession(sessionId: number, userId: number): Promise<SessionWithMessagesDto> {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.userId !== userId) throw new ForbiddenException('Not your session');

    const messages = await this.messageRepo.find({
      where: { sessionId },
      order: { createdAt: 'ASC' },
    });

    const feedbackRows = await this.feedbackRepo.find({ where: { sessionId } });
    const feedbackMap = new Map(feedbackRows.map((f) => [f.messageId, f.rating] as const));

    return {
      ...this.toSessionDto(session),
      messages: messages.map((m) => this.toMessageDto(m, feedbackMap)),
    };
  }

  // ── Feedback ──────────────────────────────────────────────────────────────

  async submitFeedback(messageId: number, userId: number, rating: 'thumbs_up' | 'thumbs_down'): Promise<void> {
    const message = await this.messageRepo.findOne({ where: { id: messageId }, relations: { session: true } });
    if (!message) throw new NotFoundException('Message not found');
    if (message.session.userId !== userId) throw new ForbiddenException('Not your session');
    if (message.role !== 'assistant') throw new ForbiddenException('Can only rate assistant messages');

    const existing = await this.feedbackRepo.findOne({ where: { messageId } });
    if (existing) {
      await this.feedbackRepo.update(existing.id, { rating });
    } else {
      const history = await this.messageRepo.find({
        where: { sessionId: message.sessionId },
        order: { createdAt: 'ASC' },
      });
      const msgIndex = history.findIndex((m) => m.id === messageId);
      const precedingUserMsg = msgIndex > 0
        ? [...history.slice(0, msgIndex)].reverse().find((m) => m.role === 'user')
        : null;

      const payload = {
        prompt: precedingUserMsg?.content ?? '',
        response: message.content,
        context: { projectId: message.session.projectId, sessionId: message.sessionId },
      };

      await this.feedbackRepo.save(
        this.feedbackRepo.create({ messageId, sessionId: message.sessionId, projectId: message.session.projectId, userId, rating, payload }),
      );
    }
  }

  // ── Regenerate ────────────────────────────────────────────────────────────

  async regenerateMessage(messageId: number, userId: number): Promise<SendMessageResult> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('AI chat not available — GOOGLE_API_KEY not set');
    }

    const message = await this.messageRepo.findOne({ where: { id: messageId }, relations: { session: true } });
    if (!message) throw new NotFoundException('Message not found');
    if (message.session.userId !== userId) throw new ForbiddenException('Not your session');
    if (message.role !== 'assistant') throw new ForbiddenException('Can only regenerate assistant messages');

    const session = message.session;

    // Load history up to (but not including) this assistant message
    const history = await this.messageRepo.find({
      where: { sessionId: session.id },
      order: { createdAt: 'ASC' },
    });
    const msgIndex = history.findIndex((m) => m.id === messageId);
    const historyBeforeRegen = msgIndex > 0 ? history.slice(0, msgIndex) : history.slice(0, -1);

    // Delete the old assistant message (and its feedback if any)
    await this.messageRepo.remove(message);

    const contents: Content[] = historyBeforeRegen.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const jiraCreds = await this.resolveJiraCreds(userId);
    const lastUserForRegen = [...historyBeforeRegen].reverse().find((m) => m.role === 'user');
    const prompt = await this.promptComposer.compose({ userMessage: lastUserForRegen?.content ?? '', pathname: undefined });
    const { reply, references, knowledgeReferences, pendingProposals, pendingFolderOptions, pendingTestRun, pendingTestCaseUpdate } = await this.runAgentLoop(
      session.projectId,
      session.id,
      contents,
      userId,
      lastUserForRegen?.content ?? '',
      prompt,
      undefined,
      jiraCreds,
    );

    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId: session.id,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
        promptVersion: PROMPT_VERSION,
      }),
    );

    await this.sessionRepo.update(session.id, { updatedAt: new Date() });

    return { reply, references, knowledgeReferences, messageId: assistantMsg.id, pendingProposals, pendingFolderOptions, pendingTestRun, pendingTestCaseUpdate };
  }

  async deleteSession(sessionId: number, userId: number): Promise<void> {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.userId !== userId) throw new ForbiddenException('Not your session');
    await this.sessionRepo.remove(session);
    this.pendingProposalCache.delete(sessionId);
  }

  // ── Send message ──────────────────────────────────────────────────────────

  async sendMessage(
    sessionId: number,
    userId: number,
    content: string,
    context?: { testCaseId?: number; pathname?: string },
  ): Promise<SendMessageResult> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('AI chat not available — GOOGLE_API_KEY not set');
    }

    // 1. Load + verify session
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.userId !== userId) throw new ForbiddenException('Not your session');

    // 2. Persist user message
    const userMsg = await this.messageRepo.save(
      this.messageRepo.create({ sessionId, role: 'user', content }),
    );

    // 4. Load full history (including the message we just saved)
    const history = await this.messageRepo.find({
      where: { sessionId },
      order: { createdAt: 'ASC' },
    });

    // 5. Convert to Gemini Contents[] (compress if history is long)
    const contents: Content[] = await this.compressHistory(history);

    // 6. Inject context — fetch full TC content when viewing a specific test case
    if (context?.testCaseId) {
      const tc = await this.fetchTestCaseById(context.testCaseId, session.projectId);
      const hint = tc
        ? `[Context: user is currently viewing this test case]\nrefId: ${tc.refId}\ntitle: ${tc.title}\ncontent:\n${tc.content}\n\n`
        : `[Context: user is currently viewing test case ID ${context.testCaseId}]\n`;
      const last = contents[contents.length - 1];
      last.parts = [{ text: hint + (last.parts?.[0]?.text ?? '') }];
    }

    // 6b. Inject current page context only when user explicitly asks page-usage guidance.
    if (context?.pathname && this.shouldInjectPageGuide(content)) {
      const pageHint = this.buildPageGuideHint(context.pathname);
      const last = contents[contents.length - 1];
      last.parts = [{ text: pageHint + (last.parts?.[0]?.text ?? '') }];
    }

    // 6c. Inject curated app manual snippets from docs/ using lexical matching.
    const manualHint = this.appManualService.getContextForPrompt(content, context?.pathname);
    if (manualHint) {
      const last = contents[contents.length - 1];
      last.parts = [{ text: manualHint + (last.parts?.[0]?.text ?? '') }];
    }

    // 7. Resolve user's Jira credentials (best-effort, used by fetch_jira_ticket tool)
    const jiraCreds = await this.resolveJiraCreds(userId);
    const prompt = await this.promptComposer.compose({ userMessage: content, pathname: context?.pathname });

    // 8. Run agentic tool-use loop
    const { reply, references, knowledgeReferences, pendingProposals, pendingFolderOptions, pendingTestRun, pendingTestCaseUpdate } = await this.runAgentLoop(
      session.projectId,
      sessionId,
      contents,
      userId,
      content,
      prompt,
      context?.testCaseId,
      jiraCreds,
    );

    // 8. Persist assistant message
    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
        promptVersion: PROMPT_VERSION,
      }),
    );

    // 9. Touch session updatedAt; generate title on first exchange
    await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
    if (!session.title) {
      this.generateAndSaveTitle(sessionId, content, reply);
    }

    return { reply, references, knowledgeReferences, messageId: assistantMsg.id, pendingProposals, pendingFolderOptions, pendingTestRun, pendingTestCaseUpdate };
  }

  // ── Streaming send (LangGraph) ────────────────────────────────────────────

  async *sendMessageStream(
    sessionId: number,
    userId: number,
    content: string,
    context?: { testCaseId?: number; pathname?: string },
  ): AsyncGenerator<StreamEvent> {
    if (!this.chatGraph.isReady) {
      yield { type: 'error', data: { message: 'AI chat not available — GOOGLE_API_KEY not set' } };
      return;
    }

    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) { yield { type: 'error', data: { message: 'Session not found' } }; return; }
    if (session.userId !== userId) { yield { type: 'error', data: { message: 'Not your session' } }; return; }

    await this.messageRepo.save(this.messageRepo.create({ sessionId, role: 'user', content }));

    const history = await this.messageRepo.find({ where: { sessionId }, order: { createdAt: 'ASC' } });
    const jiraCreds = await this.resolveJiraCreds(userId);
    const systemPrompt = await this.promptComposer.compose({ userMessage: content, pathname: context?.pathname });

    // Build enriched user message with context hints
    let enrichedContent = content;
    if (context?.testCaseId) {
      const tc = await this.fetchTestCaseById(context.testCaseId, session.projectId);
      if (tc) {
        enrichedContent = `[Context: user is currently viewing this test case]\nrefId: ${tc.refId}\ntitle: ${tc.title}\ncontent:\n${tc.content}\n\n${content}`;
      }
    }
    if (context?.pathname && this.shouldInjectPageGuide(content)) {
      enrichedContent = this.buildPageGuideHint(context.pathname) + enrichedContent;
    }
    const manualHint = this.appManualService.getContextForPrompt(content, context?.pathname);
    if (manualHint) enrichedContent = manualHint + enrichedContent;

    // Retrieve pending proposals for the refine_proposals tool
    const cachedEntry = this.pendingProposalCache.get(sessionId);
    const pendingProposals = cachedEntry && cachedEntry.expiresAt > Date.now() ? cachedEntry.payload : undefined;

    let fullReply = '';
    let interrupted = false;
    let doneData: Omit<SendMessageResult, 'reply'> | null = null;

    for await (const event of this.chatGraph.stream(
      sessionId,
      enrichedContent,
      systemPrompt,
      history,
      {
        projectId: session.projectId,
        actorId: userId,
        jiraCreds,
        activeTestCaseId: context?.testCaseId,
        pendingProposals,
        acText: cachedEntry?.acText,
        profileId: cachedEntry?.profileId,
      },
    )) {
      if (event.type === 'token') {
        fullReply += event.data.text;
        yield event;
      } else if (event.type === 'status') {
        yield event;
      } else if (event.type === 'interrupt') {
        interrupted = true;
        if ((event as any).data?.payload) {
          const payload = (event as any).data.payload as PendingProposalsPayload;
          this.pendingProposalCache.set(sessionId, {
            payload,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
            acText: pendingProposals?.proposals ? cachedEntry?.acText ?? '' : '',
          });
        }
        yield event as any;
        return;
      } else if (event.type === 'done') {
        doneData = event.data;
      } else if (event.type === 'error') {
        yield event;
        return;
      }
    }

    if (!doneData && !interrupted) return;

    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: fullReply,
        references: doneData?.references?.length ? doneData.references : null,
        knowledgeReferences: doneData?.knowledgeReferences?.length ? doneData.knowledgeReferences : null,
        promptVersion: PROMPT_VERSION,
      }),
    );

    await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
    if (!session.title) {
      this.chatGraph.generateTitle(content, fullReply).then((title) => {
        if (title) this.sessionRepo.update(sessionId, { title });
      });
    }

    yield {
      type: 'done',
      data: {
        ...doneData,
        messageId: assistantMsg.id,
      } as Omit<SendMessageResult, 'reply'>,
    };
  }

  // ── Resume after interrupt ────────────────────────────────────────────────

  async *resumeMessageStream(
    sessionId: number,
    userId: number,
    decision: 'approved' | 'rejected',
  ): AsyncGenerator<StreamEvent> {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) { yield { type: 'error', data: { message: 'Session not found' } }; return; }
    if (session.userId !== userId) { yield { type: 'error', data: { message: 'Not your session' } }; return; }

    let fullReply = '';
    let doneData: Omit<SendMessageResult, 'reply'> | null = null;

    for await (const event of this.chatGraph.resume(sessionId, decision)) {
      if (event.type === 'token') {
        fullReply += event.data.text;
        yield event;
      } else if (event.type === 'done') {
        doneData = event.data;
      } else {
        yield event;
      }
    }

    if (!doneData) return;

    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: fullReply,
        references: doneData.references?.length ? doneData.references : null,
        knowledgeReferences: doneData.knowledgeReferences?.length ? doneData.knowledgeReferences : null,
        promptVersion: PROMPT_VERSION,
      }),
    );

    await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
    yield { type: 'done', data: { ...doneData, messageId: assistantMsg.id } };
  }

  private async *runAgentLoopStream(
    projectId: number,
    sessionId: number,
    contents: Content[],
    actorId: number,
    userMessage: string,
    systemPrompt: string,
    activeTestCaseId?: number,
    jiraCreds?: { token: string; baseUrl: string; userEmail?: string },
  ): AsyncGenerator<StreamEvent> {
    const allReferences: MessageReference[] = [];
    const allKnowledgeRefs = new Map<number, KnowledgeReference>();
    let pendingProposals: PendingProposalsPayload | undefined;
    let pendingFolderOptions: FolderOption[] | undefined;
    let pendingTestRun: PendingTestRunPayload | undefined;
    let pendingTestCaseUpdate: PendingTestCaseUpdatePayload | undefined;
    const MAX_ROUNDS = 12;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const stream = this.genAI!.models.generateContentStream({
        model: this.MODEL,
        contents,
        config: { systemInstruction: systemPrompt, tools: this.TOOL_DECLARATIONS },
      });

      let roundText = '';
      const roundFunctionCalls: Array<{ name?: string; args?: Record<string, unknown>; id?: string }> = [];
      const tokenBuffer: string[] = [];

      for await (const chunk of stream) {
        if (chunk.text) {
          roundText += chunk.text;
          tokenBuffer.push(chunk.text);
          yield { type: 'token', data: { text: chunk.text } };
        }
        if (chunk.functionCalls?.length) {
          roundFunctionCalls.push(...chunk.functionCalls as any[]);
        }
      }

      // If tokens were streamed but function calls also appeared, clear them — they were thinking tokens
      if (roundFunctionCalls.length > 0 && tokenBuffer.length > 0) {
        roundText = '';
        yield { type: 'clear_tokens', data: {} };
      }

      const modelParts: Part[] = [];
      if (roundText) modelParts.push({ text: roundText });
      for (const fc of roundFunctionCalls) {
        modelParts.push({ functionCall: { name: fc.name, args: fc.args } } as Part);
      }
      contents.push({ role: 'model', parts: modelParts });

      if (roundFunctionCalls.length === 0) {
        // Final round — text already streamed
        const result: AgentLoopResult = {
          reply: roundText,
          references: this.deduplicateReferences(allReferences),
          knowledgeReferences: [...allKnowledgeRefs.values()],
          pendingProposals,
          pendingFolderOptions,
          pendingTestRun,
          pendingTestCaseUpdate,
        };
        yield { type: '_result' as any, data: result as any };
        return;
      }

      const responseParts: Part[] = [];
      for (const fc of roundFunctionCalls) {
        yield { type: 'status', data: { text: TOOL_STATUS_TEXT[fc.name!] ?? `Using ${fc.name}…` } };
        const result = await this.executeTool(
          projectId, sessionId, fc.name!, fc.args ?? {}, actorId, userMessage, activeTestCaseId, jiraCreds,
        );
        if (result.references) allReferences.push(...result.references);
        if (result.knowledgeReferences) result.knowledgeReferences.forEach((r) => allKnowledgeRefs.set(r.id, r));
        if (result.pendingProposals) pendingProposals = result.pendingProposals;
        if (result.pendingFolderOptions) pendingFolderOptions = result.pendingFolderOptions;
        if (result.pendingTestRun) pendingTestRun = result.pendingTestRun;
        if (result.pendingTestCaseUpdate) pendingTestCaseUpdate = result.pendingTestCaseUpdate;
        responseParts.push({
          functionResponse: { name: fc.name, id: fc.id, response: { output: result.output } },
        } as Part);
      }
      contents.push({ role: 'user', parts: responseParts });
    }

    // Max rounds exceeded
    const fallback = 'I was unable to complete the request after multiple steps. Please try rephrasing.';
    yield { type: 'token', data: { text: fallback } };
    yield {
      type: '_result' as any,
      data: {
        reply: fallback,
        references: this.deduplicateReferences(allReferences),
        knowledgeReferences: [...allKnowledgeRefs.values()],
        pendingProposals, pendingFolderOptions, pendingTestRun, pendingTestCaseUpdate,
      } as any,
    };
  }

  // ── Agentic loop ──────────────────────────────────────────────────────────

  private async runAgentLoop(
    projectId: number,
    sessionId: number,
    contents: Content[],
    actorId: number,
    userMessage: string,
    systemPrompt: string,
    activeTestCaseId?: number,
    jiraCreds?: { token: string; baseUrl: string; userEmail?: string },
  ): Promise<{ reply: string; references: MessageReference[]; knowledgeReferences: KnowledgeReference[]; pendingProposals?: PendingProposalsPayload; pendingFolderOptions?: FolderOption[]; pendingTestRun?: PendingTestRunPayload; pendingTestCaseUpdate?: PendingTestCaseUpdatePayload }> {
    const allReferences: MessageReference[] = [];
    const allKnowledgeRefs = new Map<number, KnowledgeReference>();
    let pendingProposals: PendingProposalsPayload | undefined;
    let pendingFolderOptions: FolderOption[] | undefined;
    let pendingTestRun: PendingTestRunPayload | undefined;
    let pendingTestCaseUpdate: PendingTestCaseUpdatePayload | undefined;
    const MAX_ROUNDS = 7;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const response = await this.genAI!.models.generateContent({
        model: this.MODEL,
        contents,
        config: {
          systemInstruction: systemPrompt,
          tools: this.TOOL_DECLARATIONS,
        },
      });

      const functionCalls = response.functionCalls;

      if (!functionCalls || functionCalls.length === 0) {
        const reply = response.text ?? '';
        return { reply, references: this.deduplicateReferences(allReferences), knowledgeReferences: [...allKnowledgeRefs.values()], pendingProposals, pendingFolderOptions, pendingTestRun, pendingTestCaseUpdate };
      }

      // Append model's tool-call turn
      const modelTurn: Content = response.candidates![0].content!;
      contents.push(modelTurn);

      // Execute tools and build function-response turn
      const responseParts: Part[] = [];
      for (const fc of functionCalls) {
        const result = await this.executeTool(projectId, sessionId, fc.name!, fc.args ?? {}, actorId, userMessage, activeTestCaseId, jiraCreds);
        if (result.references) allReferences.push(...result.references);
        if (result.knowledgeReferences) result.knowledgeReferences.forEach((r) => allKnowledgeRefs.set(r.id, r));
        if (result.pendingProposals) pendingProposals = result.pendingProposals;
        if (result.pendingFolderOptions) pendingFolderOptions = result.pendingFolderOptions;
        if (result.pendingTestRun) pendingTestRun = result.pendingTestRun;
        if (result.pendingTestCaseUpdate) pendingTestCaseUpdate = result.pendingTestCaseUpdate;
        responseParts.push({
          functionResponse: {
            name: fc.name,
            id: fc.id,
            response: { output: result.output },
          },
        } as Part);
      }
      contents.push({ role: 'user', parts: responseParts });
    }

    this.logger.warn(`AiChatService: tool loop exceeded ${MAX_ROUNDS} rounds for project ${projectId}`);
    const partialSummary = allReferences.length
      ? `I found ${allReferences.length} relevant test case(s) but ran out of steps to complete the full request. Try breaking the task into smaller steps.`
      : 'I ran out of steps before completing your request. Try breaking it into smaller parts or rephrasing.';
    return {
      reply: partialSummary,
      references: this.deduplicateReferences(allReferences),
      knowledgeReferences: [...allKnowledgeRefs.values()],
      pendingProposals,
      pendingFolderOptions,
      pendingTestRun,
      pendingTestCaseUpdate,
    };
  }

  // ── Tool execution ────────────────────────────────────────────────────────

  private async executeTool(
    projectId: number,
    sessionId: number,
    name: string,
    args: Record<string, unknown>,
    actorId: number,
    userMessage: string,
    activeTestCaseId?: number,
    jiraCreds?: { token: string; baseUrl: string; userEmail?: string },
  ): Promise<{ output: string; references?: MessageReference[]; knowledgeReferences?: KnowledgeReference[]; pendingProposals?: PendingProposalsPayload; pendingFolderOptions?: FolderOption[]; pendingTestRun?: PendingTestRunPayload; pendingTestCaseUpdate?: PendingTestCaseUpdatePayload }> {
    const cachedOutput = this.getCachedToolResult(sessionId, name, args);
    if (cachedOutput !== undefined) {
      this.logger.debug(`Tool cache hit: ${name}`);
      return cachedOutput as any;
    }

    const result = await this.executeToolInner(projectId, sessionId, name, args, actorId, userMessage, activeTestCaseId, jiraCreds);
    this.setCachedToolResult(sessionId, name, args, result);
    return result;
  }

  private async executeToolInner(
    projectId: number,
    sessionId: number,
    name: string,
    args: Record<string, unknown>,
    actorId: number,
    userMessage: string,
    activeTestCaseId?: number,
    jiraCreds?: { token: string; baseUrl: string; userEmail?: string },
  ): Promise<{ output: string; references?: MessageReference[]; knowledgeReferences?: KnowledgeReference[]; pendingProposals?: PendingProposalsPayload; pendingFolderOptions?: FolderOption[]; pendingTestRun?: PendingTestRunPayload; pendingTestCaseUpdate?: PendingTestCaseUpdatePayload }> {
    switch (name) {
      case 'search_test_cases': {
        const query = String(args.query ?? '');
        const hits = await this.embeddingService.searchByText(projectId, query, 10);
        const references = hits.map((h) => ({ id: h.id, refId: h.refId, title: h.title, similarity: h.similarity }));
        const output = hits.length
          ? hits.map((h) => `${h.refId}: ${h.title} [${h.status}/${h.priority}] (similarity: ${Number(h.similarity).toFixed(2)})`).join('\n')
          : 'No test cases found matching that query.';
        return { output, references };
      }

      case 'find_related_test_cases': {
        const testCaseId = Number(args.testCaseId);
        const hits = await this.embeddingService.findSimilar(testCaseId, projectId, 10);
        const references = hits.map((h) => ({ id: h.id, refId: h.refId, title: h.title, similarity: h.similarity }));
        const output = hits.length
          ? hits.map((h) => `${h.refId}: ${h.title} (similarity: ${Number(h.similarity).toFixed(2)})`).join('\n')
          : 'No related test cases found.';
        return { output, references };
      }

      case 'get_test_case': {
        const projectId2 = projectId; // closure from outer param
        const idArg = args.id !== undefined ? Number(args.id) : null;
        const refIdArg = args.refId !== undefined ? String(args.refId) : null;
        const tc = idArg
          ? await this.fetchTestCaseById(idArg, projectId2)
          : refIdArg
          ? await this.fetchTestCaseByRefId(refIdArg, projectId2)
          : null;
        if (!tc) return { output: 'Test case not found.' };
        const references = [{ id: tc.id, refId: tc.refId, title: tc.title }];
        const output = `refId: ${tc.refId}\ntitle: ${tc.title}\ncontent:\n${tc.content}`;
        return { output, references };
      }

      case 'reformat_test_case': {
        const content = String(args.content ?? '');
        const formatted = await this.reformatGherkin(content);
        return { output: formatted };
      }

      case 'search_knowledge': {
        const query = String(args.query ?? '');
        const chunks = await this.knowledgeService.searchChunks(projectId, query, 5).catch(() => []);
        if (!chunks.length) return { output: 'No relevant product knowledge found for that query.' };
        const seen = new Map<number, string>();
        chunks.forEach((c) => { if (!seen.has(c.documentId)) seen.set(c.documentId, c.documentName); });
        const knowledgeReferences: KnowledgeReference[] = [...seen.entries()].map(([id, name]) => ({ id, name }));
        return { output: chunks.map((c, i) => `[Chunk ${i + 1} — ${c.documentName}]\n${c.content}`).join('\n\n---\n\n'), knowledgeReferences };
      }

      case 'check_coverage': {
        const area = String(args.area ?? '');
        const [hits, chunks] = await Promise.all([
          this.embeddingService.searchByText(projectId, area, 10),
          this.knowledgeService.searchChunks(projectId, area, 3).catch(() => [] as { content: string }[]),
        ]);
        const references = hits.map((h) => ({ id: h.id, refId: h.refId, title: h.title, similarity: h.similarity }));
        const tcSummary = hits.length
          ? hits.map((h) => `${h.refId}: ${h.title} [${h.status}]`).join('\n')
          : 'No test cases found for this area.';
        const knowledgeSummary = chunks.length
          ? `\nRelevant product knowledge:\n${chunks.map((c) => c.content).join('\n---\n')}`
          : '';
        const output = `Found ${hits.length} test case(s) related to "${area}":\n${tcSummary}${knowledgeSummary}`;
        return { output, references };
      }

      case 'suggest_test_run_scenarios': {
        const context = String(args.context ?? '');
        const hits = await this.embeddingService.searchByText(projectId, context, 15);
        const references = hits.map((h) => ({ id: h.id, refId: h.refId, title: h.title, similarity: h.similarity }));
        const output = hits.length
          ? `Suggested test cases for "${context}":\n` +
            hits.map((h) => `${h.refId}: ${h.title} [priority: ${h.priority}]`).join('\n')
          : `No test cases found relevant to "${context}".`;
        const pendingTestRun: PendingTestRunPayload | undefined = hits.length
          ? { testCases: references.map((r) => ({ id: r.id, refId: r.refId, title: r.title })), context }
          : undefined;
        return { output, references, pendingTestRun };
      }

      case 'list_folders': {
        try {
          const tree = await this.foldersService.findTree(projectId);
          if (!tree.length) {
            return { output: 'This project has no folders yet. The user needs to create a folder before test cases can be generated.' };
          }
          const flat = this.flattenFolderTree(tree);
          const output = flat.map((f) => `ID: ${f.id}  Name: ${f.label}`).join('\n');
          const pendingFolderOptions: FolderOption[] = flat.map((f) => ({
            id: f.id,
            name: f.label.trimStart(),
            depth: (f.label.length - f.label.trimStart().length) / 2,
          }));
          return { output, pendingFolderOptions };
        } catch (err: any) {
          return { output: `Failed to load folders: ${err.message}` };
        }
      }

      case 'create_folder': {
        const name = String(args.name ?? '').trim();
        if (!name) return { output: 'Folder name is required.' };

        const parentIdRaw = args.parentId;
        const parentId = parentIdRaw === undefined || parentIdRaw === null ? undefined : Number(parentIdRaw);
        const description = args.description !== undefined ? String(args.description) : undefined;
        const background = args.background !== undefined ? String(args.background) : undefined;

        if (parentIdRaw !== undefined && Number.isNaN(parentId)) {
          return { output: 'parentId must be a valid number when provided.' };
        }

        try {
          const folder = await this.foldersService.create(
            projectId,
            {
              name,
              ...(parentId !== undefined ? { parentId } : {}),
              ...(description !== undefined ? { description } : {}),
              ...(background !== undefined ? { background } : {}),
            },
            { id: actorId, sub: null },
          );
          return {
            output: `Created folder "${folder.name}" with ID ${folder.id}${folder.parentId ? ` under parent ${folder.parentId}` : ' at root level'}.`,
          };
        } catch (err: any) {
          return { output: `Failed to create folder: ${err.message}` };
        }
      }

      case 'list_generation_profiles': {
        try {
          const profiles = await this.profilesService.findByProject(projectId);
          if (!profiles.length) {
            return { output: 'No generation profiles exist for this project. Generation will use default Gherkin guidelines.' };
          }
          const output = profiles
            .map((p) => `ID: ${p.id}  Name: ${p.name}${p.description ? ` — ${p.description}` : ''}`)
            .join('\n');
          return { output };
        } catch (err: any) {
          return { output: `Failed to load generation profiles: ${err.message}` };
        }
      }

      case 'fetch_jira_ticket': {
        if (!jiraCreds && !this.jiraService.isEnabled) {
          return { output: 'Jira integration is not configured for this instance. Ask the user to paste the acceptance criteria text directly.' };
        }
        const rawTicketId = String(args.ticketId ?? '').trim();
        if (!rawTicketId) return { output: 'No ticket ID provided.' };
        // Extract ticket ID from a full URL (e.g. https://jira.example.com/browse/PROJ-123)
        const urlMatch = rawTicketId.match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)/i) ?? rawTicketId.match(/([A-Z][A-Z0-9_]+-\d+)$/i);
        const ticketId = urlMatch ? urlMatch[1].toUpperCase() : rawTicketId;
        try {
          const ticket = await this.jiraService.getTicket(ticketId, jiraCreds);
          const acPart = ticket.acceptanceCriteria
            ? `\nAcceptance Criteria:\n${ticket.acceptanceCriteria}`
            : '\nNo acceptance criteria field found — only the summary is available. Use the summary as AC.';
          return {
            output: `Ticket: ${ticket.id}\nSummary: ${ticket.summary}${acPart}\nURL: ${ticket.url}`,
          };
        } catch (err: any) {
          return { output: `Failed to fetch Jira ticket "${ticketId}": ${err.message}` };
        }
      }

      case 'generate_test_cases': {
        const acText = String(args.acText ?? '').trim();
        const folderId = Number(args.folderId);
        const folderName = String(args.folderName ?? '');
        const profileId = args.profileId ? Number(args.profileId) : undefined;
        const ticketRef = args.ticketRef ? String(args.ticketRef) : undefined;

        const cached = this.getCachedProposals(sessionId);
        const wantsRegenerate = this.isExplicitRegenerationRequest(userMessage);
        if (cached && !wantsRegenerate) {
          return {
            output: `Using cached proposals (${cached.proposals.length}) from this session. Say "regenerate proposals" if you want a new set.`,
            pendingProposals: cached,
          };
        }

        if (!acText) return { output: 'No acceptance criteria text provided. Cannot generate.' };
        if (!folderId) return { output: 'No folder ID provided. Cannot generate.' };

        try {
          const { proposals, suggestedBackground } = await this.aiGenerationService.generateFromAC({
            projectId,
            acText,
            ticketRef,
            profileId,
            folderId,
          });

          if (!proposals.length) {
            return { output: 'Generation completed but produced no test cases. The AC text may be too vague. Ask the user to provide more detail.' };
          }

          const payload: PendingProposalsPayload = {
            proposals,
            folderId,
            folderName,
            ticketRef,
            ...(suggestedBackground ? { suggestedBackground } : {}),
          };
          this.pendingProposalCache.set(sessionId, {
            payload,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
            acText,
            profileId,
          });

          return {
            output: `Generated ${proposals.length} test case proposal(s) for folder "${folderName}". They are now shown to the user for review in the chat panel.`,
            pendingProposals: payload,
          };
        } catch (err: any) {
          this.logger.error(`generate_test_cases tool error: ${err.message}`);
          return { output: `Generation failed: ${err.message}` };
        }
      }

      case 'update_test_case': {
        const idArg = args.id !== undefined ? Number(args.id) : null;
        const refIdArg = args.refId !== undefined ? String(args.refId).trim() : null;
        const targetId = idArg || activeTestCaseId || null;

        if (!targetId && !refIdArg) {
          return { output: 'To update a test case, provide id or refId, or open the target test case first.' };
        }

        const tc = targetId
          ? await this.testCasesService.findOne(targetId).catch(() => null)
          : refIdArg
          ? await this.fetchFullTestCaseByRefId(refIdArg, projectId)
          : null;

        if (!tc || tc.projectId !== projectId || tc.isEmbedded) {
          return { output: 'Test case not found in this project.' };
        }

        const proposed = {
          title: args.title !== undefined ? String(args.title) : tc.title,
          content: args.content !== undefined ? String(args.content) : tc.content,
          status: args.status !== undefined ? String(args.status) : tc.status,
          priority: args.priority !== undefined ? String(args.priority) : tc.priority,
          isEmbedded: args.isEmbedded !== undefined ? Boolean(args.isEmbedded) : tc.isEmbedded,
        };

        const changedFields = [
          proposed.title !== tc.title ? 'title' : null,
          proposed.content !== tc.content ? 'content' : null,
          proposed.status !== tc.status ? 'status' : null,
          proposed.priority !== tc.priority ? 'priority' : null,
          proposed.isEmbedded !== tc.isEmbedded ? 'isEmbedded' : null,
        ].filter((field): field is string => Boolean(field));

        if (changedFields.length === 0) {
          return { output: `No changes detected for ${tc.refId ?? `test case #${tc.id}`}.` };
        }

        return {
          output: `Prepared a proposed update for ${tc.refId ?? `test case #${tc.id}`}. The user must review and approve it before any changes are saved.`,
          references: [{ id: tc.id, refId: tc.refId ?? `TC-${tc.id}`, title: tc.title }],
          pendingTestCaseUpdate: {
            testCase: {
              id: tc.id,
              projectId: tc.projectId,
              refId: tc.refId,
              title: tc.title,
            },
            current: {
              title: tc.title,
              content: tc.content,
              status: tc.status,
              priority: tc.priority,
              isEmbedded: tc.isEmbedded,
            },
            proposed,
            changedFields,
            ...(args.reason !== undefined ? { reason: String(args.reason) } : {}),
          },
        };
      }

      case 'delete_test_case': {
        const idArg = args.id !== undefined ? Number(args.id) : null;
        const refIdArg = args.refId !== undefined ? String(args.refId).trim() : null;
        if (!idArg && !refIdArg) {
          return { output: 'To delete a test case, provide id or refId (for example "TC-42").' };
        }

        const tc = idArg
          ? await this.fetchTestCaseById(idArg, projectId)
          : refIdArg
          ? await this.fetchTestCaseByRefId(refIdArg, projectId)
          : null;

        if (!tc) return { output: 'Test case not found in this project.' };

        await this.testCasesService.remove(tc.id, { id: actorId, sub: null });
        return { output: `Deleted test case ${tc.refId} (${tc.title}).` };
      }

      case 'refine_proposals': {
        const entry = this.pendingProposalCache.get(sessionId);
        if (!entry || entry.expiresAt <= Date.now()) {
          this.pendingProposalCache.delete(sessionId);
          return { output: 'No proposals found to refine. Please generate proposals first.' };
        }

        const feedback = String(args.feedback ?? '').trim();
        if (!feedback) return { output: 'Please describe what you want to change about the proposals.' };

        try {
          const { proposals, suggestedBackground } = await this.aiGenerationService.refineProposals({
            projectId,
            acText: entry.acText,
            feedback,
            existingProposals: entry.payload.proposals,
            folderId: entry.payload.folderId,
            profileId: entry.profileId,
          });

          if (!proposals.length) {
            return { output: 'Refinement produced no proposals. Try rephrasing your feedback.' };
          }

          const payload: PendingProposalsPayload = {
            ...entry.payload,
            proposals,
            ...(suggestedBackground ? { suggestedBackground } : {}),
          };

          this.pendingProposalCache.set(sessionId, {
            ...entry,
            payload,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
          });

          return {
            output: `Refined ${proposals.length} proposal(s) based on your feedback. Updated proposals are shown for review.`,
            pendingProposals: payload,
          };
        } catch (err: any) {
          this.logger.error(`refine_proposals tool error: ${err.message}`);
          return { output: `Refinement failed: ${err.message}` };
        }
      }

      case 'delete_folder': {
        const folderId = Number(args.folderId);
        if (!folderId) {
          return { output: 'To delete a folder, provide folderId.' };
        }
        await this.foldersService.remove(projectId, folderId, { id: actorId, sub: null });
        return { output: `Deleted folder #${folderId}.` };
      }

      default:
        this.logger.warn(`AiChatService: unknown tool "${name}"`);
        return { output: `Tool "${name}" is not available.` };
    }
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async resolveJiraCreds(
    userId: number,
  ): Promise<{ token: string; baseUrl: string; userEmail?: string } | undefined> {
    try {
      const user = await this.usersService.loadUserWithJiraToken(userId);
      if (user.jiraToken && user.jiraBaseUrl) {
        return { token: user.jiraToken, baseUrl: user.jiraBaseUrl, userEmail: user.email };
      }
    } catch {
      // user not found or no creds — fall through to env-var credentials
    }
    return undefined;
  }

  private flattenFolderTree(nodes: FolderNode[], depth = 0): { id: number; label: string }[] {
    const result: { id: number; label: string }[] = [];
    for (const node of nodes) {
      result.push({ id: node.id, label: '  '.repeat(depth) + node.name });
      if (node.children.length) {
        result.push(...this.flattenFolderTree(node.children, depth + 1));
      }
    }
    return result;
  }

  private async fetchTestCaseById(
    id: number,
    projectId: number,
  ): Promise<{ id: number; refId: string; title: string; content: string } | null> {
    const rows = await this.dataSource.query<{ id: number; refId: string; title: string; content: string }[]>(
      `SELECT id, "refId", title, content FROM test_cases WHERE id = $1 AND "projectId" = $2 AND "isEmbedded" = false LIMIT 1`,
      [id, projectId],
    );
    return rows[0] ?? null;
  }

  private async fetchTestCaseByRefId(
    refId: string,
    projectId: number,
  ): Promise<{ id: number; refId: string; title: string; content: string } | null> {
    const rows = await this.dataSource.query<{ id: number; refId: string; title: string; content: string }[]>(
      `SELECT id, "refId", title, content FROM test_cases WHERE "refId" = $1 AND "projectId" = $2 AND "isEmbedded" = false LIMIT 1`,
      [refId, projectId],
    );
    return rows[0] ?? null;
  }

  private async fetchFullTestCaseByRefId(refId: string, projectId: number) {
    const rows = await this.dataSource.query<{ id: number }[]>(
      `SELECT id FROM test_cases WHERE "refId" = $1 AND "projectId" = $2 AND "isEmbedded" = false LIMIT 1`,
      [refId, projectId],
    );
    if (!rows[0]?.id) return null;
    return this.testCasesService.findOne(rows[0].id).catch(() => null);
  }

  private buildPageGuideHint(pathname: string): string {
    const p = pathname.trim();
    const exact: Record<string, string> = {
      '/projects': 'Projects list page. Guide the user to open or create projects, then navigate to project modules.',
      '/admin/users': 'Admin users page. Guide user/role administration tasks and access control implications.',
      '/admin/roles': 'Admin roles page. Explain scope-based permissions and role assignment flow.',
      '/settings': 'Settings page. Guide integrations and personal configuration (for example Jira/Confluence credentials).',
    };

    const patterns: Array<{ re: RegExp; guide: string }> = [
      {
        re: /^\/projects\/\d+$/,
        guide: 'Project dashboard page. Explain metrics, recent activity, and where to navigate for test cases, test runs, members, and knowledge.',
      },
      {
        re: /^\/projects\/\d+\/test-cases$/,
        guide: 'Test cases page. Explain folder tree usage, create/edit test cases, filtering/searching, imports, and running coverage checks.',
      },
      {
        re: /^\/projects\/\d+\/test-cases\/new$/,
        guide: 'Create test case page. Explain required fields, Gherkin content, tags/metadata, and how to save.',
      },
      {
        re: /^\/projects\/\d+\/test-cases\/\d+$/,
        guide: 'Test case detail page. Explain how to review steps, metadata, linked runs, and where to edit/move/export.',
      },
      {
        re: /^\/projects\/\d+\/test-cases\/\d+\/edit$/,
        guide: 'Edit test case page. Guide how to update Gherkin, tags, metadata, and avoid accidental scope regressions.',
      },
      {
        re: /^\/projects\/\d+\/folders\/\d+$/,
        guide: 'Folder detail page. Explain background usage, subfolders, test case organization, and .feature import behavior.',
      },
      {
        re: /^\/projects\/\d+\/test-runs$/,
        guide: 'Test runs list page. Explain run statuses, selecting existing runs, and creating a new run.',
      },
      {
        re: /^\/projects\/\d+\/test-runs\/new$/,
        guide: 'New test run page. Explain naming, selecting test cases, and filtering by folder/name/tags.',
      },
      {
        re: /^\/projects\/\d+\/test-runs\/\d+$/,
        guide: 'Test run execution page. Explain step execution statuses, per-step attachments, notes, and Jira posting.',
      },
      {
        re: /^\/projects\/\d+\/embedded-scenarios$/,
        guide: 'Embedded scenarios page. Explain reusable scenario patterns and call("name") usage.',
      },
      {
        re: /^\/projects\/\d+\/generation-profiles$/,
        guide: 'Generation profiles page. Explain profile purpose and when to apply one for AI generation.',
      },
      {
        re: /^\/projects\/\d+\/knowledge$/,
        guide: 'Knowledge page. Explain how product docs are indexed and used by AI-assisted generation/chat.',
      },
      {
        re: /^\/projects\/\d+\/members$/,
        guide: 'Project members page. Explain membership, roles/scopes, and collaboration access setup.',
      },
      {
        re: /^\/projects\/\d+\/cucumber-import$/,
        guide: 'Cucumber import page. Explain source browsing, scenario selection, target folder selection, and import confirmation actions.',
      },
    ];

    const matched = exact[p] ?? patterns.find((x) => x.re.test(p))?.guide;
    const generic = matched
      ? `${matched} Prioritize practical click-by-click guidance for this page.`
      : 'Unknown page route. Ask one concise clarifying question, then provide best-effort guidance.';

    return `[Context: user is currently on route "${p}"]\n[Page guidance: ${generic}]\n\n`;
  }

  private shouldInjectPageGuide(message: string): boolean {
    const m = message.toLowerCase();
    const hints = [
      'how to use',
      'this page',
      'where to click',
      'guide me',
      'walk me through',
      'how do i use',
    ];
    return hints.some((h) => m.includes(h));
  }

  private static readonly SUMMARY_THRESHOLD = 24;
  private static readonly RECENT_KEEP = 10;

  private async compressHistory(messages: AiChatMessage[]): Promise<Content[]> {
    if (messages.length <= AiChatService.SUMMARY_THRESHOLD) {
      return messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));
    }

    const toSummarize = messages.slice(0, messages.length - AiChatService.RECENT_KEEP);
    const recent = messages.slice(messages.length - AiChatService.RECENT_KEEP);

    const summaryText = await this.summarizeMessages(toSummarize);

    const contents: Content[] = [
      { role: 'user', parts: [{ text: `[Earlier conversation summary]\n${summaryText}` }] },
      { role: 'model', parts: [{ text: 'Understood. I have the context from our earlier conversation.' }] },
    ];

    for (const m of recent) {
      contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] });
    }

    return contents;
  }

  private async summarizeMessages(messages: AiChatMessage[]): Promise<string> {
    if (!this.genAI) {
      return messages.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 200)}`).join('\n');
    }
    const transcript = messages
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 500)}`)
      .join('\n');
    try {
      const res = await this.genAI.models.generateContent({
        model: this.MODEL,
        contents: `Summarize the following QA assistant conversation in 3-5 bullet points. Focus on what was discussed, what was found or generated, and any pending actions. Be concise.\n\n${transcript}`,
      });
      return (res.text ?? '').trim() || transcript.slice(0, 800);
    } catch {
      return transcript.slice(0, 800);
    }
  }

  private generateAndSaveTitle(sessionId: number, userMessage: string, assistantReply: string): void {
    if (!this.genAI) return;
    this.genAI.models.generateContent({
      model: this.MODEL,
      contents: `Summarize the following conversation in 4 to 7 words as a concise chat title. Return only the title, no punctuation, no quotes.

User: ${userMessage.slice(0, 300)}
Assistant: ${assistantReply.slice(0, 300)}`,
    }).then((res) => {
      const title = (res.text ?? '').trim().slice(0, 80);
      if (title) return this.sessionRepo.update(sessionId, { title });
    }).catch((err) => {
      this.logger.warn(`Failed to generate session title: ${err.message}`);
    });
  }

  private async reformatGherkin(content: string): Promise<string> {
    try {
      const response = await this.genAI!.models.generateContent({
        model: this.MODEL,
        contents: `Reformat the following Gherkin test case into clean, canonical Gherkin syntax.
Preserve all original steps and intent exactly. Use proper indentation (2 spaces).
Return ONLY the reformatted Gherkin content, no explanation or markdown fences.

${content}`,
      });
      return response.text ?? content;
    } catch (err: any) {
      this.logger.error(`reformatGherkin error: ${err.message}`);
      return content;
    }
  }

  private deduplicateReferences(refs: MessageReference[]): MessageReference[] {
    const map = new Map<number, MessageReference>();
    for (const r of refs) {
      const existing = map.get(r.id);
      if (!existing || (r.similarity ?? 0) > (existing.similarity ?? 0)) {
        map.set(r.id, r);
      }
    }
    return [...map.values()];
  }

  private isExplicitRegenerationRequest(message: string): boolean {
    const m = (message || '').toLowerCase();
    return [
      'regenerate',
      're-generate',
      'generate again',
      'new proposals',
      'refresh proposals',
      'rerun generation',
    ].some((hint) => m.includes(hint));
  }

  private getCachedProposals(sessionId: number): PendingProposalsPayload | undefined {
    const entry = this.pendingProposalCache.get(sessionId);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.pendingProposalCache.delete(sessionId);
      return undefined;
    }
    return entry.payload;
  }

  // ── Mappers ───────────────────────────────────────────────────────────────

  private toSessionDto(s: AiChatSession): ChatSessionDto {
    return { id: s.id, projectId: s.projectId, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt };
  }

  private toMessageDto(m: AiChatMessage, feedbackMap?: Map<number, 'thumbs_up' | 'thumbs_down'>): ChatMessageDto {
    return { id: m.id, role: m.role, content: m.content, references: m.references, knowledgeReferences: m.knowledgeReferences, createdAt: m.createdAt, feedback: feedbackMap?.get(m.id) ?? null };
  }

  // ── Constants ─────────────────────────────────────────────────────────────

  private readonly TOOL_DECLARATIONS: Tool[] = [
    {
      functionDeclarations: [
        {
          name: 'search_test_cases',
          description: 'Semantically search test cases in the project by a free-text query. Returns up to 10 matching test cases with refId, title, status, and priority.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              query: { type: Type.STRING, description: 'Natural language query describing what kind of test cases to find.' },
            },
            required: ['query'],
          },
        },
        {
          name: 'find_related_test_cases',
          description: 'Find test cases semantically similar to an existing test case by its numeric ID.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              testCaseId: { type: Type.NUMBER, description: 'The numeric ID of the test case to find similar ones for.' },
            },
            required: ['testCaseId'],
          },
        },
        {
          name: 'get_test_case',
          description: 'Fetch the full content of a specific test case by its numeric ID or refId (e.g. "TC-12"). Use this before reformatting or analysing a specific test case.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.NUMBER, description: 'Numeric ID of the test case.' },
              refId: { type: Type.STRING, description: 'RefId of the test case, e.g. "TC-12".' },
            },
          },
        },
        {
          name: 'reformat_test_case',
          description: 'Clean up and reformat Gherkin test case content into proper canonical Gherkin syntax.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              content: { type: Type.STRING, description: 'The raw Gherkin content to reformat.' },
            },
            required: ['content'],
          },
        },
        {
          name: 'update_test_case',
          description: 'Prepare a reviewed update for a test case. Use this when the user asks you to improve or change a test case. This does not save immediately; the user must approve the update in the UI before it is applied.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.NUMBER, description: 'Numeric ID of the test case to update. Optional when the user is currently viewing the target test case.' },
              refId: { type: Type.STRING, description: 'RefId of the test case to update, e.g. "TC-12".' },
              title: { type: Type.STRING, description: 'Optional replacement title.' },
              content: { type: Type.STRING, description: 'Optional replacement Gherkin content.' },
              status: { type: Type.STRING, description: 'Optional replacement status: draft, active, or deprecated.' },
              priority: { type: Type.STRING, description: 'Optional replacement priority: low, medium, high, or critical.' },
              isEmbedded: { type: Type.BOOLEAN, description: 'Optional replacement embedded-scenario flag.' },
              reason: { type: Type.STRING, description: 'Optional short explanation of why this change is being proposed.' },
            },
          },
        },
        {
          name: 'search_knowledge',
          description: 'Search the project product knowledge base (documentation, specs, business rules) using a natural language query. Use this when the user asks domain or product questions, or when you need context about how the product works before generating test cases.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              query: { type: Type.STRING, description: 'Natural language query describing what product information to find.' },
            },
            required: ['query'],
          },
        },
        {
          name: 'check_coverage',
          description: 'Search existing test cases for a product area and assess whether test coverage looks sufficient.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              area: { type: Type.STRING, description: 'The product area or feature to check coverage for (e.g. "login", "password reset", "checkout flow").' },
            },
            required: ['area'],
          },
        },
        {
          name: 'suggest_test_run_scenarios',
          description: 'Given a release context or feature description, suggest which existing test cases should be included in a test run.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              context: { type: Type.STRING, description: 'Description of the release, feature, or change being tested.' },
            },
            required: ['context'],
          },
        },
        {
          name: 'list_folders',
          description: 'List all folders available in the current project for placing test cases. Call this when the user has not yet specified a folder or when you need to show them the available options.',
          parameters: {
            type: Type.OBJECT,
            properties: {},
          },
        },
        {
          name: 'create_folder',
          description: 'Create a new folder in the current project. Can create at root or under a parent folder.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              name: {
                type: Type.STRING,
                description: 'Folder name.',
              },
              parentId: {
                type: Type.NUMBER,
                description: 'Optional parent folder ID. Omit to create at root level.',
              },
              description: {
                type: Type.STRING,
                description: 'Optional folder description.',
              },
              background: {
                type: Type.STRING,
                description: 'Optional shared background steps for this folder.',
              },
            },
            required: ['name'],
          },
        },
        {
          name: 'list_generation_profiles',
          description: 'List all generation profiles available in the current project. Generation profiles contain project-specific Gherkin style guidelines. Call this before generating if the user has not specified a profile.',
          parameters: {
            type: Type.OBJECT,
            properties: {},
          },
        },
        {
          name: 'fetch_jira_ticket',
          description: 'Fetch a Jira ticket by ID or URL and return its summary and acceptance criteria. Use this when the user provides a Jira ticket ID (e.g. PROJ-123) or a Jira URL.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              ticketId: {
                type: Type.STRING,
                description: 'The Jira ticket ID, e.g. "PROJ-123". Extract this from the URL if the user provided a Jira URL.',
              },
            },
            required: ['ticketId'],
          },
        },
        {
          name: 'generate_test_cases',
          description: 'Generate Gherkin test cases from acceptance criteria text using AI. Call this only after you have both the AC text AND a confirmed folder ID from the user. The proposals will be shown to the user for review and editing before any test cases are created.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              acText: {
                type: Type.STRING,
                description: 'The acceptance criteria or feature description text to generate test cases from.',
              },
              folderId: {
                type: Type.NUMBER,
                description: 'The numeric ID of the folder where the generated test cases should be placed.',
              },
              folderName: {
                type: Type.STRING,
                description: 'The human-readable name of the folder, for display in the review UI.',
              },
              profileId: {
                type: Type.NUMBER,
                description: 'Optional: the generation profile ID to apply. Omit if the user said none or if no profiles exist.',
              },
              ticketRef: {
                type: Type.STRING,
                description: 'Optional: the Jira ticket ID to attach as metadata on created test cases, e.g. "PROJ-123".',
              },
            },
            required: ['acText', 'folderId', 'folderName'],
          },
        },
        {
          name: 'refine_proposals',
          description: 'Revise the previously generated test case proposals based on user feedback. Call this when the user wants to modify, add to, or remove from the current proposal set — for example "make the scenarios more detailed", "add a negative test", or "remove the last scenario".',
          parameters: {
            type: Type.OBJECT,
            properties: {
              feedback: {
                type: Type.STRING,
                description: 'The user\'s feedback describing what to change in the proposals.',
              },
            },
            required: ['feedback'],
          },
        },
        {
          name: 'delete_test_case',
          description: 'Delete a test case in the current project. Use only when the user explicitly asks for deletion.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              id: {
                type: Type.NUMBER,
                description: 'Numeric ID of the test case to delete.',
              },
              refId: {
                type: Type.STRING,
                description: 'RefId of the test case to delete, e.g. "TC-42".',
              },
            },
          },
        },
        {
          name: 'delete_folder',
          description: 'Delete a folder in the current project by folder ID. Use only when the user explicitly asks for deletion.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              folderId: {
                type: Type.NUMBER,
                description: 'Numeric ID of the folder to delete.',
              },
            },
            required: ['folderId'],
          },
        },
      ],
    },
  ];
}

