import { LangGraphRunnableConfig } from '@langchain/langgraph';
import { MemorySaver } from '@langchain/langgraph-checkpoint';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiGenerationService } from '../../ai-generation/ai-generation.service';
import { EmbeddingService } from '../../embedding/embedding.service';
import { GenerationProfilesService } from '../../generation-profiles/generation-profiles.service';
import { JiraService } from '../../jira/jira.service';
import { LlmChatModelFactory } from '../../llm-model-cards/llm-chat-model.factory';
import { LlmModelCardsService } from '../../llm-model-cards/llm-model-cards.service';
import { ProductKnowledgeService } from '../../product-knowledge/product-knowledge.service';
import { CatalogCasesFacade } from '../../test-management/public/catalog-cases.facade';
import { CoverageFacade } from '../../test-management/public/coverage.facade';
import { FolderCatalogFacade } from '../../test-management/public/folder-catalog.facade';
import { AiChatSession } from '../../intelligence/domain/ai-chat-session.entity';
import { IntentControllerService, IntentSessionState } from '../intent-controller.service';
import { buildChatAgentGraph } from './chat-agent/chat-agent-graph';
import { ChatToolConfigurable, makeChatTools } from './chat-tools';
import { buildCoveragePipelineGraph } from './coverage-pipeline/coverage-pipeline-graph';
import type { CoveragePipelineServices } from './coverage-pipeline/coverage-pipeline-nodes';
import type { IntentDecision } from './intent.types';
import { buildJiraPipelineGraph } from './jira-pipeline/jira-pipeline-graph';
import type { JiraPipelineServices } from './jira-pipeline/jira-pipeline-nodes';
import { buildParentChatGraph, ParentChatGraphDeps } from './parent-chat-graph';
import { createClassifyIntentNode } from './parent-chat-nodes';
import { JiraQualityEvaluationService } from './shared/jira-quality-evaluation.service';

export interface ParentChatRouteDecision {
  lane: string;
  intentDecision: IntentDecision;
  nextIntentState: IntentSessionState;
  confirmReply?: string;
  workflowIntent?: string;
}

@Injectable()
export class ParentChatGraphService implements OnModuleInit {
  private readonly logger = new Logger(ParentChatGraphService.name);
  private compiledGraph: ReturnType<typeof buildParentChatGraph> | null = null;
  private checkpointer!: PostgresSaver | MemorySaver;

  constructor(
    private readonly config: ConfigService,
    private readonly coverageCatalog: CoverageFacade,
    private readonly intentController: IntentControllerService,
    private readonly embeddingService: EmbeddingService,
    private readonly knowledgeService: ProductKnowledgeService,
    private readonly aiGenerationService: AiGenerationService,
    private readonly foldersService: FolderCatalogFacade,
    private readonly profilesService: GenerationProfilesService,
    private readonly jiraService: JiraService,
    private readonly testCasesService: CatalogCasesFacade,
    private readonly llmModelCards: LlmModelCardsService,
    private readonly llmFactory: LlmChatModelFactory,
  ) {}

  async onModuleInit(): Promise<void> {
    const resolveChatModel = async (cfg: LangGraphRunnableConfig) => {
      const c = cfg.configurable as ChatToolConfigurable;
      const r = c.__resolvedChatLlm;
      if (!r) throw new Error('Missing __resolvedChatLlm in graph configurable');
      if (r.useFallbackGemini) return this.llmFactory.createFallbackGemini({ reasoningEffort: 'medium' });
      if (!r.card) throw new Error('Missing resolved model card');
      return this.llmFactory.createChatModel(r.card, c.actorId, { reasoningEffort: 'medium' });
    };

    const tools = makeChatTools({
      embeddingService: this.embeddingService,
      knowledgeService: this.knowledgeService,
      aiGenerationService: this.aiGenerationService,
      foldersService: this.foldersService,
      profilesService: this.profilesService,
      jiraService: this.jiraService,
      testCasesService: this.testCasesService,
      resolveChatModel,
    });

    const dbHost = this.config.get<string>('DB_HOST', 'localhost');
    const dbPort = this.config.get<string>('DB_PORT', '5432');
    const dbUser = this.config.get<string>('DB_USERNAME', 'testsaurus_dev');
    const dbPass = this.config.get<string>('DB_PASSWORD', 'testsaurus_dev');
    const dbName = this.config.get<string>('DB_NAME', 'testsaurus');
    const dbUrl = `postgresql://${dbUser}:${dbPass}@${dbHost}:${dbPort}/${dbName}`;
    this.checkpointer = PostgresSaver.fromConnString(dbUrl);
    try {
      await this.checkpointer.setup();
    } catch (err: any) {
      this.logger.warn(`Parent graph checkpointer setup failed: ${err.message} — falling back to in-memory`);
      this.checkpointer = new MemorySaver();
    }

    const jiraQualityEvaluation = new JiraQualityEvaluationService(
      this.jiraService,
      this.llmModelCards,
      this.llmFactory,
    );
    const jiraServices: JiraPipelineServices = {
      jiraQualityEvaluation,
      jiraService: this.jiraService,
      embeddingService: this.embeddingService,
      profilesService: this.profilesService,
      aiGenerationService: this.aiGenerationService,
      testCasesService: this.testCasesService,
      llmModelCards: this.llmModelCards,
      llmFactory: this.llmFactory,
    };
    const coverageServices: CoveragePipelineServices = {
      catalog: this.coverageCatalog,
      embeddingService: this.embeddingService,
      llmModelCards: this.llmModelCards,
      llmFactory: this.llmFactory,
    };

    const compiledChatAgent = buildChatAgentGraph({
      tools,
      checkpointer: this.checkpointer,
      resolveChatModel,
    });
    const compiledJiraPipeline = buildJiraPipelineGraph(jiraServices, { checkpointer: this.checkpointer });
    const compiledCoveragePipeline = buildCoveragePipelineGraph(coverageServices, this.checkpointer);

    const deps: ParentChatGraphDeps = {
      checkpointer: this.checkpointer,
      compiledChatAgent,
      compiledJiraPipeline,
      compiledCoveragePipeline,
      classifyIntentNode: createClassifyIntentNode(this.intentController),
    };

    this.compiledGraph = buildParentChatGraph(deps);
    this.logger.log('Parent chat graph compiled');
  }

