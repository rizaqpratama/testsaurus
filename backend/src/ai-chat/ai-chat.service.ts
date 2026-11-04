import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import JSZip from 'jszip';
import { extname } from 'path';
import { DataSource, Repository } from 'typeorm';
import { AiGenerationService, ProposedTestCase } from '../ai-generation/ai-generation.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { GenerationProfilesService } from '../generation-profiles/generation-profiles.service';
import { IdentityFacade } from '../identity/public/identity.facade';
import { JiraService } from '../jira/jira.service';
import { ProductKnowledgeService } from '../product-knowledge/product-knowledge.service';
import { CatalogCasesFacade } from '../test-management/public/catalog-cases.facade';
import { FolderCatalogFacade } from '../test-management/public/folder-catalog.facade';
import { FolderNode } from '../test-management/public/folder-catalog.types';
import { AiChatFeedback } from './ai-chat-feedback.entity';
import { AiChatMessage, KnowledgeReference, MessageReference } from './ai-chat-message.entity';
import { AiChatSession } from './ai-chat-session.entity';
import { AppManualService } from './app-manual.service';
import { ChatGraphService } from './graph/chat-graph.service';
import { PromptComposerService } from './prompt-composer.service';
import { PROMPT_VERSION } from './prompt-skills';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse: (buffer: Buffer) => Promise<{ text: string }> = require('pdf-parse');

import { LlmModelCardsService } from '../llm-model-cards/llm-model-cards.service';
import { StorageService } from '../storage/storage.service';
import { AiChatContextFile } from './ai-chat-context-file.entity';
import { PatchAiChatSessionDto } from './dto/patch-ai-chat-session.dto';
import { IntentSessionState } from './intent-controller.service';

import { AiResponseGuardrailService } from '../common/services/ai-response-guardrail.service';
import { ParentChatGraphService, ParentChatRouteDecision } from './graph/parent-chat-graph.service';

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
export type ChatFlowState =
  | 'IDLE'
  | 'NEEDS_SOURCE'
  | 'JIRA_QUALITY_READY'
  | 'FOLDER_SELECTION_REQUIRED'
  | 'GENERATING_PROPOSALS'
  | 'PROPOSAL_REVIEW_PENDING'
  | 'CLARIFICATION_REQUIRED'
  | 'DOCUMENT_CONTEXT_READY'
  | 'ERROR';

export type ChatPanelType =
  | 'jira_quality'
  | 'folder_picker'
  | 'proposal_review'
  | 'clarification'
  | 'document_context'
  | 'test_run_review'
  | 'test_case_update_review';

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

export interface JiraSubgraphGenerateResult {
  proposals: ProposedTestCase[];
  suggestedBackground: string | null;
  references: MessageReference[];
  jiraQualityResult?: PendingJiraQualityPayload;
  selectedFolderId?: number;
}

