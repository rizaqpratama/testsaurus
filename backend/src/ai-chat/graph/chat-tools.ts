import { tool } from '@langchain/core/tools';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { z } from 'zod';
import { LangGraphRunnableConfig } from '@langchain/langgraph';
import { DataSource } from 'typeorm';
import { EmbeddingService } from '../../embedding/embedding.service';
import { ProductKnowledgeService } from '../../product-knowledge/product-knowledge.service';
import { AiGenerationService } from '../../ai-generation/ai-generation.service';
import { FoldersService, FolderNode } from '../../folders/folders.service';
import { GenerationProfilesService } from '../../generation-profiles/generation-profiles.service';
import { JiraService } from '../../jira/jira.service';
import { TestCasesService } from '../../test-cases/test-cases.service';
import {
  PendingProposalsPayload,
  FolderOption,
  PendingTestRunPayload,
  PendingTestCaseUpdatePayload,
} from '../ai-chat.service';
import { MessageReference, KnowledgeReference } from '../ai-chat-message.entity';
import type { ResolvedLlmForChat } from '../../llm-model-cards/llm-model-cards.service';

export interface ChatToolServices {
  embeddingService: EmbeddingService;
  knowledgeService: ProductKnowledgeService;
  aiGenerationService: AiGenerationService;
  foldersService: FoldersService;
  profilesService: GenerationProfilesService;
  jiraService: JiraService;
  testCasesService: TestCasesService;
  dataSource: DataSource;
  resolveChatModel: (config: LangGraphRunnableConfig) => Promise<BaseChatModel>;
}

/** Per-request values injected via config.configurable when invoking the graph. */
export interface ChatToolConfigurable {
  thread_id: string;
  projectId: number;
  sessionId: number;
  actorId: number;
  userMessage?: string;
  activeTestCaseId?: number;
  jiraCreds?: { token: string; baseUrl: string; userEmail?: string };
  /** Populated on subsequent turns after generate_test_cases fired. */
  pendingProposals?: PendingProposalsPayload;
  acText?: string;
  profileId?: number;
  __resolvedChatLlm?: ResolvedLlmForChat;
}

/** Marker embedded in generate_test_cases output so run_tools can interrupt. */
export const INTERRUPT_MARKER = '__needs_interrupt';

export interface ToolSideEffects {
  references?: MessageReference[];
  knowledgeReferences?: KnowledgeReference[];
  pendingProposals?: PendingProposalsPayload;
  pendingFolderOptions?: FolderOption[];
  pendingTestRun?: PendingTestRunPayload;
  pendingTestCaseUpdate?: PendingTestCaseUpdatePayload;
  [INTERRUPT_MARKER]?: boolean;
}

