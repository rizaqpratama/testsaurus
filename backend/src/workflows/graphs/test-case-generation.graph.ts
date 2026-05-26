import { Annotation, END, START, StateGraph } from '@langchain/langgraph';

export interface TestCaseGenerationGraphInput {
  acText: string;
  ticketRef?: string;
  profileId?: number;
  folderId?: number;
  modelCardId?: number;
}

export interface TestCaseGenerationGraphOutput {
  proposals: Array<{
    title: string;
    content: string;
    priority: 'low' | 'medium' | 'high' | 'critical';
    similarExisting: Array<{ id: number; refId: string; title: string; similarity: number }>;
  }>;
  suggestedBackground: string | null;
}

interface TestCaseGenerationGraphDeps {
  generateFromAC: (input: TestCaseGenerationGraphInput) => Promise<TestCaseGenerationGraphOutput>;
}

const GraphAnnotation = Annotation.Root({
  input: Annotation<TestCaseGenerationGraphInput>({
    reducer: (_left, right) => right,
    default: () => ({ acText: '' }),
  }),
  relatedContext: Annotation<{ relatedCount: number }>({
    reducer: (_left, right) => right,
    default: () => ({ relatedCount: 0 }),
  }),
  output: Annotation<TestCaseGenerationGraphOutput | null>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
});

type GraphState = typeof GraphAnnotation.State;

export function buildTestCaseGenerationGraph(deps: TestCaseGenerationGraphDeps) {
  async function buildGenerationContext(state: GraphState): Promise<Partial<GraphState>> {
    return { input: state.input };
  }

  async function retrieveRelevantCases(): Promise<Partial<GraphState>> {
    return { relatedContext: { relatedCount: 0 } };
  }

  async function generateGherkin(state: GraphState): Promise<Partial<GraphState>> {
    const output = await deps.generateFromAC(state.input);
    return { output };
  }

  async function validateGherkin(state: GraphState): Promise<Partial<GraphState>> {
    if (!state.output) throw new Error('Generation output missing');
    return { output: state.output };
  }

  return new StateGraph(GraphAnnotation)
    .addNode('build_generation_context', buildGenerationContext)
    .addNode('retrieve_relevant_cases', retrieveRelevantCases)
    .addNode('generate_gherkin', generateGherkin)
    .addNode('validate_gherkin', validateGherkin)
    .addEdge(START, 'build_generation_context')
    .addEdge('build_generation_context', 'retrieve_relevant_cases')
    .addEdge('retrieve_relevant_cases', 'generate_gherkin')
    .addEdge('generate_gherkin', 'validate_gherkin')
    .addEdge('validate_gherkin', END)
    .compile();
}