export type StreamEvent =
  | { type: 'token'; data: { text: string } }
  | { type: 'thinking'; data: { text: string; elapsedSeconds: number } }
  | { type: 'status'; data: { text: string } }
  | { type: 'clear_tokens'; data: Record<string, never> }
  | { type: 'flow_state_changed'; data: { state: ChatFlowState; reason?: string; correlationId: string } }
  | { type: 'done'; data: Omit<SendMessageResult, 'reply'> }
  | {
    type: 'interrupt';
    data: {
      interruptType: ChatPanelType;
      payload: unknown;
      correlationId?: string;
      panelId?: string;
    };
  }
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
  private static readonly SIMPLE_LANE_ALLOWED_TOOLS = [
    'search_test_cases',
    'find_related_test_cases',
    'get_test_case',
    'reformat_test_case',
    'search_knowledge',
    'check_coverage',
  ];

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

  private toInterruptEvent(
    interruptType: ChatPanelType,
    payload: unknown,
    correlationId: string,
    panelId: string,
  ): StreamEvent {
    return {
      type: 'interrupt',
      data: {
        interruptType,
        payload,
        correlationId,
        panelId,
      },
    };
  }

  private isJiraProceedApprovalText(input: string): boolean {
    const text = input.trim().toLowerCase();
    if (!text) return false;

    // Respect explicit negative intent first.
    if (/(^|\b)(no|not now|don't|do not|stop|cancel|wait|hold off|not yet)(\b|$)/i.test(text)) {
      return false;
    }

    return [
      /\bproceed\b/i,
      /\bgo ahead\b/i,
      /\bcontinue\b/i,
      /\bproceed with (the )?generation\b/i,
      /\bgenerate (them|it|now|please)?\b/i,
      /\byes\b.*\bgenerate\b/i,
    ].some((pattern) => pattern.test(text));
  }

  private mapJiraApprovalToRoutingCommand(
    input: string,
    pendingJiraQuality?: PendingJiraQualityPayload,
  ): string {
    if (!pendingJiraQuality) return input;
    if (!this.isJiraProceedApprovalText(input)) return input;

    const ticketId = pendingJiraQuality.ticketId;
    const mode = pendingJiraQuality.generationMode;
    if (!ticketId || mode === 'BLOCKED') return input;

    if (pendingJiraQuality.readiness === 'READY_FOR_TEST_GENERATION' && mode === 'FULL') {
      return `[QC READY] Generate full test cases for ${ticketId}`;
    }
    return `[QC PARTIAL:${mode}] Generate test cases for ${ticketId}`;
  }

  private extractFolderIdFromMessage(input: string): number | null {
    const match = input.match(/\(id:\s*(\d+)\)/i) ?? input.match(/\bfolder(?:\s+id)?[:\s#-]*(\d+)\b/i);
    if (!match) return null;
    const id = Number(match[1]);
    return Number.isFinite(id) && id > 0 ? id : null;
  }

  

  private flattenFolderOptions(nodes: FolderNode[], depth = 0): FolderOption[] {
    const result: FolderOption[] = [];
    for (const node of nodes) {
      result.push({ id: node.id, name: node.name, depth });
      if (node.children?.length) result.push(...this.flattenFolderOptions(node.children, depth + 1));
    }
    return result;
  }

  constructor(
    private readonly config: ConfigService,
    private readonly embeddingService: EmbeddingService,
    private readonly knowledgeService: ProductKnowledgeService,
    private readonly dataSource: DataSource,
    private readonly aiGenerationService: AiGenerationService,
    private readonly foldersService: FolderCatalogFacade,
    private readonly profilesService: GenerationProfilesService,
    private readonly jiraService: JiraService,
    private readonly usersService: IdentityFacade,
    private readonly appManualService: AppManualService,
    private readonly testCasesService: CatalogCasesFacade,
    private readonly promptComposer: PromptComposerService,
private readonly parentChatGraph: ParentChatGraphService,
    private readonly guardrails: AiResponseGuardrailService,
    private readonly chatGraph: ChatGraphService,
    private readonly llmModelCards: LlmModelCardsService,
    private readonly storage: StorageService,
    @InjectRepository(AiChatSession)
    private readonly sessionRepo: Repository<AiChatSession>,
    @InjectRepository(AiChatMessage)
    private readonly messageRepo: Repository<AiChatMessage>,
    @InjectRepository(AiChatFeedback)
    private readonly feedbackRepo: Repository<AiChatFeedback>,
    @InjectRepository(AiChatContextFile)
    private readonly contextFileRepo: Repository<AiChatContextFile>,
  ) {}

  get isEnabled(): boolean {
    return this.chatGraph.isReady;
  }

  private readIntentState(session: AiChatSession): IntentSessionState {
    return {
      activeIntent: session.activeIntent ?? undefined,
      activeWorkflowRunId: session.activeWorkflowRunId ?? undefined,
      pendingAction: (session.pendingAction as any) ?? null,
      intentHistory: Array.isArray(session.intentHistory) ? session.intentHistory : [],
      lastStableIntent: session.lastStableIntent ?? undefined,
    };
  }

  private async persistIntentState(sessionId: number, next: IntentSessionState): Promise<void> {
    await this.sessionRepo.update(sessionId, {
      activeIntent: next.activeIntent ?? null,
      activeWorkflowRunId: next.activeWorkflowRunId ?? null,
      pendingAction: next.pendingAction ?? null,
      intentHistory: (next.intentHistory ?? []) as any,
      lastStableIntent: next.lastStableIntent ?? null,
    });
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

  async listContextFiles(sessionId: number, userId: number) {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.userId !== userId) throw new ForbiddenException('Not your session');
    return this.contextFileRepo.find({
      where: { sessionId, userId },
      order: { createdAt: 'DESC' },
    });
  }

  async uploadContextFile(
    sessionId: number,
    userId: number,
    file: Express.Multer.File,
  ) {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.userId !== userId) throw new ForbiddenException('Not your session');
    if (!file) throw new BadRequestException('file is required');

    const extractedText = await this.extractContextText(file.buffer, file.mimetype, file.originalname);
    const key = `ai-chat-context/${sessionId}/${Date.now()}-${file.originalname}`;
    await this.storage.upload(file.buffer, key, file.mimetype);

    const row = await this.contextFileRepo.save(this.contextFileRepo.create({
      sessionId,
      projectId: session.projectId,
      userId,
      name: file.originalname,
      mimeType: file.mimetype,
      scope: 'session_temp',
      storedFileKey: key,
      extractedText,
      contentLength: extractedText.length,
      promotedKnowledgeDocumentId: null,
    }));
    return row;
  }

  async deleteContextFile(sessionId: number, fileId: number, userId: number): Promise<void> {
    const row = await this.contextFileRepo.findOne({ where: { id: fileId, sessionId, userId } });
    if (!row) throw new NotFoundException('Context file not found');
    if (row.storedFileKey) {
      await this.storage.delete(row.storedFileKey).catch(() => undefined);
    }
    await this.contextFileRepo.remove(row);
  }

  async promoteContextFile(
    sessionId: number,
    fileId: number,
    userId: number,
    body?: { name?: string; description?: string },
  ) {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.userId !== userId) throw new ForbiddenException('Not your session');
    const row = await this.contextFileRepo.findOne({ where: { id: fileId, sessionId, userId } });
    if (!row) throw new NotFoundException('Context file not found');

    const doc = await this.knowledgeService.createFromText(session.projectId, {
      name: body?.name?.trim() || row.name,
      description: body?.description,
      content: row.extractedText,
    } as any);

    row.scope = 'project_knowledge';
    row.promotedKnowledgeDocumentId = doc.id;
    await this.contextFileRepo.save(row);
    return { contextFile: row, knowledgeDocument: doc };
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

    const guardedRegenerated = this.guardrails.processText(reply);
    const finalReply = guardedRegenerated.text;
    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId: session.id,
        role: 'assistant',
        content: finalReply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
        promptVersion: PROMPT_VERSION,
        usedLlmModelCardId: resolved.snapshot.modelCardId,
        usedLlmProvider: resolved.snapshot.provider,
        usedLlmModelCardLabel: resolved.snapshot.displayName,
      }),
    );

    await this.sessionRepo.update(session.id, { updatedAt: new Date() });

    return { reply: finalReply, references, knowledgeReferences, messageId: assistantMsg.id, pendingProposals, pendingFolderOptions, pendingTestRun, pendingTestCaseUpdate };
  }

  async deleteSession(sessionId: number, userId: number): Promise<void> {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.userId !== userId) throw new ForbiddenException('Not your session');
    await this.sessionRepo.remove(session);
    this.pendingProposalCache.delete(sessionId);
    this.pendingJiraQualityCache.delete(sessionId);
  }

  async generateFromJiraSubgraph(
    projectId: number,
    userId: number,
    body: { ticketId: string; folderId?: number; profileId?: number },
  ): Promise<JiraSubgraphGenerateResult> {
    const jiraTicketId = body.ticketId.trim().toUpperCase();
    if (!jiraTicketId) {
      throw new BadRequestException('ticketId is required');
    }

    const jiraCreds = await this.resolveJiraCreds(userId);
    const result = await this.parentChatGraph.runJiraPipeline({
      jiraTicketId,
      projectId,
      actorId: userId,
      jiraCreds: jiraCreds ?? undefined,
      profileId: body.profileId,
      folderId: body.folderId,
    });

    const references = (result.references ?? []).map((r: any) => ({
      id: r.id,
      refId: r.refId ?? `TC-${r.id}`,
      title: r.title ?? '',
      similarity: r.similarity,
    })) as MessageReference[];

    return {
      proposals: result.generatedProposals ?? [],
      // Jira subgraph state currently does not expose suggestedBackground.
      suggestedBackground: null,
      references,
      jiraQualityResult: result.jiraQualityResult as PendingJiraQualityPayload | undefined,
      selectedFolderId: result.selectedFolderId,
    };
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

    const history = await this.messageRepo.find({ where: { sessionId }, order: { createdAt: 'ASC' } });
    await this.messageRepo.save(this.messageRepo.create({ sessionId, role: 'user', content }));

    // Build enriched user message with context hints
    const cachedQuality = this.pendingJiraQualityCache.get(sessionId);
    const pendingJiraQuality = cachedQuality && cachedQuality.expiresAt > Date.now() ? cachedQuality.quality : undefined;
    const routedContent = this.mapJiraApprovalToRoutingCommand(content, pendingJiraQuality);
    const currentIntentState = this.readIntentState(session);
    const recentMessages = history.slice(-5).map((m) => `${m.role}: ${m.content.slice(0, 240)}`);
    const routeDecision = await this.parentChatGraph.decideRoute(
      {
        message: routedContent,
        pathname: context?.pathname,
        recentMessages,
        session,
        userId,
        currentState: currentIntentState,
      },
    );
    let nextIntentState: IntentSessionState = routeDecision.nextIntentState;
    if (routeDecision.intentDecision.switchType === 'confirm') {
      await this.persistIntentState(sessionId, nextIntentState);
      const reply = routeDecision.confirmReply
        ?? `Before switching to ${routeDecision.intentDecision.intent}, please confirm. Reply "override" to proceed or continue with your current request.`;
      const assistantMsg = await this.messageRepo.save(this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: reply,
        references: null,
        knowledgeReferences: null,
        promptVersion: PROMPT_VERSION,
      }));
      yield { type: 'token', data: { text: reply } };
      yield { type: 'done', data: { messageId: assistantMsg.id, references: [], knowledgeReferences: [] } };
      return;
    }
    if (routeDecision.intentDecision.switchType === 'auto_switch') {
      nextIntentState.pendingAction = null;
    }
    await this.persistIntentState(sessionId, nextIntentState);
    const correlationId = `chat-${sessionId}-${Date.now()}`;

