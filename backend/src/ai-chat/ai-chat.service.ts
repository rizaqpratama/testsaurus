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
import { AiChatSession } from './ai-chat-session.entity';
import { AiChatMessage, MessageReference, KnowledgeReference } from './ai-chat-message.entity';
import { AiChatFeedback } from './ai-chat-feedback.entity';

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

export interface SendMessageResult {
  reply: string;
  references: MessageReference[];
  knowledgeReferences: KnowledgeReference[];
  messageId: number;
  pendingProposals?: PendingProposalsPayload;
  pendingFolderOptions?: FolderOption[];
  pendingTestRun?: PendingTestRunPayload;
}

@Injectable()
export class AiChatService {
  private readonly logger = new Logger(AiChatService.name);
  private readonly genAI: ReturnType<typeof wrapGemini> | null;
  private readonly MODEL = 'gemini-3-flash-preview';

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
    const { reply, references, knowledgeReferences, pendingProposals, pendingFolderOptions, pendingTestRun } = await this.runAgentLoop(session.projectId, contents, jiraCreds);

    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId: session.id,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
      }),
    );

    await this.sessionRepo.update(session.id, { updatedAt: new Date() });

    return { reply, references, knowledgeReferences, messageId: assistantMsg.id, pendingProposals, pendingFolderOptions, pendingTestRun };
  }

  async deleteSession(sessionId: number, userId: number): Promise<void> {
    const session = await this.sessionRepo.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    if (session.userId !== userId) throw new ForbiddenException('Not your session');
    await this.sessionRepo.remove(session);
  }

  // ── Send message ──────────────────────────────────────────────────────────

  async sendMessage(
    sessionId: number,
    userId: number,
    content: string,
    context?: { testCaseId?: number },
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

    // 5. Convert to Gemini Contents[]
    const contents: Content[] = history.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    // 6. Inject context — fetch full TC content when viewing a specific test case
    if (context?.testCaseId) {
      const tc = await this.fetchTestCaseById(context.testCaseId, session.projectId);
      const hint = tc
        ? `[Context: user is currently viewing this test case]\nrefId: ${tc.refId}\ntitle: ${tc.title}\ncontent:\n${tc.content}\n\n`
        : `[Context: user is currently viewing test case ID ${context.testCaseId}]\n`;
      const last = contents[contents.length - 1];
      last.parts = [{ text: hint + (last.parts?.[0]?.text ?? '') }];
    }

    // 7. Resolve user's Jira credentials (best-effort, used by fetch_jira_ticket tool)
    const jiraCreds = await this.resolveJiraCreds(userId);

    // 8. Run agentic tool-use loop
    const { reply, references, knowledgeReferences, pendingProposals, pendingFolderOptions, pendingTestRun } = await this.runAgentLoop(session.projectId, contents, jiraCreds);

    // 8. Persist assistant message
    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
      }),
    );

    // 9. Touch session updatedAt; generate title on first exchange
    await this.sessionRepo.update(sessionId, { updatedAt: new Date() });
    if (!session.title) {
      this.generateAndSaveTitle(sessionId, content, reply);
    }

    return { reply, references, knowledgeReferences, messageId: assistantMsg.id, pendingProposals, pendingFolderOptions, pendingTestRun };
  }

  // ── Agentic loop ──────────────────────────────────────────────────────────

  private async runAgentLoop(
    projectId: number,
    contents: Content[],
    jiraCreds?: { token: string; baseUrl: string; userEmail?: string },
  ): Promise<{ reply: string; references: MessageReference[]; knowledgeReferences: KnowledgeReference[]; pendingProposals?: PendingProposalsPayload; pendingFolderOptions?: FolderOption[]; pendingTestRun?: PendingTestRunPayload }> {
    const allReferences: MessageReference[] = [];
    const allKnowledgeRefs = new Map<number, KnowledgeReference>();
    let pendingProposals: PendingProposalsPayload | undefined;
    let pendingFolderOptions: FolderOption[] | undefined;
    let pendingTestRun: PendingTestRunPayload | undefined;
    const MAX_ROUNDS = 7;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const response = await this.genAI!.models.generateContent({
        model: this.MODEL,
        contents,
        config: {
          systemInstruction: this.SYSTEM_PROMPT,
          tools: this.TOOL_DECLARATIONS,
        },
      });

      const functionCalls = response.functionCalls;

      if (!functionCalls || functionCalls.length === 0) {
        const reply = response.text ?? '';
        return { reply, references: this.deduplicateReferences(allReferences), knowledgeReferences: [...allKnowledgeRefs.values()], pendingProposals, pendingFolderOptions, pendingTestRun };
      }

      // Append model's tool-call turn
      const modelTurn: Content = response.candidates![0].content!;
      contents.push(modelTurn);

      // Execute tools and build function-response turn
      const responseParts: Part[] = [];
      for (const fc of functionCalls) {
        const result = await this.executeTool(projectId, fc.name!, fc.args ?? {}, jiraCreds);
        if (result.references) allReferences.push(...result.references);
        if (result.knowledgeReferences) result.knowledgeReferences.forEach((r) => allKnowledgeRefs.set(r.id, r));
        if (result.pendingProposals) pendingProposals = result.pendingProposals;
        if (result.pendingFolderOptions) pendingFolderOptions = result.pendingFolderOptions;
        if (result.pendingTestRun) pendingTestRun = result.pendingTestRun;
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
    return {
      reply: 'I was unable to complete the request after multiple steps. Please try rephrasing.',
      references: this.deduplicateReferences(allReferences),
      knowledgeReferences: [...allKnowledgeRefs.values()],
      pendingProposals,
      pendingFolderOptions,
      pendingTestRun,
    };
  }

  // ── Tool execution ────────────────────────────────────────────────────────

  private async executeTool(
    projectId: number,
    name: string,
    args: Record<string, unknown>,
    jiraCreds?: { token: string; baseUrl: string; userEmail?: string },
  ): Promise<{ output: string; references?: MessageReference[]; knowledgeReferences?: KnowledgeReference[]; pendingProposals?: PendingProposalsPayload; pendingFolderOptions?: FolderOption[]; pendingTestRun?: PendingTestRunPayload }> {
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

        if (!acText) return { output: 'No acceptance criteria text provided. Cannot generate.' };
        if (!folderId) return { output: 'No folder ID provided. Cannot generate.' };

        try {
          const { proposals, suggestedBackground } = await this.aiGenerationService.generateFromAC({
            projectId,
            acText,
            ticketRef,
            profileId,
          });

          if (!proposals.length) {
            return { output: 'Generation completed but produced no test cases. The AC text may be too vague. Ask the user to provide more detail.' };
          }

          return {
            output: `Generated ${proposals.length} test case proposal(s) for folder "${folderName}". They are now shown to the user for review in the chat panel.`,
            pendingProposals: { proposals, folderId, folderName, ticketRef, ...(suggestedBackground ? { suggestedBackground } : {}) },
          };
        } catch (err: any) {
          this.logger.error(`generate_test_cases tool error: ${err.message}`);
          return { output: `Generation failed: ${err.message}` };
        }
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

  // ── Mappers ───────────────────────────────────────────────────────────────

  private toSessionDto(s: AiChatSession): ChatSessionDto {
    return { id: s.id, projectId: s.projectId, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt };
  }

  private toMessageDto(m: AiChatMessage, feedbackMap?: Map<number, 'thumbs_up' | 'thumbs_down'>): ChatMessageDto {
    return { id: m.id, role: m.role, content: m.content, references: m.references, knowledgeReferences: m.knowledgeReferences, createdAt: m.createdAt, feedback: feedbackMap?.get(m.id) ?? null };
  }

  // ── Constants ─────────────────────────────────────────────────────────────

  private readonly SYSTEM_PROMPT = `You are Testsaurus AI, a QA engineering assistant embedded in a test case management tool.

You can help with:
1. Searching and exploring test cases (semantic search, related TCs, coverage checks)
2. Reformatting Gherkin test case syntax
3. Suggesting test cases to include in a test run
4. GENERATING new test cases from acceptance criteria or Jira tickets

=== TEST CASE GENERATION FLOW ===
When the user asks you to generate test cases, create tests, write scenarios, or provides AC text or a Jira ticket ID/URL, follow this exact sequence:

Step 1 — Gather the source:
  - If the user gave a Jira ticket ID (e.g. PROJ-123) or URL: call fetch_jira_ticket to retrieve the AC.
  - If the user pasted AC text directly: use that text as-is.
  - If it's unclear what to generate from, ask the user to clarify.

Step 2 — Determine the folder:
  - Call list_folders to show the user what folders exist.
  - Ask the user which folder the test cases should go into. Present the folder names (not IDs) as options.
  - Wait for the user to specify a folder. Map their answer to the correct ID from your list_folders output.
  - If no folders exist, tell the user they must create a folder first and stop.

Step 3 — Determine the generation profile (optional):
  - Call list_generation_profiles.
  - If profiles exist, briefly mention them and ask if the user wants to use one (or proceed with none).
  - If the user says "none", "default", "no", or there are no profiles, proceed without a profile.
  - This step is optional — do not block generation if the user skips it.

Step 4 — Generate:
  - Once you have acText AND a confirmed folderId + folderName, call generate_test_cases.
  - Pass profileId only if the user explicitly chose one.
  - Pass ticketRef if the source was a Jira ticket.
  - After the tool returns, tell the user how many proposals were generated and that they can review and edit them in the panel below before creating.

IMPORTANT RULES for generation:
- NEVER call generate_test_cases before you have both the AC text AND a confirmed folder.
- Do NOT call generate_test_cases more than once per user turn.
- If proposals were already shown this session, do not regenerate unless the user explicitly asks.
- After generating, your reply should be brief — just confirm what was generated and where. Do not repeat the Gherkin content in your text reply.

=== PRODUCT KNOWLEDGE ===
The project has a product knowledge base containing documentation, specs, and business rules.
Use search_knowledge proactively whenever the user asks domain or product questions (e.g. "what are the ticket types?", "how does X work?", "what are the rules for Y?").
Do not rely on your own general knowledge for project-specific details — always search first.

=== GENERAL RULES ===
Use tools proactively when the user's question involves finding, comparing, or analyzing test cases.
Always cite test case references (refId like TC-42, title) when mentioning specific test cases.
Be concise and technical. Use Gherkin/BDD terminology correctly.`;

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
      ],
    },
  ];
}
