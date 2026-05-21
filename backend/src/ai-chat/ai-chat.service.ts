import { Injectable, Logger, ServiceUnavailableException, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DataSource } from 'typeorm';
import { EmbeddingService } from '../embedding/embedding.service';
import { ProductKnowledgeService } from '../product-knowledge/product-knowledge.service';
import { AiGenerationService, ProposedTestCase } from '../ai-generation/ai-generation.service';
import { FoldersService } from '../folders/folders.service';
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
import { LlmModelCardsService } from '../llm-model-cards/llm-model-cards.service';
import { PatchAiChatSessionDto } from './dto/patch-ai-chat-session.dto';

export interface ChatSessionDto {
  id: number;
  projectId: number;
  title: string | null;
  selectedModelCardId: number | null;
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
  usedLlmModelCardId?: number | null;
  usedLlmProvider?: string | null;
  usedLlmModelCardLabel?: string | null;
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

export type PendingJiraQualityPayload = import('@testsaurus/shared').JiraQualityResult;

export interface SendMessageResult {
  reply: string;
  references: MessageReference[];
  knowledgeReferences: KnowledgeReference[];
  messageId: number;
  pendingProposals?: PendingProposalsPayload;
  pendingFolderOptions?: FolderOption[];
  pendingTestRun?: PendingTestRunPayload;
  pendingTestCaseUpdate?: PendingTestCaseUpdatePayload;
  pendingJiraQuality?: PendingJiraQualityPayload;
}

export type StreamEvent =
  | { type: 'token'; data: { text: string } }
  | { type: 'thinking'; data: { text: string; elapsedSeconds: number } }
  | { type: 'status'; data: { text: string } }
  | { type: 'clear_tokens'; data: Record<string, never> }
  | { type: 'done'; data: Omit<SendMessageResult, 'reply'> }
  | { type: 'interrupt'; data: { payload: PendingProposalsPayload | PendingJiraQualityPayload } }
  | { type: 'error'; data: { message: string } }
  | { type: 'jira_quality_check'; data: { quality: PendingJiraQualityPayload } };

@Injectable()
export class AiChatService {
  private readonly logger = new Logger(AiChatService.name);

  private readonly pendingProposalCache = new Map<number, {
    payload: PendingProposalsPayload;
    expiresAt: number;
    acText: string;
    profileId?: number;
  }>();
  private readonly pendingJiraQualityCache = new Map<number, {
    quality: PendingJiraQualityPayload;
    expiresAt: number;
  }>();
  private static readonly PROPOSAL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

  private isPendingProposalsPayload(payload: unknown): payload is PendingProposalsPayload {
    if (!payload || typeof payload !== 'object') return false;
    const value = payload as Partial<PendingProposalsPayload>;
    return Array.isArray(value.proposals) && typeof value.folderName === 'string' && typeof value.folderId === 'number';
  }

  private isPendingJiraQualityPayload(payload: unknown): payload is PendingJiraQualityPayload {
    if (!payload || typeof payload !== 'object') return false;
    const value = payload as Partial<PendingJiraQualityPayload>;
    return typeof value.readiness === 'string'
      && typeof value.generationMode === 'string'
      && typeof value.ticketId === 'string'
      && !!value.score
      && typeof value.score.total === 'number';
  }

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
    private readonly llmModelCards: LlmModelCardsService,
    @InjectRepository(AiChatSession)
    private readonly sessionRepo: Repository<AiChatSession>,
    @InjectRepository(AiChatMessage)
    private readonly messageRepo: Repository<AiChatMessage>,
    @InjectRepository(AiChatFeedback)
    private readonly feedbackRepo: Repository<AiChatFeedback>,
  ) {}