if (routeDecision.lane === 'jira_pipeline') {
      yield* this.handleJiraPipelineStream(sessionId, userId, session, routedContent, correlationId, routeDecision);
      return;
    }

    if (routeDecision.lane === 'coverage_pipeline') {
      yield* this.handleCoveragePipelineStream(sessionId, userId, session, routedContent, correlationId, routeDecision);
      return;
    }

    if (routeDecision.lane === 'automation_task') {
      const reply = 'Automation planning is not yet available. This feature will allow creating and executing automated test plans in a future update.';
      const assistantMsg = await this.messageRepo.save(this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: reply,
        references: null,
        knowledgeReferences: null,
        promptVersion: PROMPT_VERSION,
      }));
      await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
      yield { type: 'token', data: { text: reply } };
      yield { type: 'done', data: { messageId: assistantMsg.id, references: [], knowledgeReferences: [] } };
      return;
}

    const resolved = await this.llmModelCards.resolveForChat(session, userId);
    const jiraCreds = await this.resolveJiraCreds(userId);
    const systemPrompt = await this.promptComposer.compose({ userMessage: routedContent, pathname: context?.pathname });

    let enrichedContent = routedContent;
    if (context?.testCaseId) {
      const tc = await this.fetchTestCaseById(context.testCaseId, session.projectId);
      if (tc) {
        enrichedContent = `[Context: user is currently viewing this test case]\nrefId: ${tc.refId}\ntitle: ${tc.title}\ncontent:\n${tc.content}\n\n${routedContent}`;
      }
    }
    if (context?.pathname && this.shouldInjectPageGuide(content)) {
      enrichedContent = this.buildPageGuideHint(context.pathname) + enrichedContent;
    }
    const sessionContextFiles = await this.contextFileRepo.find({
      where: { sessionId, userId, scope: 'session_temp' },
      order: { createdAt: 'DESC' },
      take: 5,
    });
    if (sessionContextFiles.length > 0) {
      const contextBlock = sessionContextFiles
        .map((f) => `# ${f.name}\n${f.extractedText.slice(0, 4000)}`)
        .join('\n\n---\n\n');
      enrichedContent = `[Context: attached session documents]\n${contextBlock}\n\n${enrichedContent}`;
    }
    const manualHint = this.appManualService.getContextForPrompt(content, context?.pathname);
    if (manualHint) enrichedContent = manualHint + enrichedContent;

    // Retrieve pending proposals for the refine_proposals tool
    const cachedEntry = this.pendingProposalCache.get(sessionId);
    const pendingProposals = cachedEntry && cachedEntry.expiresAt > Date.now() ? cachedEntry.payload : undefined;
    let activePanel: { panelType: ChatPanelType; panelId: string } | null = null;

    yield { type: 'flow_state_changed', data: { state: 'IDLE', correlationId } };
    if (sessionContextFiles.length > 0) {
      const panelId = `document-context-${sessionId}`;
      activePanel = { panelType: 'document_context', panelId };
      yield this.toInterruptEvent(
        'document_context',
        sessionContextFiles.map((f) => ({ id: f.id, name: f.name, scope: f.scope, contentLength: f.contentLength })),
        correlationId,
        panelId,
      );
      yield { type: 'flow_state_changed', data: { state: 'DOCUMENT_CONTEXT_READY', correlationId } };
    }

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
        allowedToolNames: undefined,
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
        if (activePanel) activePanel = null;
        if (this.isPendingProposalsPayload(payload)) {
          this.pendingProposalCache.set(sessionId, {
            payload,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
            acText: enrichedContent,
            ...(cachedEntry?.profileId !== undefined ? { profileId: cachedEntry.profileId } : {}),
          });
          const panelId = `proposal-review-${sessionId}`;
          activePanel = { panelType: 'proposal_review', panelId };
          yield this.toInterruptEvent('proposal_review', payload, correlationId, panelId);
          yield { type: 'flow_state_changed', data: { state: 'PROPOSAL_REVIEW_PENDING', correlationId } };
        } else if (this.isPendingJiraQualityPayload(payload)) {
          this.pendingJiraQualityCache.set(sessionId, {
            quality: payload,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
          });
          const panelId = `jira-quality-${sessionId}`;
          activePanel = { panelType: 'jira_quality', panelId };
          yield this.toInterruptEvent('jira_quality', payload, correlationId, panelId);
          yield { type: 'flow_state_changed', data: { state: 'JIRA_QUALITY_READY', correlationId } };
        }
        return;
      } else if (event.type === 'jira_quality_check') {
        // Cache the quality result and yield it alongside the done event
        const quality = (event as any).data.quality as PendingJiraQualityPayload;
        this.pendingJiraQualityCache.set(sessionId, {
          quality,
          expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
        });
        if (activePanel) activePanel = null;
        const panelId = `jira-quality-${sessionId}`;
        activePanel = { panelType: 'jira_quality', panelId };
        yield this.toInterruptEvent('jira_quality', quality, correlationId, panelId);
        yield { type: 'flow_state_changed', data: { state: 'JIRA_QUALITY_READY', correlationId } };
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

    const guarded = this.guardrails.processText(fullReply);
    const finalReply = guarded.text;
    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: finalReply,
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
      this.chatGraph.generateTitle(sessionId, userId, content, finalReply).then((title) => {
        if (title) this.sessionRepo.update(sessionId, { title });
      });
    }

    // Include cached Jira quality result in the done event
    const finalCachedQuality = this.pendingJiraQualityCache.get(sessionId);
    const finalPendingJiraQuality = finalCachedQuality && finalCachedQuality.expiresAt > Date.now() ? finalCachedQuality.quality : undefined;
    const finalPendingFolderOptions = doneData?.pendingFolderOptions;
    const finalPendingTestRun = doneData?.pendingTestRun;
    const finalPendingTestCaseUpdate = doneData?.pendingTestCaseUpdate;
    const finalJiraPanelPayload = doneData?.pendingJiraQuality ?? finalPendingJiraQuality;

    if (finalPendingFolderOptions?.length) {
      const panelId = `folder-picker-${sessionId}`;
      yield this.toInterruptEvent('folder_picker', finalPendingFolderOptions, correlationId, panelId);
      yield { type: 'flow_state_changed', data: { state: 'FOLDER_SELECTION_REQUIRED', correlationId } };
    } else if (finalPendingTestRun) {
      const panelId = `test-run-${sessionId}`;
      yield this.toInterruptEvent('test_run_review', finalPendingTestRun, correlationId, panelId);
      yield { type: 'flow_state_changed', data: { state: 'CLARIFICATION_REQUIRED', correlationId } };
    } else if (finalPendingTestCaseUpdate) {
      const panelId = `test-case-update-${sessionId}`;
      yield this.toInterruptEvent('test_case_update_review', finalPendingTestCaseUpdate, correlationId, panelId);
      yield { type: 'flow_state_changed', data: { state: 'CLARIFICATION_REQUIRED', correlationId } };
    } else if (finalJiraPanelPayload) {
      const panelId = `jira-quality-${sessionId}`;
      yield this.toInterruptEvent('jira_quality', finalJiraPanelPayload, correlationId, panelId);
      yield {
        type: 'flow_state_changed',
        data: {
          state: finalJiraPanelPayload.readiness === 'NOT_READY' ? 'CLARIFICATION_REQUIRED' : 'JIRA_QUALITY_READY',
          correlationId,
        },
      };
    }

    yield {
      type: 'done',
      data: {
        ...doneData,
        messageId: assistantMsg.id,
        ...(finalPendingJiraQuality ? { pendingJiraQuality: finalPendingJiraQuality } : {}),
      } as Omit<SendMessageResult, 'reply'>,
    };
    yield { type: 'flow_state_changed', data: { state: 'IDLE', correlationId } };
  }

  // ── Resume after interrupt ────────────────────────────────────────────────

  private async *handleJiraPipelineStream(
    sessionId: number,
    userId: number,
    session: AiChatSession,
    routedContent: string,
    correlationId: string,
    routeDecision: ParentChatRouteDecision,
  ): AsyncGenerator<StreamEvent> {
    const resolved = await this.llmModelCards.resolveForChat(session, userId);
    const jiraCreds = await this.resolveJiraCreds(userId);

    const ticketMatch = routedContent.match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)/i) ?? routedContent.match(/([A-Z][A-Z0-9_]+-\d+)/i);
    const jiraTicketId = ticketMatch ? ticketMatch[1].toUpperCase() : undefined;

    if (!jiraTicketId) {
      const reply = 'Please provide a Jira ticket ID (e.g., PROJ-123) so I can generate test cases from it.';
      const assistantMsg = await this.messageRepo.save(this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: reply,
        references: null,
        knowledgeReferences: null,
        promptVersion: PROMPT_VERSION,
        usedLlmModelCardId: resolved.snapshot.modelCardId,
        usedLlmProvider: resolved.snapshot.provider,
        usedLlmModelCardLabel: resolved.snapshot.displayName,
      }));
      await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
      yield { type: 'token', data: { text: reply } };
      yield { type: 'done', data: { messageId: assistantMsg.id, references: [], knowledgeReferences: [] } };
      return;
    }

    try {
      const result = await this.parentChatGraph.runJiraPipeline({
        jiraTicketId,
        projectId: session.projectId,
        actorId: userId,
        jiraCreds: jiraCreds ?? undefined,
      });

      const proposals = result.generatedProposals;
      const references = (result.references ?? []).map((r: any) => ({
        id: r.id,
        refId: r.refId ?? `TC-${r.id}`,
        title: r.title ?? '',
        similarity: r.similarity,
      })) as MessageReference[];

      if (result.jiraQualityResult) {
        this.pendingJiraQualityCache.set(sessionId, {
          quality: result.jiraQualityResult as PendingJiraQualityPayload,
          expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
        });
        yield {
          type: 'jira_quality_check',
          data: { quality: result.jiraQualityResult as PendingJiraQualityPayload },
        };
      }

      const reply = proposals?.length
        ? `Prepared ${proposals.length} test case proposals from ${jiraTicketId}.`
        : `Could not generate test cases from ${jiraTicketId}. Please check the ticket ID and try again.`;

      const assistantMsg = await this.messageRepo.save(this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: null,
        promptVersion: PROMPT_VERSION,
        usedLlmModelCardId: resolved.snapshot.modelCardId,
        usedLlmProvider: resolved.snapshot.provider,
        usedLlmModelCardLabel: resolved.snapshot.displayName,
      }));
      await this.sessionRepo.update(sessionId, { updatedAt: new Date() });

      yield { type: 'token', data: { text: reply } };

      if (proposals?.length) {
        const pendingProposals: PendingProposalsPayload = {
          proposals,
          folderId: result.selectedFolderId ?? 0,
          folderName: result.selectedFolderId ? `Folder #${result.selectedFolderId}` : '',
          ticketRef: jiraTicketId,
        };
        this.pendingProposalCache.set(sessionId, {
          payload: pendingProposals,
          expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
          acText: routedContent,
        });
        const panelId = `proposal-review-${sessionId}`;
        yield this.toInterruptEvent('proposal_review', pendingProposals, correlationId, panelId);
        yield { type: 'flow_state_changed', data: { state: 'PROPOSAL_REVIEW_PENDING', correlationId } };
        yield { type: 'done', data: { messageId: assistantMsg.id, references, knowledgeReferences: [], pendingProposals } };
      } else {
        yield { type: 'done', data: { messageId: assistantMsg.id, references, knowledgeReferences: [] } };
      }
    } catch (err: any) {
      this.logger.error(`Jira pipeline error: ${err.message}`);
      const reply = `An error occurred while processing ${jiraTicketId}: ${err.message}`;
      const assistantMsg = await this.messageRepo.save(this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: reply,
        references: null,
        knowledgeReferences: null,
        promptVersion: PROMPT_VERSION,
      }));
      await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
      yield { type: 'token', data: { text: reply } };
      yield { type: 'done', data: { messageId: assistantMsg.id, references: [], knowledgeReferences: [] } };
    }
  }

  private async *handleCoveragePipelineStream(
    sessionId: number,
    userId: number,
    session: AiChatSession,
    routedContent: string,
    correlationId: string,
    _routeDecision: ParentChatRouteDecision,
  ): AsyncGenerator<StreamEvent> {
    const resolved = await this.llmModelCards.resolveForChat(session, userId);

    try {
      const result = await this.parentChatGraph.runCoveragePipeline({
        coverageQuery: routedContent,
        projectId: session.projectId,
        actorId: userId,
      });

      const references = (result.references ?? []).map((r: any) => ({
        id: r.id,
        refId: r.refId ?? `TC-${r.id}`,
        title: r.title ?? '',
        similarity: r.similarity,
      })) as MessageReference[];

      const summary = result.coverageSummary ?? 'Coverage analysis complete.';
      const reply = summary;

      const assistantMsg = await this.messageRepo.save(this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: null,
        promptVersion: PROMPT_VERSION,
        usedLlmModelCardId: resolved.snapshot.modelCardId,
        usedLlmProvider: resolved.snapshot.provider,
        usedLlmModelCardLabel: resolved.snapshot.displayName,
      }));
      await this.sessionRepo.update(sessionId, { updatedAt: new Date() });

      yield { type: 'token', data: { text: reply } };
      yield { type: 'done', data: { messageId: assistantMsg.id, references, knowledgeReferences: [] } };
    } catch (err: any) {
      this.logger.error(`Coverage pipeline error: ${err.message}`);
      const reply = `An error occurred during coverage analysis: ${err.message}`;
      const assistantMsg = await this.messageRepo.save(this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: reply,
        references: null,
        knowledgeReferences: null,
        promptVersion: PROMPT_VERSION,
      }));
      await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
      yield { type: 'token', data: { text: reply } };
      yield { type: 'done', data: { messageId: assistantMsg.id, references: [], knowledgeReferences: [] } };
    }
  }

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

    const guardedResume = this.guardrails.processText(fullReply);
    const finalReply = guardedResume.text;
    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: finalReply,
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
  ): Promise<{ token: string; userEmail?: string } | undefined> {
    try {
      const creds = await this.usersService.resolveJiraCredentials(userId);
      if (creds) {
        return { token: creds.token, userEmail: creds.userEmail };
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

  private async extractContextText(
    buffer: Buffer,
    mimeType: string,
    filename: string,
  ): Promise<string> {
    const ext = extname(filename).toLowerCase();
    if (mimeType === 'application/pdf' || ext === '.pdf') {
      const parsed = await pdfParse(buffer);
      const text = parsed.text?.trim();
      if (!text) throw new BadRequestException('PDF file appears empty');
      return text;
    }
    if (
      mimeType.startsWith('text/')
      || ext === '.md'
      || ext === '.markdown'
      || ext === '.txt'
    ) {
      return buffer.toString('utf-8');
    }
    if (
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      || ext === '.docx'
    ) {
      const zip = await JSZip.loadAsync(buffer);
      const xml = await zip.file('word/document.xml')?.async('string');
      if (!xml) throw new BadRequestException('Invalid DOCX file');
      const text = xml
        .replace(/<w:p[^>]*>/g, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text) throw new BadRequestException('DOCX file appears empty');
      return text;
    }
    throw new BadRequestException('Unsupported file type. Accepted: pdf, docx, md, txt');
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