  get graph() {
    if (!this.compiledGraph) throw new Error('ParentChatGraphService not initialized. Call initializeGraph() first.');
    return this.compiledGraph;
  }

  /** Run the Jira pipeline subgraph independently (no streaming, returns final state).
   *  Useful for API endpoints and scheduled jobs that don't need SSE token events. */
  async runJiraPipeline(input: {
    jiraTicketId: string;
    projectId: number;
    actorId: number;
    jiraCreds?: { token: string; userEmail?: string };
    profileId?: number;
    folderId?: number;
  }) {
    if (!this.compiledGraph) throw new Error('ParentChatGraphService not initialized.');
    const jiraGraph = buildJiraPipelineGraph({
      jiraQualityEvaluation: new JiraQualityEvaluationService(this.jiraService, this.llmModelCards, this.llmFactory),
      jiraService: this.jiraService,
      embeddingService: this.embeddingService,
      profilesService: this.profilesService,
      aiGenerationService: this.aiGenerationService,
      testCasesService: this.testCasesService,
      llmModelCards: this.llmModelCards,
      llmFactory: this.llmFactory,
    }, { checkpointer: this.checkpointer });
    return jiraGraph.invoke({
      jiraTicketId: input.jiraTicketId,
      projectId: input.projectId,
      actorId: input.actorId,
      jiraCreds: input.jiraCreds,
      selectedProfileId: input.profileId,
      selectedFolderId: input.folderId,
    }, {
      configurable: {
        thread_id: `jira-subgraph-${input.projectId}-${input.actorId}-${Date.now()}`,
      },
    } as any);
  }

  /** Run the Coverage pipeline subgraph independently. */
  async runCoveragePipeline(input: {
    coverageQuery: string;
    projectId: number;
    actorId: number;
  }) {
    if (!this.compiledGraph) throw new Error('ParentChatGraphService not initialized.');
    const coverageGraph = buildCoveragePipelineGraph({
      catalog: this.coverageCatalog,
      embeddingService: this.embeddingService,
      llmModelCards: this.llmModelCards,
      llmFactory: this.llmFactory,
    }, this.checkpointer as any);
    return coverageGraph.invoke({
      coverageQuery: input.coverageQuery,
      projectId: input.projectId,
      actorId: input.actorId,
    });
  }

  /** Compatibility shim for Phase 1 — delegates to IntentControllerService directly.
   *  Phase 5 will replace callers with graph.stream() invocations. */
  async decideRoute(input: {
    message: string;
    pathname?: string;
    recentMessages?: string[];
    session: AiChatSession;
    userId: number;
    currentState: IntentSessionState;
  }): Promise<ParentChatRouteDecision> {
    const decision = await this.intentController.decide(
      {
        message: input.message,
        pathname: input.pathname,
        recentMessages: input.recentMessages,
        session: input.session,
        userId: input.userId,
      },
      input.currentState,
    );

    const intentToLane: Record<string, string> = {
      assistant_help: 'chat',
      test_case_generation: 'jira_pipeline',
      jira_generation: 'jira_pipeline',
      coverage_analysis: 'coverage_pipeline',
      automation_task: 'automation_task',
    };
    const lane = intentToLane[decision.intent] ?? 'chat';

    let confirmReply: string | undefined;
    const nextIntentState: IntentSessionState = {
      ...input.currentState,
      activeIntent: decision.intent,
      lastStableIntent: decision.switchType === 'stay' ? decision.intent : (input.currentState.lastStableIntent ?? decision.intent),
      intentHistory: [
        ...(input.currentState.intentHistory ?? []),
        { intent: decision.intent, confidence: decision.confidence, at: new Date().toISOString() },
      ],
    };

    if (decision.switchType === 'confirm') {
      confirmReply = `Before switching to ${decision.intent}, please confirm.`;
      nextIntentState.pendingAction = {
        type: 'confirm_switch' as const,
        targetIntent: decision.intent,
        reason: decision.reason,
      };
    } else {
      nextIntentState.pendingAction = null;
    }

    return {
      lane,
      intentDecision: decision,
      nextIntentState,
      confirmReply,
      workflowIntent: decision.mode === 'workflow' ? decision.intent : undefined,
    };
  }
}
