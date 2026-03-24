import { Injectable, Logger, ServiceUnavailableException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GoogleGenAI, Content, Part, Tool, Type } from '@google/genai';
import { DataSource } from 'typeorm';
import { EmbeddingService } from '../embedding/embedding.service';
import { ProductKnowledgeService } from '../product-knowledge/product-knowledge.service';
import { AiChatSession } from './ai-chat-session.entity';
import { AiChatMessage, MessageReference } from './ai-chat-message.entity';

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
  createdAt: Date;
}

export interface SessionWithMessagesDto extends ChatSessionDto {
  messages: ChatMessageDto[];
}

export interface SendMessageResult {
  reply: string;
  references: MessageReference[];
  messageId: number;
}

@Injectable()
export class AiChatService {
  private readonly logger = new Logger(AiChatService.name);
  private readonly genAI: GoogleGenAI | null;
  private readonly MODEL = 'gemini-2.5-flash';

  constructor(
    private readonly config: ConfigService,
    private readonly embeddingService: EmbeddingService,
    private readonly knowledgeService: ProductKnowledgeService,
    private readonly dataSource: DataSource,
    @InjectRepository(AiChatSession)
    private readonly sessionRepo: Repository<AiChatSession>,
    @InjectRepository(AiChatMessage)
    private readonly messageRepo: Repository<AiChatMessage>,
  ) {
    const apiKey = config.get<string>('GOOGLE_API_KEY');
    this.genAI = apiKey ? new GoogleGenAI({ apiKey }) : null;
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

    return {
      ...this.toSessionDto(session),
      messages: messages.map(this.toMessageDto),
    };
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

    // 3. Auto-title from first message
    if (!session.title) {
      await this.sessionRepo.update(sessionId, { title: content.slice(0, 80) });
    }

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

    // 7. Run agentic tool-use loop
    const { reply, references } = await this.runAgentLoop(session.projectId, contents);

    // 8. Persist assistant message
    const assistantMsg = await this.messageRepo.save(
      this.messageRepo.create({
        sessionId,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
      }),
    );

    // 9. Touch session updatedAt
    await this.sessionRepo.update(sessionId, { updatedAt: new Date() });

    return { reply, references, messageId: assistantMsg.id };
  }

  // ── Agentic loop ──────────────────────────────────────────────────────────

  private async runAgentLoop(
    projectId: number,
    contents: Content[],
  ): Promise<{ reply: string; references: MessageReference[] }> {
    const allReferences: MessageReference[] = [];
    const MAX_ROUNDS = 5;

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
        return { reply, references: this.deduplicateReferences(allReferences) };
      }

      // Append model's tool-call turn
      const modelTurn: Content = response.candidates![0].content!;
      contents.push(modelTurn);

      // Execute tools and build function-response turn
      const responseParts: Part[] = [];
      for (const fc of functionCalls) {
        const result = await this.executeTool(projectId, fc.name!, fc.args ?? {});
        if (result.references) allReferences.push(...result.references);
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
    };
  }

  // ── Tool execution ────────────────────────────────────────────────────────

  private async executeTool(
    projectId: number,
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ output: string; references?: MessageReference[] }> {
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
        return { output, references };
      }

      default:
        this.logger.warn(`AiChatService: unknown tool "${name}"`);
        return { output: `Tool "${name}" is not available.` };
    }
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

  private toMessageDto(m: AiChatMessage): ChatMessageDto {
    return { id: m.id, role: m.role, content: m.content, references: m.references, createdAt: m.createdAt };
  }

  // ── Constants ─────────────────────────────────────────────────────────────

  private readonly SYSTEM_PROMPT = `You are Testsaurus AI, a QA engineering assistant embedded in a test case management tool.
You help QA engineers:
- Search and explore test cases using semantic search
- Find test cases related to a specific existing test case
- Reformat messy Gherkin syntax into clean, canonical Gherkin
- Assess test coverage for a given product area and identify gaps
- Suggest which test cases to include in a test run for a release or feature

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
      ],
    },
  ];
}
