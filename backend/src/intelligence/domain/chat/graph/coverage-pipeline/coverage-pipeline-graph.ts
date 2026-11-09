import { StateGraph, START, END, BaseCheckpointSaver } from '@langchain/langgraph';
import { CoveragePipelineAnnotation, CoveragePipelineState } from './coverage-pipeline-annotation';
import type { CoveragePipelineServices } from './coverage-pipeline-nodes';
import {
  inferScopeNode,
  fetchCoverageNode,
  summarizeCoverageNode,
} from './coverage-pipeline-nodes';

export function buildCoveragePipelineGraph(
  services: CoveragePipelineServices,
  checkpointer?: BaseCheckpointSaver,
) {
  const nodes = createNodes(services);

  return new StateGraph(CoveragePipelineAnnotation)
    .addNode('infer_scope', nodes.inferScope)
    .addNode('fetch_coverage', nodes.fetchCoverage)
    .addNode('summarize_coverage', nodes.summarizeCoverage)

    .addEdge(START, 'infer_scope')
    .addEdge('infer_scope', 'fetch_coverage')
    .addEdge('fetch_coverage', 'summarize_coverage')
    .addEdge('summarize_coverage', END)
    .compile(checkpointer ? { checkpointer } : undefined);
}

function createNodes(services: CoveragePipelineServices) {
  return {
    inferScope: (state: CoveragePipelineState) => inferScopeNode(state, services),
    fetchCoverage: (state: CoveragePipelineState) => fetchCoverageNode(state, services),
    summarizeCoverage: (state: CoveragePipelineState) => summarizeCoverageNode(state, services),
  };
}