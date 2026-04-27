import { StateGraph, START, END, interrupt, BaseCheckpointSaver } from '@langchain/langgraph';
import { AIMessage, SystemMessage, ToolMessage, BaseMessage } from '@langchain/core/messages';
import { LangGraphRunnableConfig } from '@langchain/langgraph';
import { StructuredTool } from '@langchain/core/tools';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatAnnotation, ChatState } from './chat-state';
import { INTERRUPT_MARKER, ToolSideEffects } from './chat-tools';
import { MessageReference, KnowledgeReference } from '../ai-chat-message.entity';
import { FolderOption, PendingProposalsPayload, PendingTestCaseUpdatePayload, PendingTestRunPayload } from '../ai-chat.service';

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
  llm: ChatGoogleGenerativeAI,
  checkpointer?: BaseCheckpointSaver,
) {
  const modelWithTools = llm.bindTools(tools);
  const toolsByName = new Map(tools.map((t) => [t.name, t]));

  // ── Node: call_model ──────────────────────────────────────────────────────
  async function callModel(state: ChatState): Promise<Partial<ChatState>> {
    const systemMsg = new SystemMessage(state.systemPrompt);
    const response = await modelWithTools.invoke([systemMsg, ...state.messages]);
    return { messages: [response] };
  }

  // ── Node: run_tools ───────────────────────────────────────────────────────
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

      if (result[INTERRUPT_MARKER]) {
        shouldInterrupt = true;
        interruptPayload = pendingProposals;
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
    };

    if (shouldInterrupt) {
      interrupt(interruptPayload);
    }

    return updates;
  }

  // ── Conditional edge ──────────────────────────────────────────────────────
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
