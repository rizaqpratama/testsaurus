import { StateGraph, START, END, interrupt, BaseCheckpointSaver } from '@langchain/langgraph';
import { AIMessage, SystemMessage, ToolMessage, BaseMessage } from '@langchain/core/messages';
import { LangGraphRunnableConfig } from '@langchain/langgraph';
import { StructuredTool } from '@langchain/core/tools';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatAnnotation, ChatState } from './chat-state';
import { INTERRUPT_MARKER, ToolSideEffects } from './chat-tools';
import { MessageReference, KnowledgeReference } from '../ai-chat-message.entity';
import {
  FolderOption,
  PendingProposalsPayload,
  PendingTestRunPayload,
  PendingTestCaseUpdatePayload,
  PendingJiraQualityPayload,
} from '../ai-chat.service';

/**
 * Parse the JSON envelope returned by every tool.
 * Tools return: JSON.stringify({ output, references?, knowledgeReferences?, pendingXxx?, __needs_interrupt? })
 */
function parseToolResult(raw: string): { output: string } & ToolSideEffects {
  try {
    const parsed = JSON.parse(raw);
    return { output: String(parsed.output ?? raw), ...parsed };
  } catch {
    return { output: raw };
  }
}

export function buildChatGraph(
  tools: StructuredTool[],
  checkpointer: BaseCheckpointSaver | undefined,
  resolveChatModel: (config: LangGraphRunnableConfig) => Promise<BaseChatModel>,
) {
  const toolsByName = new Map(tools.map((t) => [t.name, t]));

  async function callModel(state: ChatState, config: LangGraphRunnableConfig): Promise<Partial<ChatState>> {
    const llm = await resolveChatModel(config);
    const modelWithTools = llm.bindTools(tools);
    const systemMsg = new SystemMessage(state.systemPrompt);
    const response = await modelWithTools.invoke([systemMsg, ...state.messages]);
    return { messages: [response] };
  }

  async function runTools(
    state: ChatState,
    config: LangGraphRunnableConfig,
  ): Promise<Partial<ChatState>> {
    const lastMessage = state.messages[state.messages.length - 1] as AIMessage;
    const toolCalls = lastMessage.tool_calls ?? [];

    const toolMessages: ToolMessage[] = [];
    let pendingProposals: PendingProposalsPayload | undefined;
    let pendingFolderOptions: FolderOption[] | undefined;
    let pendingTestRun: PendingTestRunPayload | undefined;
    let pendingTestCaseUpdate: PendingTestCaseUpdatePayload | undefined;
    let pendingJiraQuality: PendingJiraQualityPayload | undefined;
    const newRefs: MessageReference[] = [];
    const newKnowledge: KnowledgeReference[] = [];
    let shouldInterrupt = false;
    let interruptPayload: PendingProposalsPayload | undefined;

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

      const result = parseToolResult(rawResult);

      if (result.references?.length) newRefs.push(...result.references);
      if (result.knowledgeReferences?.length) newKnowledge.push(...result.knowledgeReferences);
      if (result.pendingProposals) pendingProposals = result.pendingProposals;
      if (result.pendingFolderOptions) pendingFolderOptions = result.pendingFolderOptions;
      if (result.pendingTestRun) pendingTestRun = result.pendingTestRun;
      if (result.pendingTestCaseUpdate) pendingTestCaseUpdate = result.pendingTestCaseUpdate;
      if (result.pendingJiraQuality) pendingJiraQuality = result.pendingJiraQuality;

      if (result[INTERRUPT_MARKER]) {
        shouldInterrupt = true;
        // Prefer pendingJiraQuality (from check_jira_ticket_quality); fall back to pendingProposals
        interruptPayload = (pendingJiraQuality ?? pendingProposals) as PendingProposalsPayload | undefined;
      }

      toolMessages.push(new ToolMessage({ content: result.output, tool_call_id: tc.id! }));
    }

    const updates: Partial<ChatState> = {
      messages: toolMessages,
      ...(newRefs.length ? { references: newRefs } : {}),
      ...(newKnowledge.length ? { knowledgeReferences: newKnowledge } : {}),
      ...(pendingProposals ? { pendingProposals } : {}),
      ...(pendingFolderOptions ? { pendingFolderOptions } : {}),
      ...(pendingTestRun ? { pendingTestRun } : {}),
      ...(pendingTestCaseUpdate ? { pendingTestCaseUpdate } : {}),
      ...(pendingJiraQuality ? { pendingJiraQuality } : {}),
    };

    if (shouldInterrupt) {
      interrupt(interruptPayload);
    }

    return updates;
  }

  function shouldContinue(state: ChatState): 'run_tools' | typeof END {
    const last = state.messages[state.messages.length - 1] as AIMessage;
    if (last?.tool_calls?.length) return 'run_tools';
    return END;
  }

  return new StateGraph(ChatAnnotation)
    .addNode('call_model', callModel)
    .addNode('run_tools', runTools)
    .addEdge(START, 'call_model')
    .addConditionalEdges('call_model', shouldContinue, {
      run_tools: 'run_tools',
      [END]: END,
    })
    .addEdge('run_tools', 'call_model')
    .compile({ checkpointer });
}
