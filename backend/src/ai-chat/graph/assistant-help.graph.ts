import { StateGraph, START, END, BaseCheckpointSaver } from '@langchain/langgraph';
import { AIMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import { LangGraphRunnableConfig } from '@langchain/langgraph';
import { StructuredTool } from '@langchain/core/tools';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AssistantHelpAnnotation, AssistantHelpState } from './assistant-help-state';

function parseToolResult(raw: string): { modelOutput: string } {
  try {
    const parsed = JSON.parse(raw);
    return { modelOutput: String(parsed.modelOutput ?? parsed.output ?? '') };
  } catch {
    return { modelOutput: raw };
  }
}

export function buildAssistantHelpGraph(
  tools: StructuredTool[],
  checkpointer: BaseCheckpointSaver | undefined,
  resolveChatModel: (config: LangGraphRunnableConfig) => Promise<BaseChatModel>,
) {
  const toolsByName = new Map(tools.map((t) => [t.name, t]));

  async function callModel(state: AssistantHelpState, config: LangGraphRunnableConfig): Promise<Partial<AssistantHelpState>> {
    const llm = await resolveChatModel(config);
    const modelWithTools = llm.bindTools(tools);
    const response = await modelWithTools.invoke([new SystemMessage(state.systemPrompt), ...state.messages]) as AIMessage;
    return { messages: [response] };
  }

  async function runTools(state: AssistantHelpState, config: LangGraphRunnableConfig): Promise<Partial<AssistantHelpState>> {
    const lastMessage = state.messages[state.messages.length - 1] as AIMessage;
    const toolCalls = lastMessage.tool_calls ?? [];
    const toolMessages: ToolMessage[] = [];
    for (const tc of toolCalls) {
      const toolFn = toolsByName.get(tc.name);
      if (!toolFn) {
        toolMessages.push(new ToolMessage({ content: `Tool "${tc.name}" is not available.`, tool_call_id: tc.id! }));
        continue;
      }
      let rawResult: string;
      try {
        rawResult = await toolFn.invoke(tc.args as Record<string, unknown>, config);
      } catch (err: any) {
        rawResult = JSON.stringify({ output: `Tool error: ${err.message}` });
      }
      const parsed = parseToolResult(rawResult);
      toolMessages.push(new ToolMessage({ content: parsed.modelOutput, tool_call_id: tc.id! }));
    }
    return { messages: toolMessages };
  }

  function shouldContinue(state: AssistantHelpState): 'run_tools' | typeof END {
    const last = state.messages[state.messages.length - 1] as AIMessage;
    return last?.tool_calls?.length ? 'run_tools' : END;
  }

  return new StateGraph(AssistantHelpAnnotation)
    .addNode('call_model', callModel)
    .addNode('run_tools', runTools)
    .addEdge(START, 'call_model')
    .addConditionalEdges('call_model', shouldContinue, { run_tools: 'run_tools', [END]: END })
    .addEdge('run_tools', 'call_model')
    .compile({ checkpointer });
}

