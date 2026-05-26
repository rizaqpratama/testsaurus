import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

export interface JiraGenerationGraphInput {
  ticketId: string;
  profileId?: number;
  modelCardId?: number;
  jiraCreds?: { token: string; baseUrl: string; userEmail?: string };
}

export interface JiraQualityResult {
  ticketId: string;
  readiness: 'READY_FOR_TEST_GENERATION' | 'PARTIAL_GENERATION_ONLY' | 'NOT_READY';
  generationMode: 'FULL' | 'HAPPY_PATH_ONLY' | 'SKELETON_ONLY' | 'BLOCKED';
  recommendedClarifyingQuestions: string[];
}

export interface JiraTicketContext {
  id: string;
  summary: string;
  acceptanceCriteria: string | null;
  url: string;
}

export interface JiraGenerationGraphOutput {
  ticket: JiraTicketContext;
  proposals: Array<{
    title: string;
    content: string;
    priority: 'low' | 'medium' | 'high' | 'critical';
    similarExisting: Array<{ id: number; refId: string; title: string; similarity: number }>;
  }>;
  suggestedBackground: string | null;
}

interface JiraGenerationGraphDeps {
  fetchTicket: (input: JiraGenerationGraphInput) => Promise<{ parent: JiraTicketContext; subTasks: Array<{ acceptanceCriteria: string | null }> }>;
  evaluateQuality: (ticket: JiraTicketContext, subTasks: Array<{ acceptanceCriteria: string | null }>) => JiraQualityResult;
  generateFromJira: (input: JiraGenerationGraphInput) => Promise<JiraGenerationGraphOutput>;
}

const GraphAnnotation = Annotation.Root({
  input: Annotation<JiraGenerationGraphInput>({
    reducer: (_left, right) => right,
    default: () => ({ ticketId: '' }),
  }),
  ticket: Annotation<JiraTicketContext | null>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
  subTasks: Annotation<Array<{ acceptanceCriteria: string | null }>>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  quality: Annotation<JiraQualityResult | null>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
  output: Annotation<JiraGenerationGraphOutput | null>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
});

type GraphState = typeof GraphAnnotation.State;

export function buildJiraGenerationGraph(deps: JiraGenerationGraphDeps) {
  async function fetchJiraTicket(state: GraphState): Promise<Partial<GraphState>> {
    const fetched = await deps.fetchTicket(state.input);
    return { ticket: fetched.parent, subTasks: fetched.subTasks };
  }

  async function evaluateTicketQuality(state: GraphState): Promise<Partial<GraphState>> {
    if (!state.ticket) throw new Error('Ticket missing');
    const quality = deps.evaluateQuality(state.ticket, state.subTasks);
    return { quality };
  }

  function qualityDecision(state: GraphState): 'return_quality_blocked' | 'retrieve_context' {
    const q = state.quality;
    if (!q) return 'return_quality_blocked';
    if (q.readiness === 'NOT_READY' || q.generationMode === 'BLOCKED') return 'return_quality_blocked';
    return 'retrieve_context';
  }

  async function returnQualityBlocked(state: GraphState): Promise<Partial<GraphState>> {
    if (!state.quality) throw new Error('Quality result missing');
    throw new Error(`QUALITY_BLOCKED::${JSON.stringify(state.quality)}`);
  }

  async function retrieveContext(state: GraphState): Promise<Partial<GraphState>> {
    return { ticket: state.ticket };
  }

  async function generateTestCases(state: GraphState): Promise<Partial<GraphState>> {
    const output = await deps.generateFromJira(state.input);
    return { output };
  }

  async function validateOutput(state: GraphState): Promise<Partial<GraphState>> {
    if (!state.output) throw new Error('Generation output missing');
    return { output: state.output };
  }

  return new StateGraph(GraphAnnotation)
    .addNode('fetch_jira_ticket', fetchJiraTicket)
    .addNode('evaluate_ticket_quality', evaluateTicketQuality)
    .addNode('return_quality_blocked', returnQualityBlocked)
    .addNode('retrieve_context', retrieveContext)
    .addNode('generate_test_cases', generateTestCases)
    .addNode('validate_output', validateOutput)
    .addEdge(START, 'fetch_jira_ticket')
    .addEdge('fetch_jira_ticket', 'evaluate_ticket_quality')
    .addConditionalEdges('evaluate_ticket_quality', qualityDecision, {
      return_quality_blocked: 'return_quality_blocked',
      retrieve_context: 'retrieve_context',
    })
    .addEdge('retrieve_context', 'generate_test_cases')
    .addEdge('generate_test_cases', 'validate_output')
    .addEdge('validate_output', END)
    .compile();
}

