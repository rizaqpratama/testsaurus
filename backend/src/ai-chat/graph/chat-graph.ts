import { StateGraph, START, END, interrupt, BaseCheckpointSaver } from '@langchain/langgraph';
import { AIMessage, SystemMessage, ToolMessage, BaseMessage } from '@langchain/core/messages';
import { LangGraphRunnableConfig } from '@langchain/langgraph';
import { StructuredTool } from '@langchain/core/tools';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { Logger } from '@nestjs/common';
import { ChatAnnotation, ChatState } from './chat-state';
import { INTERRUPT_MARKER, ToolSideEffects } from './chat-tools';
import { MessageReference, KnowledgeReference } from '../../intelligence/domain/ai-chat-message.entity';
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
 * Tools return: JSON.stringify({ output, modelOutput?, publicOutput?, internalOutput?, references?, knowledgeReferences?, pendingXxx?, __needs_interrupt? })
 */
function parseToolResult(raw: string): { modelOutput: string; publicOutput: string; output: string } & ToolSideEffects {
  try {
    const parsed = JSON.parse(raw);
    const modelOutput = String(parsed.modelOutput ?? parsed.internalOutput ?? parsed.output ?? '');
    const publicOutput = String(parsed.publicOutput ?? '');
    return { modelOutput, publicOutput, output: publicOutput, ...parsed };
  } catch {
    return { modelOutput: raw, publicOutput: '', output: '' };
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

  const summarizeMessages = (messages: BaseMessage[]) =>
    messages.map((m, i) => {
      const role = (m as any)?._getType?.() ?? m.constructor?.name ?? 'unknown';
      const content = typeof (m as any).content === 'string'
        ? (m as any).content
        : JSON.stringify((m as any).content ?? '');
      return {
        index: i,
        role,
        preview: content.slice(0, 240),
      };
    });

  const summarizeState = (state: ChatState) => ({
    sessionId: state.sessionId,
    actorId: state.actorId,
    projectId: state.projectId,
    messageCount: state.messages.length,
    hasPendingProposals: !!state.pendingProposals,
    hasPendingJiraQuality: !!state.pendingJiraQuality,
    hasPendingTestRun: !!state.pendingTestRun,
    hasPendingTestCaseUpdate: !!state.pendingTestCaseUpdate,
  });

  async function callModel(state: ChatState, config: LangGraphRunnableConfig): Promise<Partial<ChatState>> {
    logger.debug(`call_model:start ${JSON.stringify(summarizeState(state))}`);
    const llm = await resolveChatModel(config);
    const modelWithTools = llm.bindTools(tools);
    const systemMsg = new SystemMessage(state.systemPrompt);
    const sanitizedHistory = state.messages.map(sanitizeMessageForInvoke);
    logger.debug(`call_model:messages ${JSON.stringify(summarizeMessages([systemMsg, ...sanitizedHistory]))}`);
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
    logger.debug(`call_model:response ${JSON.stringify({
      hasToolCalls: !!response.tool_calls?.length,
      toolCalls: (response.tool_calls ?? []).map((tc) => ({ id: tc.id, name: tc.name })),
      preview: typeof response.content === 'string' ? response.content.slice(0, 240) : JSON.stringify(response.content).slice(0, 240),
    })}`);
    return { messages: [response] };
  }

  async function runTools(
    state: ChatState,
    config: LangGraphRunnableConfig,
  ): Promise<Partial<ChatState>> {
    logger.debug(`run_tools:start ${JSON.stringify(summarizeState(state))}`);
    const lastMessage = state.messages[state.messages.length - 1] as AIMessage;
    const toolCalls = lastMessage.tool_calls ?? [];
    logger.debug(`run_tools:tool_calls ${JSON.stringify(toolCalls.map((tc) => ({ id: tc.id, name: tc.name, args: tc.args })))}`);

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
      const allowed = (config.configurable as any)?.allowedToolNames as string[] | undefined;
      if (allowed && !allowed.includes(tc.name)) {
        toolMessages.push(new ToolMessage({ content: `Tool "${tc.name}" is not allowed in this intent lane.`, tool_call_id: tc.id! }));
        continue;
      }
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
      logger.debug(`run_tools:tool_result ${JSON.stringify({
        tool: tc.name,
        toolCallId: tc.id,
        modelOutputPreview: (result.modelOutput ?? '').slice(0, 240),
        publicOutputPreview: (result.publicOutput ?? '').slice(0, 240),
        hasPendingProposals: !!result.pendingProposals,
        hasPendingJiraQuality: !!result.pendingJiraQuality,
        interrupt: !!result[INTERRUPT_MARKER],
      })}`);

      if (result.references?.length) newRefs.push(...result.references);
      if (result.knowledgeReferences?.length) newKnowledge.push(...result.knowledgeReferences);
      if (result.pendingProposals) pendingProposals = result.pendingProposals;
      if (result.pendingFolderOptions) pendingFolderOptions = result.pendingFolderOptions;
      if (result.pendingTestRun) pendingTestRun = result.pendingTestRun;
      if (result.pendingTestCaseUpdate) pendingTestCaseUpdate = result.pendingTestCaseUpdate;
      if (result.pendingJiraQuality) pendingJiraQuality = result.pendingJiraQuality;

      if (result[INTERRUPT_MARKER]) {
        shouldInterrupt = true;
        // For generation/review interrupts, always prefer proposals over stale prior quality payload.
        interruptPayload = (pendingProposals ?? pendingJiraQuality) as PendingProposalsPayload | undefined;
        // Do not feed interrupt tool output back into the model loop.
        continue;
      }

      if (result.modelOutput.trim().length > 0) {
        toolMessages.push(new ToolMessage({ content: result.modelOutput, tool_call_id: tc.id! }));
      }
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
      ...(pendingProposals ? { pendingJiraQuality: undefined } : {}),
    };

    if (shouldInterrupt) {
      logger.debug(`run_tools:interrupt ${JSON.stringify({ hasPayload: !!interruptPayload })}`);
      interrupt(interruptPayload);
    }

    logger.debug(`run_tools:updates ${JSON.stringify({
      toolMessages: toolMessages.length,
      hasPendingProposals: !!updates.pendingProposals,
      hasPendingJiraQuality: !!updates.pendingJiraQuality,
      hasPendingFolderOptions: !!updates.pendingFolderOptions,
      hasPendingTestRun: !!updates.pendingTestRun,
      hasPendingTestCaseUpdate: !!updates.pendingTestCaseUpdate,
    })}`);

    return updates;
  }

  function shouldContinue(state: ChatState): 'run_tools' | typeof END {
    const last = state.messages[state.messages.length - 1] as AIMessage;
    const decision = last?.tool_calls?.length ? 'run_tools' : END;
    logger.debug(`should_continue ${JSON.stringify({
      sessionId: state.sessionId,
      hasToolCalls: !!last?.tool_calls?.length,
      toolCallNames: (last?.tool_calls ?? []).map((tc) => tc.name),
      decision,
    })}`);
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
