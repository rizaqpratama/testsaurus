import { StateGraph, START, END } from '@langchain/langgraph';
import { JiraPipelineAnnotation, JiraPipelineState } from './jira-pipeline-annotation';
import type { JiraPipelineServices } from './jira-pipeline-nodes';
import {
  fetchJiraNode,
  checkJiraQualityNode,
  askClarificationNode,
  fetchRelatedNode,
  applyProfileNode,
  generateGherkinNode,
  proposeCasesNode,
  writeCasesNode,
  routeJiraQuality,
  routeProposalDecision,
} from './jira-pipeline-nodes';

export function buildJiraPipelineGraph(
  services: JiraPipelineServices,
  options?: { checkpointer?: any },
) {
  const nodes = createNodes(services);

  return new StateGraph(JiraPipelineAnnotation)
    .addNode('fetch_jira', nodes.fetchJira)
    .addNode('check_jira_quality', nodes.checkJiraQuality)
    .addNode('ask_clarification', nodes.askClarification)
    .addNode('fetch_related', nodes.fetchRelated)
    .addNode('apply_profile', nodes.applyProfile)
    .addNode('generate_gherkin', nodes.generateGherkin)
    .addNode('propose_cases', nodes.proposeCases)
    .addNode('write_cases', nodes.writeCases)

    .addEdge(START, 'fetch_jira')
    .addEdge('fetch_jira', 'check_jira_quality')
    .addConditionalEdges('check_jira_quality', routeJiraQuality, {
      quality_passed: 'fetch_related',
      quality_blocked: 'ask_clarification',
    })
    .addEdge('ask_clarification', 'check_jira_quality')
    .addEdge('fetch_related', 'apply_profile')
    .addEdge('apply_profile', 'generate_gherkin')
    .addEdge('generate_gherkin', 'propose_cases')
    .addConditionalEdges('propose_cases', routeProposalDecision, {
      approved: 'write_cases',
      rejected: END,
      revise: 'generate_gherkin',
    })
    .addEdge('write_cases', END)
    .compile(options?.checkpointer ? { checkpointer: options.checkpointer } : undefined);
}

function createNodes(services: JiraPipelineServices) {
  return {
    fetchJira: (state: JiraPipelineState) => fetchJiraNode(state, services),
    checkJiraQuality: (state: JiraPipelineState) => checkJiraQualityNode(state, services),
    askClarification: (state: JiraPipelineState) => askClarificationNode(state, services),
    fetchRelated: (state: JiraPipelineState) => fetchRelatedNode(state, services),
    applyProfile: (state: JiraPipelineState) => applyProfileNode(state, services),
    generateGherkin: (state: JiraPipelineState) => generateGherkinNode(state, services),
    proposeCases: (state: JiraPipelineState) => proposeCasesNode(state, services),
    writeCases: (state: JiraPipelineState) => writeCasesNode(state, services),
  };
}
