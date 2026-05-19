import { StateGraph, START, END, interrupt, BaseCheckpointSaver } from '@langchain/langgraph';
import { AIMessage, SystemMessage, ToolMessage, BaseMessage } from '@langchain/core/messages';
import { LangGraphRunnableConfig } from '@langchain/langgraph';
import { StructuredTool } from '@langchain/core/tools';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { Logger } from '@nestjs/common';
import { ChatAnnotation, ChatState } from './chat-state';
import { INTERRUPT_MARKER, ToolSideEffects } from './chat-tools';
import { MessageReference, KnowledgeReference } from '../ai-chat-message.entity';
import { summarizeLlmError } from '../../llm-model-cards/llm-error-logging';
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

type ContentBlock = { type?: unknown; text?: unknown; [k: string]: unknown };
type TextBlock = { type: 'text'; text: string };

function sanitizeContent(content: unknown): string | TextBlock[] {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';

  const normalized: TextBlock[] = [];
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    const b = block as ContentBlock;

    if (b.type === 'thinking') {
      // Never forward thinking blocks back into provider calls.
      continue;
    }
    if (b.type === 'text' && typeof b.text === 'string') {
      normalized.push({ type: 'text', text: b.text });
    }
  }
  return normalized;
}

function sanitizeMessageForInvoke(message: BaseMessage): BaseMessage {
  const m = message as any;
  if ('content' in m) {
    m.content = sanitizeContent(m.content);
  }
  if (m.kwargs && typeof m.kwargs === 'object' && 'content' in m.kwargs) {
    m.kwargs.content = sanitizeContent(m.kwargs.content);
  }
  if (m.lc_kwargs && typeof m.lc_kwargs === 'object' && 'content' in m.lc_kwargs) {
    m.lc_kwargs.content = sanitizeContent(m.lc_kwargs.content);
  }
  return message;
}

export function buildChatGraph(
  tools: StructuredTool[],
  checkpointer: BaseCheckpointSaver | undefined,
  resolveChatModel: (config: LangGraphRunnableConfig) => Promise<BaseChatModel>,
) {
  const logger = new Logger('ChatGraph');
  const toolsByName = new Map(tools.map((t) => [t.name, t]));

  async function callModel(state: ChatState, config: LangGraphRunnableConfig): Promise<Partial<ChatState>> {
    const llm = await resolveChatModel(config);
    const modelWithTools = llm.bindTools(tools);
    const systemMsg = new SystemMessage(state.systemPrompt);
    const sanitizedHistory = state.messages.map(sanitizeMessageForInvoke);
    let response: AIMessage;
    try {
      response = await modelWithTools.invoke([systemMsg, ...sanitizedHistory]) as AIMessage;
    } catch (error) {
      logger.error(
        `LLM invoke failed: ${JSON.stringify({
          context: {
            actorId: state.actorId,
            projectId: state.projectId,
            sessionId: state.sessionId,
          },
          summary: summarizeLlmError(error),
        })}`,
      );
      throw error;
    }
    response.content = sanitizeContent(response.content);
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
