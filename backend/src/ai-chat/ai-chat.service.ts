import { Injectable, Logger, ServiceUnavailableException, ForbiddenException, NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DataSource } from 'typeorm';
import { extname } from 'path';
import JSZip from 'jszip';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse: (buffer: Buffer) => Promise<{ text: string }> = require('pdf-parse');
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
import { AssistantHelpGraphService } from './graph/assistant-help-graph.service';
import { LlmModelCardsService } from '../llm-model-cards/llm-model-cards.service';
import { PatchAiChatSessionDto } from './dto/patch-ai-chat-session.dto';
import { AiChatContextFile } from './ai-chat-context-file.entity';
import { StorageService } from '../storage/storage.service';
import { IntentControllerService, IntentSessionState } from './intent-controller.service';
import { WorkflowRunService } from '../workflows/workflow-run.service';
import { AiResponseGuardrailService } from '../common/services/ai-response-guardrail.service';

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

export type StreamEvent =
  | { type: 'token'; data: { text: string } }
  | { type: 'thinking'; data: { text: string; elapsedSeconds: number } }
  | { type: 'status'; data: { text: string } }
  | { type: 'clear_tokens'; data: Record<string, never> }
  | { type: 'flow_state_changed'; data: { state: ChatFlowState; reason?: string; correlationId: string } }
  | { type: 'panel_payload'; data: { panelType: ChatPanelType; panelId: string; correlationId: string; payload: unknown } }
  | { type: 'panel_cleared'; data: { panelType: ChatPanelType; panelId: string; correlationId: string; reason?: string } }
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
  private readonly pendingWorkflowGenerationCache = new Map<number, { acText: string; ticketRef?: string }>();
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

  private isCommandOnlyGenerationRequest(input: string): boolean {
    const text = input.trim().toLowerCase();
    return [
      'generate test cases',
      'generate test case',
      'generate test cases from ac',
      'generate from ac',
      'create test cases',
      'create test case',
    ].includes(text);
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
    private readonly foldersService: FoldersService,
    private readonly profilesService: GenerationProfilesService,
    private readonly jiraService: JiraService,
    private readonly usersService: UsersService,
    private readonly appManualService: AppManualService,
    private readonly testCasesService: TestCasesService,
    private readonly promptComposer: PromptComposerService,
    private readonly intentController: IntentControllerService,
    private readonly workflowRunService: WorkflowRunService,
    private readonly guardrails: AiResponseGuardrailService,
    private readonly chatGraph: ChatGraphService,
    private readonly assistantHelpGraph: AssistantHelpGraphService,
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
    this.pendingWorkflowGenerationCache.delete(sessionId);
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
    const intentDecision = await this.intentController.decide(
      {
        message: routedContent,
        pathname: context?.pathname,
        recentMessages,
        session,
        userId,
      },
      currentIntentState,
    );
    let nextIntentState: IntentSessionState = {
      ...currentIntentState,
      activeIntent: intentDecision.intent,
      lastStableIntent: intentDecision.confidence >= 0.72 ? intentDecision.intent : currentIntentState.lastStableIntent ?? 'assistant_help',
      intentHistory: [
        ...(currentIntentState.intentHistory ?? []),
        { intent: intentDecision.intent, confidence: intentDecision.confidence, at: new Date().toISOString() },
      ].slice(-30),
    };
    if (intentDecision.switchType === 'confirm') {
      nextIntentState = {
        ...nextIntentState,
        pendingAction: {
          type: 'confirm_switch',
          targetIntent: intentDecision.intent,
          reason: intentDecision.reason,
        },
      };
      await this.persistIntentState(sessionId, nextIntentState);
      const reply = `Before switching to ${intentDecision.intent}, please confirm. Reply \"override\" to proceed or continue with your current request.`;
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
    if (intentDecision.switchType === 'auto_switch') {
      nextIntentState.pendingAction = null;
    }
    await this.persistIntentState(sessionId, nextIntentState);
    const correlationId = `chat-${sessionId}-${Date.now()}`;

    if (intentDecision.intent === 'assistant_help') {
      const resolved = await this.llmModelCards.resolveForChat(session, userId);
      const helpReply = await this.assistantHelpGraph.generate(
        sessionId,
        userId,
        session.projectId,
        routedContent,
        { pathname: context?.pathname, resolvedLlm: resolved },
      );
      const guarded = this.guardrails.processText(helpReply);
      const finalReply = guarded.text || 'I can help explain features and workflows. Ask what you want to understand.';
      const assistantMsg = await this.messageRepo.save(
        this.messageRepo.create({
          sessionId,
          role: 'assistant',
          content: finalReply,
          references: null,
          knowledgeReferences: null,
          promptVersion: PROMPT_VERSION,
          usedLlmModelCardId: resolved.snapshot.modelCardId,
          usedLlmProvider: resolved.snapshot.provider,
          usedLlmModelCardLabel: resolved.snapshot.displayName,
        }),
      );
      await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
      yield { type: 'token', data: { text: finalReply } };
      yield { type: 'done', data: { messageId: assistantMsg.id, references: [], knowledgeReferences: [] } };
      return;
    }

    if (intentDecision.mode === 'workflow' && intentDecision.intent === 'test_case_generation') {
      const pending = this.pendingWorkflowGenerationCache.get(sessionId);
      const selectedFolderId = this.extractFolderIdFromMessage(routedContent);

      if (pending && selectedFolderId) {
        const workflowResult = await this.workflowRunService.run({
          workflowType: 'test_case_generation',
          entrypoint: 'chat',
          input: {
            acText: pending.acText,
            folderId: selectedFolderId,
            ...(pending.ticketRef ? { ticketRef: pending.ticketRef } : {}),
          },
          actorUserId: userId,
          projectId: session.projectId,
          sessionId,
        });
        nextIntentState.activeWorkflowRunId = workflowResult.runId;
        await this.persistIntentState(sessionId, nextIntentState);
        if (workflowResult.status === 'failed') {
          nextIntentState.activeWorkflowRunId = null;
          await this.persistIntentState(sessionId, nextIntentState);
          yield { type: 'error', data: { message: workflowResult.error ?? 'Workflow failed' } };
          return;
        }

        const payload = (workflowResult.result ?? {}) as {
          proposals?: ProposedTestCase[];
          suggestedBackground?: string | null;
        };
        const pendingProposals = payload.proposals?.length
          ? {
              proposals: payload.proposals,
              folderId: selectedFolderId,
              folderName: `Folder #${selectedFolderId}`,
              suggestedBackground: payload.suggestedBackground ?? undefined,
            }
          : undefined;

        if (pendingProposals) {
          this.pendingProposalCache.set(sessionId, {
            payload: pendingProposals,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
            acText: pending.acText,
          });
        }
        this.pendingWorkflowGenerationCache.delete(sessionId);

        const reply = pendingProposals
          ? `Prepared ${pendingProposals.proposals.length} proposals for review.`
          : 'Test case generation completed.';
        nextIntentState.activeWorkflowRunId = null;
        await this.persistIntentState(sessionId, nextIntentState);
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
        if (pendingProposals) {
          const panelId = `proposal-review-${sessionId}`;
          yield {
            type: 'panel_payload',
            data: { panelType: 'proposal_review', panelId, correlationId, payload: pendingProposals },
          };
          yield { type: 'flow_state_changed', data: { state: 'PROPOSAL_REVIEW_PENDING', correlationId } };
        }
        yield {
          type: 'done',
          data: { messageId: assistantMsg.id, references: [], knowledgeReferences: [], pendingProposals },
        };
        return;
      }

      if (this.isCommandOnlyGenerationRequest(routedContent)) {
        const reply = 'Paste acceptance criteria first, then choose a target folder.';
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

      this.pendingWorkflowGenerationCache.set(sessionId, { acText: routedContent });
      const folderTree = await this.foldersService.findTree(session.projectId);
      const options = this.flattenFolderOptions(folderTree);

      if (!options.length) {
        const reply = 'No folders found in this project. Create a folder first, then retry generation.';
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

      const reply = 'Choose a folder for these generated test cases.';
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
      const panelId = `folder-picker-${sessionId}`;
      yield {
        type: 'panel_payload',
        data: { panelType: 'folder_picker', panelId, correlationId, payload: options },
      };
      yield { type: 'flow_state_changed', data: { state: 'FOLDER_SELECTION_REQUIRED', correlationId } };
      yield {
        type: 'done',
        data: { messageId: assistantMsg.id, references: [], knowledgeReferences: [], pendingFolderOptions: options },
      };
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
      yield {
        type: 'panel_payload',
        data: {
          panelType: 'document_context',
          panelId,
          correlationId,
          payload: sessionContextFiles.map((f) => ({ id: f.id, name: f.name, scope: f.scope, contentLength: f.contentLength })),
        },
      };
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
        allowedToolNames: intentDecision.mode === 'simple' ? AiChatService.SIMPLE_LANE_ALLOWED_TOOLS : undefined,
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
        if (activePanel) {
          yield {
            type: 'panel_cleared',
            data: {
              panelType: activePanel.panelType,
              panelId: activePanel.panelId,
              correlationId,
              reason: 'replaced_by_interrupt',
            },
          };
          activePanel = null;
        }
        if (this.isPendingProposalsPayload(payload)) {
          this.pendingProposalCache.set(sessionId, {
            payload,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
            acText: enrichedContent,
            ...(cachedEntry?.profileId !== undefined ? { profileId: cachedEntry.profileId } : {}),
          });
          const panelId = `proposal-review-${sessionId}`;
          activePanel = { panelType: 'proposal_review', panelId };
          yield {
            type: 'panel_payload',
            data: { panelType: 'proposal_review', panelId, correlationId, payload },
          };
          yield { type: 'flow_state_changed', data: { state: 'PROPOSAL_REVIEW_PENDING', correlationId } };
        } else if (this.isPendingJiraQualityPayload(payload)) {
          this.pendingJiraQualityCache.set(sessionId, {
            quality: payload,
            expiresAt: Date.now() + AiChatService.PROPOSAL_CACHE_TTL_MS,
          });
          const panelId = `jira-quality-${sessionId}`;
          activePanel = { panelType: 'jira_quality', panelId };
          yield {
            type: 'panel_payload',
            data: { panelType: 'jira_quality', panelId, correlationId, payload },
          };
          yield { type: 'flow_state_changed', data: { state: 'JIRA_QUALITY_READY', correlationId } };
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
        if (activePanel) {
          yield {
            type: 'panel_cleared',
            data: {
              panelType: activePanel.panelType,
              panelId: activePanel.panelId,
              correlationId,
              reason: 'replaced_by_jira_quality',
            },
          };
        }
        const panelId = `jira-quality-${sessionId}`;
        activePanel = { panelType: 'jira_quality', panelId };
        yield {
          type: 'panel_payload',
          data: { panelType: 'jira_quality', panelId, correlationId, payload: quality },
        };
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
      yield {
        type: 'panel_payload',
        data: {
          panelType: 'folder_picker',
          panelId,
          correlationId,
          payload: finalPendingFolderOptions,
        },
      };
      yield { type: 'flow_state_changed', data: { state: 'FOLDER_SELECTION_REQUIRED', correlationId } };
    } else if (finalPendingTestRun) {
      const panelId = `test-run-${sessionId}`;
      yield {
        type: 'panel_payload',
        data: {
          panelType: 'test_run_review',
          panelId,
          correlationId,
          payload: finalPendingTestRun,
        },
      };
      yield { type: 'flow_state_changed', data: { state: 'CLARIFICATION_REQUIRED', correlationId } };
    } else if (finalPendingTestCaseUpdate) {
      const panelId = `test-case-update-${sessionId}`;
      yield {
        type: 'panel_payload',
        data: {
          panelType: 'test_case_update_review',
          panelId,
          correlationId,
          payload: finalPendingTestCaseUpdate,
        },
      };
      yield { type: 'flow_state_changed', data: { state: 'CLARIFICATION_REQUIRED', correlationId } };
    } else if (finalJiraPanelPayload) {
      const panelId = `jira-quality-${sessionId}`;
      yield {
        type: 'panel_payload',
        data: {
          panelType: 'jira_quality',
          panelId,
          correlationId,
          payload: finalJiraPanelPayload,
        },
      };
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
