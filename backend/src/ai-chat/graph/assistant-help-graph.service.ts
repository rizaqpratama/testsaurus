import { Injectable, OnModuleInit } from '@nestjs/common';
import { MemorySaver } from '@langchain/langgraph-checkpoint';
import { HumanMessage, AIMessageChunk } from '@langchain/core/messages';
import { WorkflowRegistryService } from '../../workflows/workflow-registry.service';
import { WorkflowMetadataService } from '../../workflows/workflow-metadata.service';
import { PromptTemplatesService } from '../../prompt-templates/prompt-templates.service';
import { AppManualService } from '../app-manual.service';
import { LlmChatModelFactory } from '../../llm-model-cards/llm-chat-model.factory';
import { ResolvedLlmForChat } from '../../llm-model-cards/llm-model-cards.service';
import { buildAssistantHelpGraph } from './assistant-help.graph';
import { makeAssistantHelpTools } from './assistant-help-tools';
import { summarizeLlmError } from '../../llm-model-cards/llm-error-logging';

@Injectable()
export class AssistantHelpGraphService implements OnModuleInit {
  private graph!: ReturnType<typeof buildAssistantHelpGraph>;
  private initialized = false;

  constructor(
    private readonly workflowRegistry: WorkflowRegistryService,
    private readonly workflowMetadata: WorkflowMetadataService,
    private readonly promptTemplates: PromptTemplatesService,
    private readonly appManual: AppManualService,
    private readonly llmFactory: LlmChatModelFactory,
  ) {}

  onModuleInit(): void {
    const tools = makeAssistantHelpTools({
      workflowRegistry: this.workflowRegistry,
      workflowMetadata: this.workflowMetadata,
      promptTemplates: this.promptTemplates,
      appManual: this.appManual,
    });
    const resolveChatModel = async (cfg: any) => {
      const resolved = cfg?.configurable?.__resolvedChatLlm as ResolvedLlmForChat;
      const actorId = cfg?.configurable?.actorId as number;
      if (!resolved) throw new Error('Missing __resolvedChatLlm for assistant_help graph');
      if (resolved.useFallbackGemini) return this.llmFactory.createFallbackGemini();
      if (!resolved.card) throw new Error('Missing resolved model card');
      return this.llmFactory.createChatModel(resolved.card, actorId);
    };
    this.graph = buildAssistantHelpGraph(tools, new MemorySaver(), resolveChatModel);
    this.initialized = true;
  }

  get isReady(): boolean {
    return this.initialized;
  }

  async generate(
    sessionId: number,
    actorId: number,
    projectId: number,
    message: string,
    options: { pathname?: string; resolvedLlm: ResolvedLlmForChat },
  ): Promise<string> {
    if (!this.initialized) {
      throw new Error('Assistant help graph not initialized');
    }

    const systemPrompt = [
      'You are Testsaurus assistant help lane.',
      'Goal: answer user help/how-to questions clearly and concisely.',
      'You may use read-only tools for context.',
      'Never output raw JSON, raw tool payloads, or internal thinking.',
      'If user asks for a mutating/generation action, explain it should go through the corresponding workflow.',
    ].join('\n');

    const threadId = `assistant-help-${sessionId}`;
    const input = {
      messages: [new HumanMessage(message)],
      systemPrompt,
    };

    const config = {
      configurable: {
        thread_id: threadId,
        actorId,
        projectId,
        pathname: options.pathname,
        userMessage: message,
        __resolvedChatLlm: options.resolvedLlm,
      },
      streamMode: 'messages' as const,
    };

    let fullReply = '';
    try {
      for await (const [msg] of await this.graph.stream(input, config as any) as any) {
        if (msg instanceof AIMessageChunk) {
          const chunk = this.extractChunkText(msg.content);
          if (chunk) fullReply += chunk;
        }
      }
    } catch (error) {
      throw new Error(`Assistant help graph failed: ${JSON.stringify(summarizeLlmError(error))}`);
    }

    return fullReply.trim();
  }

  private extractChunkText(content: unknown): string {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content
      .filter((block: any) => block?.type === 'text' && typeof block?.text === 'string')
      .map((block: any) => block.text as string)
      .join('');
  }
}

