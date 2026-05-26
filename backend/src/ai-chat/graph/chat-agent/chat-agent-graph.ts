import type { BaseCheckpointSaver, LangGraphRunnableConfig } from '@langchain/langgraph';
import { StructuredTool } from '@langchain/core/tools';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { buildChatGraph } from '../chat-graph';

export interface ChatAgentGraphDeps {
  checkpointer: BaseCheckpointSaver | undefined;
  tools: StructuredTool[];
  resolveChatModel: (config: LangGraphRunnableConfig) => Promise<BaseChatModel>;
}

export function buildChatAgentGraph(deps: ChatAgentGraphDeps) {
  return buildChatGraph(deps.tools, deps.checkpointer, deps.resolveChatModel);
}
