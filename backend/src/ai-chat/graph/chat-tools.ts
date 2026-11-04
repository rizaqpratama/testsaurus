import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { tool } from '@langchain/core/tools';
import { LangGraphRunnableConfig } from '@langchain/langgraph';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { AiGenerationService } from '../../ai-generation/ai-generation.service';
import { EmbeddingService } from '../../embedding/embedding.service';
import { GenerationProfilesService } from '../../generation-profiles/generation-profiles.service';
import { JiraService } from '../../jira/jira.service';
import type { ResolvedLlmForChat } from '../../llm-model-cards/llm-model-cards.service';
import { ProductKnowledgeService } from '../../product-knowledge/product-knowledge.service';
import { CatalogCasesFacade } from '../../test-management/public/catalog-cases.facade';
import { FolderCatalogFacade } from '../../test-management/public/folder-catalog.facade';
import { FolderNode } from '../../test-management/public/folder-catalog.types';
import { KnowledgeReference, MessageReference } from '../ai-chat-message.entity';
import {
  FolderOption,
  PendingJiraQualityPayload,
  PendingProposalsPayload,
  PendingTestCaseUpdatePayload,
  PendingTestRunPayload,
} from '../ai-chat.service';

export interface ChatToolServices {
  embeddingService: EmbeddingService;
  knowledgeService: ProductKnowledgeService;
  aiGenerationService: AiGenerationService;
  foldersService: FolderCatalogFacade;
  profilesService: GenerationProfilesService;
  jiraService: JiraService;
  testCasesService: CatalogCasesFacade;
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
  jiraCreds?: { token: string; userEmail?: string };
  /** Populated on subsequent turns after generate_test_cases fired. */
  pendingProposals?: PendingProposalsPayload;
  pendingJiraQuality?: PendingJiraQualityPayload;
  acText?: string;
  profileId?: number;
  __resolvedChatLlm?: ResolvedLlmForChat;
  allowedToolNames?: string[];
}

/** Marker embedded in generate_test_cases output so run_tools can interrupt. */
export const INTERRUPT_MARKER = '__needs_interrupt';

export interface ToolSideEffects {
  modelOutput?: string;
  publicOutput?: string;
  internalOutput?: string;
  references?: MessageReference[];
  knowledgeReferences?: KnowledgeReference[];
  pendingProposals?: PendingProposalsPayload;
  pendingFolderOptions?: FolderOption[];
  pendingTestRun?: PendingTestRunPayload;
  pendingTestCaseUpdate?: PendingTestCaseUpdatePayload;
  pendingJiraQuality?: PendingJiraQualityPayload;
  [INTERRUPT_MARKER]?: boolean;
}