/** Encode side-effect payload into the tool return string so the run_tools node can extract it. */
function withSideEffects(output: string, effects: ToolSideEffects): string {
  return JSON.stringify({ output, ...effects });
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function flattenFolderTree(nodes: FolderNode[], depth = 0): { id: number; label: string }[] {
  const result: { id: number; label: string }[] = [];
  for (const node of nodes) {
    result.push({ id: node.id, label: '  '.repeat(depth) + node.name });
    if (node.children.length) result.push(...flattenFolderTree(node.children, depth + 1));
  }
  return result;
}

async function fetchTestCaseById(
  dataSource: DataSource,
  id: number,
  projectId: number,
): Promise<{ id: number; refId: string; title: string; content: string } | null> {
  const rows = await dataSource.query<{ id: number; refId: string; title: string; content: string }[]>(
    `SELECT id, "refId", title, content FROM test_cases WHERE id = $1 AND "projectId" = $2 AND "isEmbedded" = false LIMIT 1`,
    [id, projectId],
  );
  return rows[0] ?? null;
}

async function fetchTestCaseByRefId(
  dataSource: DataSource,
  refId: string,
  projectId: number,
): Promise<{ id: number; refId: string; title: string; content: string } | null> {
  const rows = await dataSource.query<{ id: number; refId: string; title: string; content: string }[]>(
    `SELECT id, "refId", title, content FROM test_cases WHERE "refId" = $1 AND "projectId" = $2 AND "isEmbedded" = false LIMIT 1`,
    [refId, projectId],
  );
  return rows[0] ?? null;
}

function isExplicitRegenerationRequest(message: string): boolean {
  const m = (message ?? '').toLowerCase();
  return ['regenerate', 're-generate', 'generate again', 'new proposals', 'refresh proposals', 'rerun generation'].some(
    (hint) => m.includes(hint),
  );
}

// ── Factory ───────────────────────────────────────────────────────────────────

export function makeChatTools(services: ChatToolServices) {
  const {
    embeddingService,
    knowledgeService,
    aiGenerationService,
    foldersService,
    profilesService,
    jiraService,
    testCasesService,
    dataSource,
    resolveChatModel,
  } = services;

  const searchTestCases = tool(
    async ({ query }, config) => {
      const { projectId } = config!.configurable as ChatToolConfigurable;
      const hits = await embeddingService.searchByText(projectId, query, 10);
      const references: MessageReference[] = hits.map((h) => ({
        id: h.id, refId: h.refId, title: h.title, similarity: h.similarity,
      }));
      const output = hits.length
        ? hits.map((h) => `${h.refId}: ${h.title} [${h.status}/${h.priority}] (similarity: ${Number(h.similarity).toFixed(2)})`).join('\n')
        : 'No test cases found matching that query.';
      return withSideEffects(output, { references });
    },
    {
      name: 'search_test_cases',
      description: 'Semantically search test cases in the project by a free-text query. Returns up to 10 matching test cases with refId, title, status, and priority.',
      schema: z.object({ query: z.string().describe('Natural language query describing what kind of test cases to find.') }),
    },
  );

  const findRelatedTestCases = tool(
    async ({ testCaseId }, config) => {
      const { projectId } = config!.configurable as ChatToolConfigurable;
      const hits = await embeddingService.findSimilar(testCaseId, projectId, 10);
      const references: MessageReference[] = hits.map((h) => ({
        id: h.id, refId: h.refId, title: h.title, similarity: h.similarity,
      }));
      const output = hits.length
        ? hits.map((h) => `${h.refId}: ${h.title} (similarity: ${Number(h.similarity).toFixed(2)})`).join('\n')
        : 'No related test cases found.';
      return withSideEffects(output, { references });
    },
    {
      name: 'find_related_test_cases',
      description: 'Find test cases semantically similar to an existing test case by its numeric ID.',
      schema: z.object({ testCaseId: z.number().describe('The numeric ID of the test case to find similar ones for.') }),
    },
  );

  const getTestCase = tool(
    async ({ id, refId }, config) => {
      const { projectId } = config!.configurable as ChatToolConfigurable;
      const tc = id !== undefined
        ? await fetchTestCaseById(dataSource, id, projectId)
        : refId !== undefined
        ? await fetchTestCaseByRefId(dataSource, refId, projectId)
        : null;
      if (!tc) return JSON.stringify({ output: 'Test case not found.' });
      const references: MessageReference[] = [{ id: tc.id, refId: tc.refId, title: tc.title }];
      return withSideEffects(`refId: ${tc.refId}\ntitle: ${tc.title}\ncontent:\n${tc.content}`, { references });
    },
    {
      name: 'get_test_case',
      description: 'Fetch the full content of a specific test case by its numeric ID or refId (e.g. "TC-12"). Use this before reformatting or analysing a specific test case.',
      schema: z.object({
        id: z.number().optional().describe('Numeric ID of the test case.'),
        refId: z.string().optional().describe('RefId of the test case, e.g. "TC-12".'),
      }),
    },
  );

  const reformatTestCase = tool(
    async ({ content }, config) => {
      try {
        const llm = await resolveChatModel(config as LangGraphRunnableConfig);
        const response = await llm.invoke(
          `Reformat the following Gherkin test case into clean, canonical Gherkin syntax.\nPreserve all original steps and intent exactly. Use proper indentation (2 spaces).\nReturn ONLY the reformatted Gherkin content, no explanation or markdown fences.\n\n${content}`,
        );
        const text = typeof response.content === 'string' ? response.content : content;
        return JSON.stringify({ output: text });
      } catch {
        return JSON.stringify({ output: content });
      }
    },
    {
      name: 'reformat_test_case',
      description: 'Clean up and reformat Gherkin test case content into proper canonical Gherkin syntax.',
      schema: z.object({ content: z.string().describe('The raw Gherkin content to reformat.') }),
    },
  );

  const updateTestCase = tool(
    async ({ id, refId, title, content, status, priority, isEmbedded, reason }, config) => {
      const { projectId, activeTestCaseId } = config!.configurable as ChatToolConfigurable;
      const targetId = id !== undefined ? id : activeTestCaseId ?? null;

      if (!targetId && !refId) {
        return JSON.stringify({ output: 'To update a test case, provide id or refId, or open the target test case first.' });
      }

      const fetchFullById = async (tcId: number) => {
        const idRows = await dataSource.query<{ id: number }[]>(
          `SELECT id FROM test_cases WHERE id = $1 AND "projectId" = $2 AND "isEmbedded" = false LIMIT 1`,
          [tcId, projectId],
        );
        if (!idRows[0]?.id) return null;
        return testCasesService.findOne(idRows[0].id).catch(() => null);
      };

      const fetchFullByRefId = async (rId: string) => {
        const rows = await dataSource.query<{ id: number }[]>(
          `SELECT id FROM test_cases WHERE "refId" = $1 AND "projectId" = $2 AND "isEmbedded" = false LIMIT 1`,
          [rId, projectId],
        );
        if (!rows[0]?.id) return null;
        return testCasesService.findOne(rows[0].id).catch(() => null);
      };

      const tc = targetId
        ? await fetchFullById(targetId)
        : refId
        ? await fetchFullByRefId(refId)
        : null;

      if (!tc || tc.projectId !== projectId || tc.isEmbedded) {
        return JSON.stringify({ output: 'Test case not found in this project.' });
      }

      const proposed = {
        title: title !== undefined ? title : tc.title,
        content: content !== undefined ? content : tc.content,
        status: status !== undefined ? status : tc.status,
        priority: priority !== undefined ? priority : tc.priority,
        isEmbedded: isEmbedded !== undefined ? isEmbedded : tc.isEmbedded,
      };

      const changedFields = (
        [
          proposed.title !== tc.title ? 'title' : null,
          proposed.content !== tc.content ? 'content' : null,
          proposed.status !== tc.status ? 'status' : null,
          proposed.priority !== tc.priority ? 'priority' : null,
          proposed.isEmbedded !== tc.isEmbedded ? 'isEmbedded' : null,
        ] as (string | null)[]
      ).filter((f): f is string => f !== null);

      if (!changedFields.length) {
        return JSON.stringify({ output: `No changes detected for ${tc.refId ?? `test case #${tc.id}`}.` });
      }

      const pendingTestCaseUpdate: PendingTestCaseUpdatePayload = {
        testCase: { id: tc.id, projectId: tc.projectId, refId: tc.refId, title: tc.title },
        current: { title: tc.title, content: tc.content, status: tc.status, priority: tc.priority, isEmbedded: tc.isEmbedded },
        proposed,
        changedFields,
        ...(reason !== undefined ? { reason } : {}),
      };

      const references: MessageReference[] = [{ id: tc.id, refId: tc.refId ?? `TC-${tc.id}`, title: tc.title }];
      return withSideEffects(
        `Prepared a proposed update for ${tc.refId ?? `test case #${tc.id}`}. The user must review and approve it before any changes are saved.`,
        { references, pendingTestCaseUpdate },
      );
    },
    {
      name: 'update_test_case',
      description: 'Prepare a reviewed update for a test case. This does not save immediately; the user must approve before it is applied.',
      schema: z.object({
        id: z.number().optional().describe('Numeric ID of the test case to update.'),
        refId: z.string().optional().describe('RefId of the test case to update, e.g. "TC-12".'),
        title: z.string().optional().describe('Optional replacement title.'),
        content: z.string().optional().describe('Optional replacement Gherkin content.'),
        status: z.string().optional().describe('Optional replacement status: draft, active, or deprecated.'),
        priority: z.string().optional().describe('Optional replacement priority: low, medium, high, or critical.'),
        isEmbedded: z.boolean().optional().describe('Optional replacement embedded-scenario flag.'),
        reason: z.string().optional().describe('Optional short explanation of why this change is being proposed.'),
      }),
    },
  );

  const searchKnowledge = tool(
    async ({ query }, config) => {
      const { projectId } = config!.configurable as ChatToolConfigurable;
      const chunks = await knowledgeService.searchChunks(projectId, query, 5).catch(() => []);
      if (!chunks.length) return JSON.stringify({ output: 'No relevant product knowledge found for that query.' });
      const seen = new Map<number, string>();
      chunks.forEach((c) => { if (!seen.has(c.documentId)) seen.set(c.documentId, c.documentName); });
      const knowledgeReferences: KnowledgeReference[] = [...seen.entries()].map(([id, name]) => ({ id, name }));
      const output = chunks.map((c, i) => `[Chunk ${i + 1} — ${c.documentName}]\n${c.content}`).join('\n\n---\n\n');
      return withSideEffects(output, { knowledgeReferences });
    },
    {
      name: 'search_knowledge',
      description: 'Search the project product knowledge base using a natural language query.',
      schema: z.object({ query: z.string().describe('Natural language query describing what product information to find.') }),
    },
  );

  const checkCoverage = tool(
    async ({ area }, config) => {
      const { projectId } = config!.configurable as ChatToolConfigurable;
      const [hits, chunks] = await Promise.all([
        embeddingService.searchByText(projectId, area, 10),
        knowledgeService.searchChunks(projectId, area, 3).catch(() => [] as { content: string }[]),
      ]);
      const references: MessageReference[] = hits.map((h) => ({
        id: h.id, refId: h.refId, title: h.title, similarity: h.similarity,
      }));
      const tcSummary = hits.length
        ? hits.map((h) => `${h.refId}: ${h.title} [${h.status}]`).join('\n')
        : 'No test cases found for this area.';
      const knowledgeSummary = chunks.length
        ? `\nRelevant product knowledge:\n${chunks.map((c) => c.content).join('\n---\n')}`
        : '';
      return withSideEffects(
        `Found ${hits.length} test case(s) related to "${area}":\n${tcSummary}${knowledgeSummary}`,
        { references },
      );
    },
    {
      name: 'check_coverage',
      description: 'Search existing test cases for a product area and assess whether test coverage looks sufficient.',
      schema: z.object({ area: z.string().describe('The product area or feature to check coverage for.') }),
    },
  );

  const suggestTestRunScenarios = tool(
    async ({ context }, config) => {
      const { projectId } = config!.configurable as ChatToolConfigurable;
      const hits = await embeddingService.searchByText(projectId, context, 15);
      const references: MessageReference[] = hits.map((h) => ({
        id: h.id, refId: h.refId, title: h.title, similarity: h.similarity,
      }));
      const output = hits.length
        ? `Suggested test cases for "${context}":\n` + hits.map((h) => `${h.refId}: ${h.title} [priority: ${h.priority}]`).join('\n')
        : `No test cases found relevant to "${context}".`;
      const pendingTestRun: PendingTestRunPayload | undefined = hits.length
        ? { testCases: references.map((r) => ({ id: r.id, refId: r.refId, title: r.title })), context }
        : undefined;
      return withSideEffects(output, { references, ...(pendingTestRun ? { pendingTestRun } : {}) });
    },
    {
      name: 'suggest_test_run_scenarios',
      description: 'Given a release context or feature description, suggest which existing test cases should be included in a test run.',
      schema: z.object({ context: z.string().describe('Description of the release, feature, or change being tested.') }),
    },
  );

  const listFolders = tool(
    async (_input, config) => {
      const { projectId } = config!.configurable as ChatToolConfigurable;
      try {
        const tree = await foldersService.findTree(projectId);
        if (!tree.length) {
          return JSON.stringify({ output: 'This project has no folders yet. The user needs to create a folder before test cases can be generated.' });
        }
        const flat = flattenFolderTree(tree);
        const pendingFolderOptions: FolderOption[] = flat.map((f) => ({
          id: f.id,
          name: f.label.trimStart(),
          depth: (f.label.length - f.label.trimStart().length) / 2,
        }));
        return withSideEffects(flat.map((f) => `ID: ${f.id}  Name: ${f.label}`).join('\n'), { pendingFolderOptions });
      } catch (err: any) {
        return JSON.stringify({ output: `Failed to load folders: ${err.message}` });
      }
    },
    {
      name: 'list_folders',
      description: 'List all folders available in the current project for placing test cases.',
      schema: z.object({}),
    },
  );

  const createFolder = tool(
    async ({ name, parentId, description, background }, config) => {
      const { projectId, actorId } = config!.configurable as ChatToolConfigurable;
      if (!name?.trim()) return JSON.stringify({ output: 'Folder name is required.' });
      try {
        const folder = await foldersService.create(
          projectId,
          {
            name: name.trim(),
            ...(parentId !== undefined ? { parentId } : {}),
            ...(description !== undefined ? { description } : {}),
            ...(background !== undefined ? { background } : {}),
          },
          { id: actorId, sub: null },
        );
        return JSON.stringify({
          output: `Created folder "${folder.name}" with ID ${folder.id}${folder.parentId ? ` under parent ${folder.parentId}` : ' at root level'}.`,
        });
      } catch (err: any) {
        return JSON.stringify({ output: `Failed to create folder: ${err.message}` });
      }
    },
    {
      name: 'create_folder',
      description: 'Create a new folder in the current project. Can create at root or under a parent folder.',
      schema: z.object({
        name: z.string().describe('Folder name.'),
        parentId: z.number().optional().describe('Optional parent folder ID. Omit to create at root level.'),
        description: z.string().optional().describe('Optional folder description.'),
        background: z.string().optional().describe('Optional shared background steps for this folder.'),
      }),
    },
  );

  const listGenerationProfiles = tool(
    async (_input, config) => {
      const { projectId } = config!.configurable as ChatToolConfigurable;
      try {
        const profiles = await profilesService.findByProject(projectId);
        if (!profiles.length) {
          return JSON.stringify({ output: 'No generation profiles exist for this project. Generation will use default Gherkin guidelines.' });
        }
        return JSON.stringify({
          output: profiles.map((p) => `ID: ${p.id}  Name: ${p.name}${p.description ? ` — ${p.description}` : ''}`).join('\n'),
        });
      } catch (err: any) {
        return JSON.stringify({ output: `Failed to load generation profiles: ${err.message}` });
      }
    },
    {
      name: 'list_generation_profiles',
      description: 'List all generation profiles available in the current project.',
      schema: z.object({}),
    },
  );

  const fetchJiraTicket = tool(
    async ({ ticketId }, config) => {
      const { jiraCreds } = config!.configurable as ChatToolConfigurable;
      if (!jiraCreds && !jiraService.isEnabled) {
        return JSON.stringify({ output: 'Jira integration is not configured. Ask the user to paste the acceptance criteria text directly.' });
      }
      const raw = ticketId.trim();
      if (!raw) return JSON.stringify({ output: 'No ticket ID provided.' });
      const urlMatch = raw.match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)/i) ?? raw.match(/([A-Z][A-Z0-9_]+-\d+)$/i);
      const resolvedId = urlMatch ? urlMatch[1].toUpperCase() : raw;
      try {
        const ticket = await jiraService.getTicket(resolvedId, jiraCreds);
        const acPart = ticket.acceptanceCriteria
          ? `\nAcceptance Criteria:\n${ticket.acceptanceCriteria}`
          : '\nNo acceptance criteria field found — only the summary is available.';
        return JSON.stringify({ output: `Ticket: ${ticket.id}\nSummary: ${ticket.summary}${acPart}\nURL: ${ticket.url}` });
      } catch (err: any) {
        return JSON.stringify({ output: `Failed to fetch Jira ticket "${resolvedId}": ${err.message}` });
      }
    },
    {
      name: 'fetch_jira_ticket',
      description: 'Fetch a Jira ticket by ID or URL and return its summary and acceptance criteria.',
      schema: z.object({ ticketId: z.string().describe('The Jira ticket ID, e.g. "PROJ-123". Extract from URL if needed.') }),
    },
  );

  const generateTestCases = tool(
    async ({ acText, folderId, folderName, profileId, ticketRef }, config) => {
      const { projectId, actorId, __resolvedChatLlm } = config!.configurable as ChatToolConfigurable;
      if (!acText?.trim()) return JSON.stringify({ output: 'No acceptance criteria text provided. Cannot generate.' });
      if (!folderId) return JSON.stringify({ output: 'No folder ID provided. Cannot generate.' });

      try {
        const rawMid = __resolvedChatLlm?.snapshot.modelCardId;
        const modelCardId = rawMid === null || rawMid === undefined ? undefined : rawMid;
        const { proposals, suggestedBackground } = await aiGenerationService.generateFromAC({
          projectId,
          userId: actorId,
          acText,
          ticketRef,
          profileId,
          folderId,
          modelCardId,
        });

        if (!proposals.length) {
          return JSON.stringify({ output: 'Generation completed but produced no test cases. The AC text may be too vague.' });
        }

        const payload: PendingProposalsPayload = {
          proposals,
          folderId,
          folderName,
          ticketRef,
          ...(suggestedBackground ? { suggestedBackground } : {}),
        };

        return withSideEffects(
          `Generated ${proposals.length} test case proposal(s) for folder "${folderName}". They are now shown to the user for review.`,
          { pendingProposals: payload, [INTERRUPT_MARKER]: true },
        );
      } catch (err: any) {
        return JSON.stringify({ output: `Generation failed: ${err.message}` });
      }
    },
    {
      name: 'generate_test_cases',
      description: 'Generate Gherkin test cases from acceptance criteria text using AI. Call only after you have both the AC text AND a confirmed folder ID. Proposals are shown to the user for review before any test cases are created.',
      schema: z.object({
        acText: z.string().describe('The acceptance criteria or feature description text to generate test cases from.'),
        folderId: z.number().describe('The numeric ID of the folder where the generated test cases should be placed.'),
        folderName: z.string().describe('The human-readable name of the folder, for display in the review UI.'),
        profileId: z.number().optional().describe('Optional: the generation profile ID to apply.'),
        ticketRef: z.string().optional().describe('Optional: Jira ticket ID to attach as metadata, e.g. "PROJ-123".'),
      }),
    },
  );

  const refineProposals = tool(
    async ({ feedback }, config) => {
      const { projectId, pendingProposals, acText, profileId, actorId, __resolvedChatLlm } =
        config!.configurable as ChatToolConfigurable;
      if (!pendingProposals) {
        return JSON.stringify({ output: 'No proposals found to refine. Please generate proposals first.' });
      }
      if (!feedback?.trim()) {
        return JSON.stringify({ output: 'Please describe what you want to change about the proposals.' });
      }
      try {
        const rawMid = __resolvedChatLlm?.snapshot.modelCardId;
        const modelCardId = rawMid === null || rawMid === undefined ? undefined : rawMid;
        const { proposals, suggestedBackground } = await aiGenerationService.refineProposals({
          projectId,
          userId: actorId,
          acText: acText ?? '',
          feedback,
          existingProposals: pendingProposals.proposals,
          folderId: pendingProposals.folderId,
          profileId,
          modelCardId,
        });

        if (!proposals.length) {
          return JSON.stringify({ output: 'Refinement produced no proposals. Try rephrasing your feedback.' });
        }

        const payload: PendingProposalsPayload = {
          ...pendingProposals,
          proposals,
          ...(suggestedBackground ? { suggestedBackground } : {}),
        };

        return withSideEffects(
          `Refined ${proposals.length} proposal(s) based on your feedback. Updated proposals are shown for review.`,
          { pendingProposals: payload, [INTERRUPT_MARKER]: true },
        );
      } catch (err: any) {
        return JSON.stringify({ output: `Refinement failed: ${err.message}` });
      }
    },
    {
      name: 'refine_proposals',
      description: 'Revise the previously generated test case proposals based on user feedback.',
      schema: z.object({ feedback: z.string().describe("The user's feedback describing what to change in the proposals.") }),
    },
  );

  const deleteTestCase = tool(
    async ({ id, refId }, config) => {
      const { projectId, actorId } = config!.configurable as ChatToolConfigurable;
      if (id === undefined && !refId) {
        return JSON.stringify({ output: 'To delete a test case, provide id or refId (for example "TC-42").' });
      }
      const tc = id !== undefined
        ? await fetchTestCaseById(dataSource, id, projectId)
        : await fetchTestCaseByRefId(dataSource, refId!, projectId);
      if (!tc) return JSON.stringify({ output: 'Test case not found in this project.' });
      await testCasesService.remove(tc.id, { id: actorId, sub: null });
      return JSON.stringify({ output: `Deleted test case ${tc.refId} (${tc.title}).` });
    },
    {
      name: 'delete_test_case',
      description: 'Delete a test case in the current project. Use only when the user explicitly asks for deletion.',
      schema: z.object({
        id: z.number().optional().describe('Numeric ID of the test case to delete.'),
        refId: z.string().optional().describe('RefId of the test case to delete, e.g. "TC-42".'),
      }),
    },
  );

  const deleteFolder = tool(
    async ({ folderId }, config) => {
      const { projectId, actorId } = config!.configurable as ChatToolConfigurable;
      if (!folderId) return JSON.stringify({ output: 'To delete a folder, provide folderId.' });
      try {
        await foldersService.remove(projectId, folderId, { id: actorId, sub: null });
        return JSON.stringify({ output: `Deleted folder #${folderId}.` });
      } catch (err: any) {
        return JSON.stringify({ output: `Failed to delete folder: ${err.message}` });
      }
    },
    {
      name: 'delete_folder',
      description: 'Delete a folder in the current project by folder ID. Use only when the user explicitly asks for deletion.',
      schema: z.object({ folderId: z.number().describe('Numeric ID of the folder to delete.') }),
    },
  );

  return [
    searchTestCases,
    findRelatedTestCases,
    getTestCase,
    reformatTestCase,
    updateTestCase,
    searchKnowledge,
    checkCoverage,
    suggestTestRunScenarios,
    listFolders,
    createFolder,
    listGenerationProfiles,
    fetchJiraTicket,
    generateTestCases,
    refineProposals,
    deleteTestCase,
    deleteFolder,
  ];
}