  get isEnabled(): boolean {
    return this.chatGraph.isReady;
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

  async patchSession(sessionId: number, userId: number, body: PatchAiChatSessionDto): Promise<ChatSessionDto> {
    if (body.selectedModelCardId === undefined) {
      throw new BadRequestException('Body must include selectedModelCardId (number or null)');
    }
    await this.llmModelCards.setSessionModel(sessionId, userId, body.selectedModelCardId);
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    return this.toSessionDto(session);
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
    if (!this.chatGraph.isReady) {
      throw new ServiceUnavailableException('AI chat is still initializing');
    }
    if (!(await this.llmModelCards.isChatLlmAvailable())) {
      throw new ServiceUnavailableException(
        'AI chat is not configured. Set a platform default model card and provider API keys, or set GOOGLE_API_KEY as a fallback.',
      );
    }

    const message = await this.messageRepo.findOne({ where: { id: messageId }, relations: { session: true } });
    if (!message) throw new NotFoundException('Message not found');
    if (message.session.userId !== userId) throw new ForbiddenException('Not your session');
    if (message.role !== 'assistant') throw new ForbiddenException('Can only regenerate assistant messages');

    const session = message.session;

    const history = await this.messageRepo.find({
      where: { sessionId: session.id },
      order: { createdAt: 'ASC' },
    });
    const msgIndex = history.findIndex((m) => m.id === messageId);
    const historyBeforeRegen = msgIndex > 0 ? history.slice(0, msgIndex) : history.slice(0, -1);

    await this.messageRepo.remove(message);

    // The last item in historyBeforeRegen is the user message to regenerate from
    const lastUserMsg = historyBeforeRegen[historyBeforeRegen.length - 1];
    if (!lastUserMsg || lastUserMsg.role !== 'user') {
      throw new ServiceUnavailableException('No user message to regenerate from');
    }
    const historyWithoutLastUser = historyBeforeRegen.slice(0, -1);

    const jiraCreds = await this.resolveJiraCreds(userId);
    const systemPrompt = await this.promptComposer.compose({ userMessage: lastUserMsg.content, pathname: undefined });
    const cachedQuality = this.pendingJiraQualityCache.get(session.id);
    const pendingJiraQuality = cachedQuality && cachedQuality.expiresAt > Date.now() ? cachedQuality.quality : undefined;

    const resolved = await this.llmModelCards.resolveForChat(session, userId);

    let reply = '';
    let references: MessageReference[] = [];
    let knowledgeReferences: KnowledgeReference[] = [];
    let pendingProposals: PendingProposalsPayload | undefined;
    let pendingFolderOptions: FolderOption[] | undefined;
    let pendingTestRun: PendingTestRunPayload | undefined;
    let pendingTestCaseUpdate: PendingTestCaseUpdatePayload | undefined;

    for await (const event of this.chatGraph.stream(
      session.id,
      lastUserMsg.content,
      systemPrompt,
      historyWithoutLastUser,
      { projectId: session.projectId, actorId: userId, jiraCreds, pendingJiraQuality },
      resolved,
    )) {
      if (event.type === 'token') {
        reply += event.data.text;
      } else if (event.type === 'thinking') {
        // Thinking blocks are streamed to UI only; do not persist into assistant reply content.
      } else if (event.type === 'done') {
        references = event.data.references ?? [];
        knowledgeReferences = event.data.knowledgeReferences ?? [];
        pendingProposals = event.data.pendingProposals;
        pendingFolderOptions = event.data.pendingFolderOptions;
        pendingTestRun = event.data.pendingTestRun;
        pendingTestCaseUpdate = event.data.pendingTestCaseUpdate;
      } else if (event.type === 'error') {
        throw new ServiceUnavailableException(event.data.message);
      }
    }

    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId: session.id,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
        promptVersion: PROMPT_VERSION,
        usedLlmModelCardId: resolved.snapshot.modelCardId,
        usedLlmProvider: resolved.snapshot.provider,
        usedLlmModelCardLabel: resolved.snapshot.displayName,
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
    this.pendingJiraQualityCache.delete(sessionId);
  }

  // ── Send message ──────────────────────────────────────────────────────────

  async *sendMessageStream(
    sessionId: number,
    userId: number,
    content: string,
    context?: { testCaseId?: number; pathname?: string },
  ): AsyncGenerator<StreamEvent> {
    if (!this.chatGraph.isReady) {
      yield { type: 'error', data: { message: 'AI chat is still initializing' } };
      return;
    }
    if (!(await this.llmModelCards.isChatLlmAvailable())) {
      yield {
        type: 'error',
        data: {
          message:
            'AI chat is not configured. Set a platform default model card and provider API keys, or set GOOGLE_API_KEY as a fallback.',
        },
      };
      return;
    }

    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) { yield { type: 'error', data: { message: 'Session not found' } }; return; }
    if (session.userId !== userId) { yield { type: 'error', data: { message: 'Not your session' } }; return; }

    const resolved = await this.llmModelCards.resolveForChat(session, userId);

    const history = await this.messageRepo.find({ where: { sessionId }, order: { createdAt: 'ASC' } });
    await this.messageRepo.save(this.messageRepo.create({ sessionId, role: 'user', content }));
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
    const cachedQuality = this.pendingJiraQualityCache.get(sessionId);
    const pendingJiraQuality = cachedQuality && cachedQuality.expiresAt > Date.now() ? cachedQuality.quality : undefined;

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
        pendingJiraQuality,
        acText: cachedEntry?.acText,
        profileId: cachedEntry?.profileId,
      },
      resolved,
    )) {
      if (event.type === 'token') {
        fullReply += event.data.text;
        yield event;
      } else if (event.type === 'thinking') {
        yield event;
      } else if (event.type === 'status') {
        yield event;
      } else if (event.type === 'interrupt') {
        interrupted = true;
        const payload = (event as any).data?.payload;
        if (this.isPendingProposalsPayload(payload)) {
          this.pendingProposalCache.set(sessionId, {
            payload,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
            acText: enrichedContent,
            ...(cachedEntry?.profileId !== undefined ? { profileId: cachedEntry.profileId } : {}),
          });
        } else if (this.isPendingJiraQualityPayload(payload)) {
          this.pendingJiraQualityCache.set(sessionId, {
            quality: payload,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
          });
        }
        yield event as any;
        return;
      } else if (event.type === 'jira_quality_check') {
        // Cache the quality result and yield it alongside the done event
        const quality = (event as any).data.quality as PendingJiraQualityPayload;
        this.pendingJiraQualityCache.set(sessionId, {
          quality,
          expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
        });
        yield event as any;
      } else if (event.type === 'done') {
        doneData = event.data;
        if (event.data.pendingJiraQuality) {
          this.pendingJiraQualityCache.set(sessionId, {
            quality: event.data.pendingJiraQuality,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
          });
        }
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
        usedLlmModelCardId: resolved.snapshot.modelCardId,
        usedLlmProvider: resolved.snapshot.provider,
        usedLlmModelCardLabel: resolved.snapshot.displayName,
      }),
    );

    await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
    if (!session.title) {
      this.chatGraph.generateTitle(sessionId, userId, content, fullReply).then((title) => {
        if (title) this.sessionRepo.update(sessionId, { title });
      });
    }

    // Include cached Jira quality result in the done event
    const finalCachedQuality = this.pendingJiraQualityCache.get(sessionId);
    const finalPendingJiraQuality = finalCachedQuality && finalCachedQuality.expiresAt > Date.now() ? finalCachedQuality.quality : undefined;

    yield {
      type: 'done',
      data: {
        ...doneData,
        messageId: assistantMsg.id,
        ...(finalPendingJiraQuality ? { pendingJiraQuality: finalPendingJiraQuality } : {}),
      } as Omit<SendMessageResult, 'reply'>,
    };
  }

  // ── Resume after interrupt ────────────────────────────────────────────────

  async *resumeMessageStream(
    sessionId: number,
    userId: number,
    decision: 'approved' | 'rejected',
  ): AsyncGenerator<StreamEvent> {
    if (!this.chatGraph.isReady) {
      yield { type: 'error', data: { message: 'AI chat is still initializing' } };
      return;
    }
    if (!(await this.llmModelCards.isChatLlmAvailable())) {
      yield {
        type: 'error',
        data: {
          message:
            'AI chat is not configured. Set a platform default model card and provider API keys, or set GOOGLE_API_KEY as a fallback.',
        },
      };
      return;
    }

    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) { yield { type: 'error', data: { message: 'Session not found' } }; return; }
    if (session.userId !== userId) { yield { type: 'error', data: { message: 'Not your session' } }; return; }

    const resolved = await this.llmModelCards.resolveForChat(session, userId);

    let fullReply = '';
    let doneData: Omit<SendMessageResult, 'reply'> | null = null;

    for await (const event of this.chatGraph.resume(sessionId, decision, resolved, userId)) {
      if (event.type === 'token') {
        fullReply += event.data.text;
        yield event;
      } else if (event.type === 'thinking') {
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
        usedLlmModelCardId: resolved.snapshot.modelCardId,
        usedLlmProvider: resolved.snapshot.provider,
        usedLlmModelCardLabel: resolved.snapshot.displayName,
      }),
    );

    await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
    yield { type: 'done', data: { ...doneData, messageId: assistantMsg.id } };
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
      // fall through — user not found or no creds
    }
    return undefined;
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

  private buildPageGuideHint(pathname: string): string {
    const p = pathname.trim();
    const exact: Record<string, string> = {
      '/projects': 'Projects list page. Guide the user to open or create projects, then navigate to project modules.',
      '/admin/users': 'Admin users page. Guide user/role administration tasks and access control implications.',
      '/admin/roles': 'Admin roles page. Explain scope-based permissions and role assignment flow.',
      '/settings': 'Settings page. Guide integrations and personal configuration (for example Jira/Confluence credentials).',
    };

    const patterns: Array<{ re: RegExp; guide: string }> = [
      { re: /^\/projects\/\d+$/, guide: 'Project dashboard page. Explain metrics, recent activity, and where to navigate for test cases, test runs, members, and knowledge.' },
      { re: /^\/projects\/\d+\/test-cases$/, guide: 'Test cases page. Explain folder tree usage, create/edit test cases, filtering/searching, imports, and running coverage checks.' },
      { re: /^\/projects\/\d+\/test-cases\/new$/, guide: 'Create test case page. Explain required fields, Gherkin content, tags/metadata, and how to save.' },
      { re: /^\/projects\/\d+\/test-cases\/\d+$/, guide: 'Test case detail page. Explain how to review steps, metadata, linked runs, and where to edit/move/export.' },
      { re: /^\/projects\/\d+\/test-cases\/\d+\/edit$/, guide: 'Edit test case page. Guide how to update Gherkin, tags, metadata, and avoid accidental scope regressions.' },
      { re: /^\/projects\/\d+\/folders\/\d+$/, guide: 'Folder detail page. Explain background usage, subfolders, test case organization, and .feature import behavior.' },
      { re: /^\/projects\/\d+\/test-runs$/, guide: 'Test runs list page. Explain run statuses, selecting existing runs, and creating a new run.' },
      { re: /^\/projects\/\d+\/test-runs\/new$/, guide: 'New test run page. Explain naming, selecting test cases, and filtering by folder/name/tags.' },
      { re: /^\/projects\/\d+\/test-runs\/\d+$/, guide: 'Test run execution page. Explain step execution statuses, per-step attachments, notes, and Jira posting.' },
      { re: /^\/projects\/\d+\/embedded-scenarios$/, guide: 'Embedded scenarios page. Explain reusable scenario patterns and call("name") usage.' },
      { re: /^\/projects\/\d+\/generation-profiles$/, guide: 'Generation profiles page. Explain profile purpose and when to apply one for AI generation.' },
      { re: /^\/projects\/\d+\/knowledge$/, guide: 'Knowledge page. Explain how product docs are indexed and used by AI-assisted generation/chat.' },
      { re: /^\/projects\/\d+\/members$/, guide: 'Project members page. Explain membership, roles/scopes, and collaboration access setup.' },
      { re: /^\/projects\/\d+\/cucumber-import$/, guide: 'Cucumber import page. Explain source browsing, scenario selection, target folder selection, and import confirmation actions.' },
    ];

    const matched = exact[p] ?? patterns.find((x) => x.re.test(p))?.guide;
    const generic = matched
      ? `${matched} Prioritize practical click-by-click guidance for this page.`
      : 'Unknown page route. Ask one concise clarifying question, then provide best-effort guidance.';

    return `[Context: user is currently on route "${p}"]\n[Page guidance: ${generic}]\n\n`;
  }

  private shouldInjectPageGuide(message: string): boolean {
    const m = message.toLowerCase();
    return ['how to use', 'this page', 'where to click', 'guide me', 'walk me through', 'how do i use'].some((h) => m.includes(h));
  }

  private deduplicateReferences(refs: MessageReference[]): MessageReference[] {
    const map = new Map<number, MessageReference>();
    for (const r of refs) {
      const existing = map.get(r.id);
      if (!existing || (r.similarity ?? 0) > (existing.similarity ?? 0)) map.set(r.id, r);
    }
    return [...map.values()];
  }

  // ── Mappers ───────────────────────────────────────────────────────────────

  private toSessionDto = (s: AiChatSession): ChatSessionDto => ({
    id: s.id,
    projectId: s.projectId,
    title: s.title,
    selectedModelCardId: s.selectedModelCardId ?? null,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  });

  private toMessageDto(m: AiChatMessage, feedbackMap?: Map<number, 'thumbs_up' | 'thumbs_down'>): ChatMessageDto {
    return {
      id: m.id,
      role: m.role,
      content: m.content,
      references: m.references,
      knowledgeReferences: m.knowledgeReferences,
      createdAt: m.createdAt,
      feedback: feedbackMap?.get(m.id) ?? null,
      usedLlmModelCardId: m.usedLlmModelCardId,
      usedLlmProvider: m.usedLlmProvider,
      usedLlmModelCardLabel: m.usedLlmModelCardLabel,
    };
  }
}