/** Encode side-effect payload into the tool return string so the run_tools node can extract it. */
function withSideEffects(output: string, effects: ToolSideEffects): string {
  return JSON.stringify({
    output,
    internalOutput: output,
    modelOutput: output,
    publicOutput: '',
    ...effects,
  });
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

function normalizeTicketRef(value: string): string {
  const raw = (value ?? '').trim();
  if (!raw) return '';
  const fromUrl = raw.match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)/i) ?? raw.match(/([A-Z][A-Z0-9_]+-\d+)$/i);
  return (fromUrl ? fromUrl[1] : raw).toUpperCase();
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

  /**
   * search_test_cases
   * Purpose: Semantic search for existing test cases by natural language query.
   * When called: User asks to find test cases related to a feature, scenario, or keyword.
   * Side effects: Attaches `references` for citation display in chat.
   * Returns: Up to 10 matching test cases with refId, title, status, priority, and similarity score.
   */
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

  /**
   * find_related_test_cases
   * Purpose: Find test cases semantically similar to a specific existing test case.
   * When called: User opens a test case and asks "what's related?" or "any duplicates?".
   * Side effects: Attaches `references` for citation display.
   * Returns: Up to 10 similar test cases with similarity scores.
   */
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

  /**
   * get_test_case
   * Purpose: Fetch the full Gherkin content of a specific test case by ID or refId.
   * When called: Before reformatting, analyzing, or updating a specific test case.
   * Side effects: Attaches `references` for citation display.
   * Returns: refId, title, and full Gherkin content.
   */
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

  /**
   * reformat_test_case
   * Purpose: Clean up messy Gherkin content into canonical syntax using the chat LLM.
   * When called: User pastes raw Gherkin or asks to "fix the formatting" of a test case.
   * Side effects: None — returns reformatted text only.
   * Returns: Clean Gherkin with proper 2-space indentation, no markdown fences.
   */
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

  /**
   * update_test_case
   * Purpose: Prepare a proposed update to a test case — does NOT save immediately.
   * When called: User asks to modify a test case's title, content, status, priority, or embedded flag.
   * Side effects: Attaches `pendingTestCaseUpdate` payload + `references`. Triggers interrupt for user approval.
   * Returns: Confirmation that a proposal is ready for review.
   */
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

  /**
   * search_knowledge
   * Purpose: Search the project's product knowledge base (Confluence docs, uploaded files, manual entries).
   * When called: User asks about product requirements, business rules, or domain context.
   * Side effects: Attaches `knowledgeReferences` for source document tracking.
   * Returns: Up to 5 relevant knowledge chunks with document names.
   */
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

  /**
   * check_coverage
   * Purpose: Assess whether a product area has sufficient test coverage by searching both test cases and knowledge docs.
   * When called: User asks "do we have enough tests for X?" or "what's the coverage for this feature?".
   * Side effects: Attaches `references` for cited test cases.
   * Returns: Matching test cases + relevant knowledge chunks, combined into a coverage assessment.
   */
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

  /**
   * suggest_test_run_scenarios
   * Purpose: Recommend which existing test cases should be included in a test run given a release context.
   * When called: User describes a release, sprint, or feature change and asks what to test.
   * Side effects: Attaches `references` + `pendingTestRun` payload for the frontend to build a test run.
   * Returns: Up to 15 relevant test cases with priorities, plus a pendingTestRun payload.
   */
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

  /**
   * list_folders
   * Purpose: List all folders in the project as a flat tree with depth indicators.
   * When called: Before generating test cases, to let the user pick a target folder.
   * Side effects: Attaches `pendingFolderOptions` for the frontend folder picker UI.
   * Returns: Flat list of folders with IDs and indented names.
   */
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

  /**
   * create_folder
   * Purpose: Create a new folder (root or nested) in the project.
   * When called: User asks to create a folder before placing test cases.
   * Side effects: None — writes directly to DB via foldersService.
   * Returns: Confirmation with folder name, ID, and parent info.
   */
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

  /**
   * list_generation_profiles
   * Purpose: List custom generation profiles that define Gherkin guidelines for the project.
   * When called: Before generating test cases, to check if a custom profile should be applied.
   * Side effects: None.
   * Returns: List of profile IDs, names, and descriptions.
   */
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

  /**
   * fetch_jira_ticket
   * Purpose: Fetch a Jira ticket's summary and acceptance criteria by ID or URL.
   * When called: User provides a Jira link or ID and wants to see its content.
   * Side effects: None.
   * Returns: Ticket ID, summary, acceptance criteria, and URL.
   */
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

  const EVALUATION_PROMPT = `You are a QA test design assistant evaluating whether a Jira ticket is ready for automated test case generation.

Your job is NOT to generate test cases yet.
Your job is to inspect the Jira ticket and determine whether the information is sufficient to generate reliable test cases without inventing requirements.

Evaluate the ticket based on these dimensions:

1. Requirement clarity
   - Is the intended behavior clear?
   - Is the problem or user goal understandable?
   - Are vague terms used without explanation?

2. Acceptance criteria testability
   - Are acceptance criteria present?
   - Can each acceptance criterion be converted into test cases?
   - Are preconditions, user actions, and expected results clear?

3. Actor and role clarity
   - Is the user role or system actor clear?
   - Are permission rules mentioned when relevant?

4. Scope boundary
   - Is the affected module/page/API/process clear?
   - Are in-scope and out-of-scope items clear?
   - Is it clear whether existing behavior/data is affected?

5. Data and field rules
   - Are required fields, optional fields, validation rules, formats, limits, and allowed values defined?

6. Positive behavior
   - Is the success path clear enough to generate happy-path test cases?

7. Negative behavior
   - Are validation failures, permission errors, invalid inputs, empty states, duplicate cases, or error messages defined?

8. Workflow and state rules
   - Are entity statuses, state transitions, and preconditions clear?

9. UI/API contract
   - For UI changes: are page behavior, component behavior, messages, loading/error/empty states clear?
   - For API changes: are endpoints, request/response payloads, status codes, and error codes clear?

10. Dependencies and configuration
    - Are feature flags, environment dependencies, external services, migrations, or background jobs mentioned?

11. Test data readiness
    - Is the required test data clear?
    - Can QA create or identify the required data?

12. Side effects and observability
    - Are logs, audit trails, emitted events, notifications, database updates, or integration side effects mentioned when relevant?

Important rules:
- Do not assume missing requirements.
- Do not invent business rules.
- If information is missing, mark it as missing.
- If the ticket is partially usable, identify which types of test cases can still be generated.
- If acceptance criteria are missing or not testable, the maximum readiness is PARTIAL_GENERATION_ONLY.
- If the intended behavior is unclear, the readiness must be NOT_READY.
- Be strict but practical.

Return your answer as valid JSON only.
Do not include markdown.
Do not include explanations outside the JSON.

TICKET_AC_TEXT:
{combinedACText}`;

  const RUBRIC_MAX: Record<string, number> = {
    requirementClarity: 3,
    acceptanceCriteriaTestability: 4,
    actorRoleClarity: 2,
    scopeBoundary: 3,
    dataFieldRules: 3,
    positiveBehavior: 2,
    negativeBehavior: 3,
    workflowStateRules: 3,
    uiApiContract: 3,
    dependenciesConfig: 2,
    testDataReadiness: 2,
    sideEffectsObservability: 1,
  };

  function applyHardRules(
    llmReadiness: string,
    acTestabilityScore: number,
    total: number,
    canGenerate: Record<string, boolean>,
  ): { readiness: import('@testsaurus/shared').JiraReadiness; generationMode: import('@testsaurus/shared').GenerationMode } {
    // Hard rule: AC not testable → NOT_READY
    if (acTestabilityScore <= 1) {
      return { readiness: 'NOT_READY', generationMode: 'BLOCKED' };
    }

    let readiness: import('@testsaurus/shared').JiraReadiness;

    // Decision logic
    if (acTestabilityScore === 2) readiness = 'PARTIAL_GENERATION_ONLY';
    else if (total >= 25) readiness = 'READY_FOR_TEST_GENERATION';
    else if (total >= 16) readiness = 'PARTIAL_GENERATION_ONLY';
    else readiness = 'NOT_READY';

    let generationMode: import('@testsaurus/shared').GenerationMode;
    if (readiness === 'READY_FOR_TEST_GENERATION') {
      generationMode = 'FULL';
    } else if (readiness === 'PARTIAL_GENERATION_ONLY') {
      if (canGenerate.happyPath) generationMode = 'HAPPY_PATH_ONLY';
      else generationMode = 'SKELETON_ONLY';
    } else {
      generationMode = 'BLOCKED';
    }

    return { readiness, generationMode };
  }

  /**
   * check_jira_ticket_quality
   * Purpose: Evaluate a Jira ticket across 12 quality dimensions to determine if it's ready for test generation.
   * When called: Before generate_test_cases when the user provides a Jira ticket as the source of AC.
   * Side effects: Attaches `pendingJiraQuality` payload + `INTERRUPT_MARKER`. Triggers interrupt for user review.
   * Returns: Readiness decision (READY_FOR_TEST_GENERATION / PARTIAL_GENERATION_ONLY / NOT_READY),
   *          generation mode (FULL / HAPPY_PATH_ONLY / SKELETON_ONLY / BLOCKED),
   *          scored breakdown out of 31, missing info, risk flags, and clarifying questions.
   * Decision logic:
   *   - AC testability ≤ 1 → NOT_READY / BLOCKED
   *   - AC testability = 2 → PARTIAL_GENERATION_ONLY
   *   - Total ≥ 25 → READY_FOR_TEST_GENERATION / FULL
   *   - Total ≥ 16 → PARTIAL_GENERATION_ONLY (HAPPY_PATH_ONLY or SKELETON_ONLY)
   *   - Total < 16 → NOT_READY / BLOCKED
   */
  const checkJiraTicketQuality = tool(
    async ({ ticketId }, config) => {
      const { jiraCreds } = config!.configurable as ChatToolConfigurable;

      if (!jiraCreds && !jiraService.isEnabled) {
        return JSON.stringify({
          output: 'Jira integration is not configured. Ask the user to paste the acceptance criteria text directly or configure Jira integration in settings.',
        });
      }

      const raw = ticketId.trim();
      if (!raw) return JSON.stringify({ output: 'No ticket ID provided.' });

      // Support full Jira URL or bare ticket ID
      const urlMatch = raw.match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)/i) ?? raw.match(/([A-Z][A-Z0-9_]+-\d+)$/i);
      const resolvedId = urlMatch ? urlMatch[1].toUpperCase() : raw;

      let parent: import('../../jira/jira.service').JiraTicket;
      let subTasks: import('../../jira/jira.service').JiraTicket[];

      try {
        const result = await jiraService.getTicketWithSubtasks(resolvedId, jiraCreds);
        parent = result.parent;
        subTasks = result.subTasks;
      } catch (err: any) {
        return JSON.stringify({ output: `Failed to fetch Jira ticket "${resolvedId}": ${err.message}` });
      }

      // Combine parent + sub-task AC for evaluation
      const acParts: string[] = [];
      if (parent.acceptanceCriteria) {
        acParts.push(`[Parent: ${parent.id}]\n${parent.acceptanceCriteria}`);
      }
      if (subTasks.length) {
        subTasks.forEach((st) => {
          if (st.acceptanceCriteria) {
            acParts.push(`[Sub-task: ${st.id}]\n${st.acceptanceCriteria}`);
          } else {
            acParts.push(`[Sub-task: ${st.id}] No acceptance criteria.`);
          }
        });
      }
      const combinedACText = acParts.join('\n\n');

      if (!combinedACText.trim()) {
        return JSON.stringify({
          output: `Ticket "${resolvedId}" has no acceptance criteria. Quality check cannot proceed without AC text.`,
        });
      }

      const normalizeReadiness = (value: unknown): import('@testsaurus/shared').JiraReadiness => {
        const v = String(value ?? '').trim().toUpperCase();
        if (!v) return 'NOT_READY';
        if (v.includes('READY_FOR_TEST_GENERATION') || v === 'READY' || v.includes('READY')) return 'READY_FOR_TEST_GENERATION';
        if (v.includes('PARTIAL_GENERATION_ONLY') || v === 'PARTIAL' || v.includes('PARTIAL')) return 'PARTIAL_GENERATION_ONLY';
        return 'NOT_READY';
      };

      // Call LLM to evaluate
      let llmResponse: any;
      try {
        const llm = await resolveChatModel(config as LangGraphRunnableConfig);
        const prompt = EVALUATION_PROMPT.replace('{combinedACText}', combinedACText);
        // Prevent nested tool-LLM output from leaking into user-visible stream callbacks.
        llmResponse = await llm.invoke(prompt, { callbacks: [] });
      } catch (err: any) {
        return JSON.stringify({ output: `LLM evaluation failed: ${err.message}` });
      }

      let evaluation: any;
      try {
        const rawContent = typeof llmResponse.content === 'string'
          ? llmResponse.content
          : JSON.stringify(llmResponse.content);
        // Strip markdown code fences if present
        const cleaned = rawContent.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        evaluation = JSON.parse(cleaned);
      } catch {
        return JSON.stringify({
          output: `Failed to parse LLM evaluation response. The Jira ticket was fetched but the quality assessment failed. Ticket: ${resolvedId}\nParent AC: ${parent.acceptanceCriteria ?? 'none'}\nSub-tasks: ${subTasks.length}`,
        });
      }

      const mapLevel = (value: unknown): number => {
        if (typeof value === 'number') return Math.min(3, Math.max(0, value));
        const v = String(value ?? '').toUpperCase();
        if (!v.trim()) return 0;
        if (v === 'CLEAR' || v === 'TESTABLE') return 3;
        if (v === 'PARTIAL') return 2;
        if (v === 'UNCLEAR' || v === 'NOT_TESTABLE' || v === 'MISSING') return 1;
        if (/^(YES|TRUE)\b/.test(v) || v.includes('CLEAR') || v.includes('TESTABLE')) return 3;
        if (v.includes('PARTIAL')) return 2;
        if (/^(NO|FALSE)\b/.test(v) || v.includes('UNCLEAR') || v.includes('MISSING') || v.includes('NOT TESTABLE')) return 1;
        return 0;
      };

      // Backward-compatible normalization for legacy checker JSON shape.
      if (!evaluation?.score?.breakdown) {
        const legacyBreakdown = {
          requirementClarity: mapLevel(evaluation?.requirement_clarity),
          acceptanceCriteriaTestability: mapLevel(evaluation?.acceptance_criteria_testability),
          actorRoleClarity: mapLevel(evaluation?.actor_and_role_clarity),
          scopeBoundary: mapLevel(evaluation?.scope_boundary),
          dataFieldRules: mapLevel(evaluation?.data_and_field_rules),
          positiveBehavior: mapLevel(evaluation?.positive_behavior),
          negativeBehavior: mapLevel(evaluation?.negative_behavior),
          workflowStateRules: mapLevel(evaluation?.workflow_and_state_rules),
          uiApiContract: mapLevel(evaluation?.ui_api_contract),
          dependenciesConfig: mapLevel(evaluation?.dependencies_and_configuration),
          testDataReadiness: mapLevel(evaluation?.test_data_readiness),
          sideEffectsObservability: mapLevel(evaluation?.side_effects_and_observability),
        };
        const llmReadiness = normalizeReadiness(
          evaluation?.readiness ?? evaluation?.overall_readiness,
        );
        evaluation = {
          ...evaluation,
          readiness: llmReadiness,
          score: { breakdown: legacyBreakdown },
          summary: evaluation?.summary ?? evaluation?.comment ?? '',
          canGenerate: evaluation?.canGenerate ?? {
            happyPath: true,
            negativeCases: legacyBreakdown.negativeBehavior >= 2,
            permissionCases: legacyBreakdown.actorRoleClarity >= 2,
            edgeCases: legacyBreakdown.dataFieldRules >= 2,
            apiCases: legacyBreakdown.uiApiContract >= 2,
            uiCases: legacyBreakdown.uiApiContract >= 2,
            integrationCases: legacyBreakdown.sideEffectsObservability >= 2,
            regressionCases: legacyBreakdown.workflowStateRules >= 2,
          },
          missingInformation: evaluation?.missingInformation ?? [],
          ambiguousStatements: evaluation?.ambiguousStatements ?? [],
          riskFlags: evaluation?.riskFlags ?? [],
          recommendedClarifyingQuestions: evaluation?.recommendedClarifyingQuestions ?? [],
          suggestedImprovedAcceptanceCriteria: evaluation?.suggestedImprovedAcceptanceCriteria ?? [],
          testGenerationGuidance: evaluation?.testGenerationGuidance ?? {
            recommendedMode: 'FULL',
            instruction: 'Generate test cases from the ticket acceptance criteria and quality findings.',
          },
        };
      }

      // Map LLM 0-3 scores to rubric max using multiplier
      const breakdown: Record<string, number> = {};
      let total = 0;
      for (const [dimension, rubricMax] of Object.entries(RUBRIC_MAX)) {
        const rawScore = evaluation.score?.breakdown?.[dimension] ?? 0;
        const normalizedScore = Math.min(3, Math.max(0, rawScore));
        const scaledScore = Math.round((normalizedScore / 3) * rubricMax * 100) / 100;
        breakdown[dimension] = scaledScore;
        total += scaledScore;
      }
      total = Math.round(total * 100) / 100;

      const acTestabilityRaw = evaluation.score?.breakdown?.acceptanceCriteriaTestability ?? 0;
      const acTestabilityScore = Math.min(3, Math.max(0, acTestabilityRaw));

      const canGenerate = evaluation.canGenerate ?? {};
      const { readiness, generationMode } = applyHardRules(
        evaluation.readiness ?? 'NOT_READY',
        acTestabilityScore,
        total,
        canGenerate,
      );

      const subTaskSummaries = subTasks.map((st) => ({
        key: st.id,
        summary: st.summary,
        ac: st.acceptanceCriteria,
      }));

      const result: PendingJiraQualityPayload = {
        readiness,
        generationMode,
        score: { total, max: 31, breakdown },
        summary: evaluation.summary ?? '',
        canGenerate: canGenerate as import('@testsaurus/shared').CanGenerateFlags,
        missingInformation: evaluation.missingInformation ?? [],
        ambiguousStatements: evaluation.ambiguousStatements ?? [],
        riskFlags: evaluation.riskFlags ?? [],
        recommendedClarifyingQuestions: evaluation.recommendedClarifyingQuestions ?? [],
        suggestedImprovedAcceptanceCriteria: evaluation.suggestedImprovedAcceptanceCriteria ?? [],
        testGenerationGuidance: evaluation.testGenerationGuidance ?? { recommendedMode: generationMode, instruction: '' },
        ticketId: parent.id,
        ticketUrl: parent.url,
        subTaskSummaries,
      };

      const summaryText = [
        `quality_gate ticket=${parent.id}`,
        `readiness=${readiness}`,
        `mode=${generationMode}`,
        `score=${total}/31`,
      ].join(' ');

      return withSideEffects(summaryText, {
        pendingJiraQuality: result,
      });
    },
    {
      name: 'check_jira_ticket_quality',
      description: 'Run the Jira quality gate for a ticket and store a structured generation decision for the workflow controller.',
      schema: z.object({
        ticketId: z.string().describe('Jira ticket ID (e.g. PROJ-123) or full Jira browse URL.'),
      }),
    },
  );

  /**
   * generate_test_cases
   * Purpose: Generate Gherkin test case proposals from acceptance criteria text via AI.
   * When called: After user provides AC text and selects a target folder (via list_folders).
   *            If ticketRef is provided, check_jira_ticket_quality must have been called first with NOT_READY blocking.
   * Side effects: Attaches `pendingProposals` payload + `INTERRUPT_MARKER`. Triggers interrupt for user review/approval.
   * Returns: Number of proposals generated and folder info. Proposals are NOT saved to DB until user approves.
   */
  const generateTestCases = tool(
    async ({ acText, folderId, folderName, profileId, ticketRef }, config) => {
      const { projectId, actorId, __resolvedChatLlm, pendingJiraQuality } = config!.configurable as ChatToolConfigurable;
      if (!acText?.trim()) return JSON.stringify({ output: 'No acceptance criteria text provided. Cannot generate.' });
      if (!folderId) return JSON.stringify({ output: 'No folder ID provided. Cannot generate.' });
      if (ticketRef) {
        const normalizedTicketRef = normalizeTicketRef(ticketRef);
        const normalizedCheckedTicket = normalizeTicketRef(pendingJiraQuality?.ticketId ?? '');
        if (!pendingJiraQuality || normalizedCheckedTicket !== normalizedTicketRef) {
          return withSideEffects(
            `Before generating from Jira ticket "${ticketRef}", run check_jira_ticket_quality for that same ticket first.`,
            {
              publicOutput: '',
            },
          );
        }
        if (pendingJiraQuality.readiness === 'NOT_READY' || pendingJiraQuality.generationMode === 'BLOCKED') {
          const questions = pendingJiraQuality.recommendedClarifyingQuestions ?? [];
          const questionText = questions.length
            ? `\nClarifying questions:\n${questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`
            : '';
          return JSON.stringify({
            output: `Generation is blocked for Jira ticket "${ticketRef}" because readiness is NOT_READY.${questionText}`,
          });
        }
      }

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

  /**
   * refine_proposals
   * Purpose: Revise previously generated test case proposals based on user feedback.
   * When called: After generate_test_cases, when the user wants to tweak the proposals before approving.
   * Side effects: Attaches updated `pendingProposals` payload + `INTERRUPT_MARKER`. Triggers interrupt for review.
   * Returns: Number of refined proposals. Requires pendingProposals to exist in config.
   */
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

  /**
   * delete_test_case
   * Purpose: Permanently delete a test case from the project.
   * When called: User explicitly asks to delete a test case by ID or refId.
   * Side effects: None — writes directly to DB via testCasesService.remove().
   * Returns: Confirmation with deleted test case refId and title.
   */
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

  /**
   * delete_folder
   * Purpose: Permanently delete a folder (and its contents) from the project.
   * When called: User explicitly asks to delete a folder by ID.
   * Side effects: None — writes directly to DB via foldersService.remove().
   * Returns: Confirmation with deleted folder ID.
   */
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
    checkJiraTicketQuality,
    generateTestCases,
    refineProposals,
    deleteTestCase,
    deleteFolder,
  ];
}
