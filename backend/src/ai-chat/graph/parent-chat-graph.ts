import { StateGraph, START, END, BaseCheckpointSaver } from '@langchain/langgraph';
import { ParentChatAnnotation } from './parent-chat-annotation';
import type { ParentChatState } from './parent-chat-annotation';
import type { AiChatSession } from '../../intelligence/domain/ai-chat-session.entity';

export interface ParentChatGraphDeps {
  checkpointer: BaseCheckpointSaver;
  compiledChatAgent: any; // CompiledGraph from chat-agent subgraph
  compiledJiraPipeline: any; // CompiledGraph from jira-pipeline subgraph
  compiledCoveragePipeline: any; // CompiledGraph from coverage-pipeline subgraph
  classifyIntentNode: (state: ParentChatState) => Promise<Partial<ParentChatState>>;
}

export function buildParentChatGraph(deps: ParentChatGraphDeps) {
  async function chatAgentNode(state: ParentChatState): Promise<Partial<ParentChatState>> {
    if (!deps.compiledChatAgent?.invoke) {
      return {};
    }
    const result = await deps.compiledChatAgent.invoke({
      messages: state.messages,
      projectId: state.projectId,
      sessionId: state.sessionId,
      actorId: state.actorId,
      systemPrompt: state.systemPrompt,
    });
    return {
      messages: result.messages ?? [],
      references: result.references ?? [],
      knowledgeReferences: result.knowledgeReferences ?? [],
      pendingProposals: result.pendingProposals,
      pendingFolderOptions: result.pendingFolderOptions,
      pendingTestRun: result.pendingTestRun,
      pendingTestCaseUpdate: result.pendingTestCaseUpdate,
      pendingJiraQuality: result.pendingJiraQuality,
    };
  }

  async function jiraPipelineNode(state: ParentChatState): Promise<Partial<ParentChatState>> {
    const result = await deps.compiledJiraPipeline.invoke({
      jiraTicketId: state.jiraTicketId ?? '',
      projectId: state.projectId,
      actorId: state.actorId,
      jiraCreds: undefined,
    });
    return {
      references: result.references ?? [],
      pendingJiraQuality: result.jiraQualityResult,
      pendingProposals: result.generatedProposals
        ? {
            proposals: result.generatedProposals,
            folderId: result.selectedFolderId ?? 0,
            folderName: result.selectedFolderId ? `Folder #${result.selectedFolderId}` : '',
            ticketRef: result.jiraTicketData?.parent?.id,
          }
        : undefined,
    };
  }

  async function coveragePipelineNode(state: ParentChatState): Promise<Partial<ParentChatState>> {
    const result = await deps.compiledCoveragePipeline.invoke({
      coverageQuery: state.coverageQuery ?? '',
      projectId: state.projectId,
      actorId: state.actorId,
    });
    return {
      references: result.references ?? [],
      coverageSummary: result.coverageSummary,
      coverageTotals: result.coverageTotals,
    };
  }

  async function placeholderResponseNode(state: ParentChatState): Promise<Partial<ParentChatState>> {
    const { HumanMessage, AIMessage } = await import('@langchain/core/messages');
    const lastMessage = state.messages[state.messages.length - 1];
    const reply = 'Automation planning is not yet available. This feature will allow creating and executing automated test plans in a future update.';
    return {
      messages: [new AIMessage(reply)],
    };
  }

  return new StateGraph(ParentChatAnnotation)
    .addNode('classify_intent', deps.classifyIntentNode)
    .addNode('chat_agent', chatAgentNode)
    .addNode('jira_pipeline', jiraPipelineNode)
    .addNode('coverage_pipeline', coveragePipelineNode)
    .addNode('placeholder_response', placeholderResponseNode)

    .addEdge(START, 'classify_intent')
    .addConditionalEdges('classify_intent', (state: ParentChatState) => {
      switch (state.activeLane) {
        case 'jira_pipeline': return 'jira_pipeline';
        case 'coverage_pipeline': return 'coverage_pipeline';
        case 'automation_task': return 'placeholder_response';
        case 'chat':
        default: return 'chat_agent';
      }
    }, {
      chat_agent: 'chat_agent',
      jira_pipeline: 'jira_pipeline',
      coverage_pipeline: 'coverage_pipeline',
      placeholder_response: 'placeholder_response',
    })

    .addEdge('chat_agent', END)
    .addEdge('jira_pipeline', END)
    .addEdge('coverage_pipeline', END)
    .addEdge('placeholder_response', END)
    .compile({ checkpointer: deps.checkpointer });
}
