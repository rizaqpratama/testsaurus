import { Injectable, Logger, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { EmbeddingService } from '../../embedding/embedding.service';
import { GenerationProfiles } from './generation-profiles';
import { LlmChatModelFactory } from '../../llm-model-cards/llm-chat-model.factory';
import { LlmModelCards } from './llm-model-cards';
import { ProductKnowledge } from './product-knowledge';
import { TicketReader } from './ticket-reader';
import { CatalogCasesFacade } from '../../test-management/public/catalog-cases.facade';
import { FolderCatalogFacade } from '../../test-management/public/folder-catalog.facade';
import { buildGenerationGraph, buildRefinementGraph, GenerationGraphServices } from './generation/generation-graph';
import type { GenerationState } from './generation/generation-state';
import type { RawProposal } from './generation/gherkin-utils';

export interface ProposedTestCase {
  title: string;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  similarExisting: { id: number; refId: string; title: string; similarity: number }[];
}

/** Runs the generation graphs and the profile-suggestion prompt; shared by the chat tools and the suggestion slice. */
@Injectable()
export class TestCaseGeneration implements OnModuleInit {
  private readonly logger = new Logger(TestCaseGeneration.name);
  private generationGraph!: ReturnType<typeof buildGenerationGraph>;
  private refinementGraph!: ReturnType<typeof buildRefinementGraph>;

  constructor(
    private readonly embeddingService: EmbeddingService,
    private readonly tickets: TicketReader,
    private readonly profilesService: GenerationProfiles,
    private readonly knowledgeService: ProductKnowledge,
    private readonly testCasesService: CatalogCasesFacade,
    private readonly foldersService: FolderCatalogFacade,
    private readonly llmModelCards: LlmModelCards,
    private readonly llmFactory: LlmChatModelFactory,
  ) {}

  onModuleInit() {
    const graphServices: GenerationGraphServices = {
      embeddingService: this.embeddingService,
      knowledgeService: this.knowledgeService,
      foldersService: this.foldersService,
      profilesService: this.profilesService,
      resolveLlm: async (state: GenerationState) => {
        const resolved = await this.llmModelCards.resolveForGeneration(state.actorUserId, state.modelCardId);
        return resolved.useFallbackGemini
          ? this.llmFactory.createFallbackGemini({ reasoningEffort: 'medium' })
          : this.llmFactory.createChatModel(resolved.card!, state.actorUserId, { reasoningEffort: 'medium' });
      },
    };
    this.generationGraph = buildGenerationGraph(graphServices);
    this.refinementGraph = buildRefinementGraph(graphServices);
  }

  /** Graphs are compiled at startup; availability depends on platform cards or GOOGLE_API_KEY. */
  get isEnabled(): boolean {
    return !!this.generationGraph;
  }

  private async assertLlmAvailable(): Promise<void> {
    if (!(await this.llmModelCards.isChatLlmAvailable())) {
      throw new ServiceUnavailableException(
        'AI generation is not configured. Set a platform default model card and provider API keys, or set GOOGLE_API_KEY as a fallback.',
      );
    }
  }

  async generateFromAC(params: {
    projectId: number;
    userId: number;
    acText: string;
    ticketRef?: string;
    profileId?: number;
    folderId?: number;
    modelCardId?: number;
  }): Promise<{ proposals: ProposedTestCase[]; suggestedBackground: string | null }> {
    await this.assertLlmAvailable();

    const { projectId, userId, acText, profileId, folderId, modelCardId } = params;
    const [profileContent, folderBackground] = await this.fetchProfileAndFolder(profileId, folderId);

    const input: Partial<GenerationState> = {
      projectId,
      actorUserId: userId,
      modelCardId,
      acText,
      profileContent,
      folderBackground,
      existingContext: '',
      proposals: [],
      suggestedBackground: null,
    };

    try {
      const result = await this.generationGraph.invoke(input as GenerationState);
      return { proposals: result.proposals, suggestedBackground: result.suggestedBackground };
    } catch (err: any) {
      this.logger.error(`Generation error: ${err.message}`);
      throw new ServiceUnavailableException(`AI generation failed: ${err.message}`);
    }
  }

  async generateFromJira(params: {
    projectId: number;
    userId: number;
    ticketId: string;
    profileId?: number;
    modelCardId?: number;
    jiraCreds?: { token: string; userEmail?: string };
  }): Promise<{ ticket: { id: string; summary: string; acceptanceCriteria: string | null; url: string }; proposals: ProposedTestCase[]; suggestedBackground: string | null }> {
    const ticket = await this.tickets.getTicket(params.ticketId, params.jiraCreds);
    const acText = ticket.acceptanceCriteria || ticket.summary;
    const { proposals, suggestedBackground } = await this.generateFromAC({
      projectId: params.projectId,
      userId: params.userId,
      acText,
      ticketRef: params.ticketId,
      profileId: params.profileId,
      modelCardId: params.modelCardId,
    });
    return { ticket, proposals, suggestedBackground };
  }

  async generateProfileSuggestion(params: {
    projectId: number;
    userId: number;
    prompt: string;
    folderId?: number;
    modelCardId?: number;
  }): Promise<string> {
    await this.assertLlmAvailable();

    const { prompt, folderId, userId, modelCardId } = params;
    let patternContext = '';

    if (folderId) {
      const result = await this.testCasesService.findByFolder(folderId, { projectId: params.projectId, limit: 10 }) as any;
      const tcs = result.data;
      if (tcs?.length > 0) {
        patternContext = tcs
          .map((tc: any) => `Title: ${tc.title}\nContent:\n${tc.content.slice(0, 300)}...`)
          .join('\n\n---\n\n');
      }
    }

    const systemPrompt = `You are a QA Architect. Your task is to generate a set of "Generation Profile Guidelines".
These guidelines will be used by an AI to generate Gherkin test cases.
Guidelines should be concise, actionable, and formatted as a list or a set of rules.

Focus on:
- Terminology and naming conventions.
- Tone and style (how detailed the steps should be).
- Specific coverage requirements (e.g., negative scenarios, security, edge cases).
- Gherkin best practices.

${patternContext ? `\nExisting test patterns found in this module:\n${patternContext}\n` : ''}

Generate guidelines based on the following user intent:
"${prompt}"

Return ONLY the plain-text guidelines with no markdown fences, no introduction, and no explanation.`;

    try {
      const resolved = await this.llmModelCards.resolveForGeneration(userId, modelCardId);
      const llm = resolved.useFallbackGemini
        ? this.llmFactory.createFallbackGemini({ reasoningEffort: 'medium' })
        : this.llmFactory.createChatModel(resolved.card!, userId, { reasoningEffort: 'medium' });
      // Prevent nested suggestion model output from leaking into outer chat stream callbacks.
      const response = await llm.invoke(systemPrompt, { callbacks: [] });
      return typeof response.content === 'string' ? response.content : '';
    } catch (err: any) {
      this.logger.error(`Profile suggestion error: ${err.message}`);
      throw new ServiceUnavailableException(`AI suggestion failed: ${err.message}`);
    }
  }

  async refineProposals(params: {
    projectId: number;
    userId: number;
    acText: string;
    feedback: string;
    existingProposals: ProposedTestCase[];
    folderId?: number;
    profileId?: number;
    modelCardId?: number;
  }): Promise<{ proposals: ProposedTestCase[]; suggestedBackground: string | null }> {
    await this.assertLlmAvailable();

    const { projectId, userId, acText, feedback, existingProposals, folderId, profileId, modelCardId } = params;
    const [profileContent, folderBackground] = await this.fetchProfileAndFolder(profileId, folderId);

    const existingAsRaw: RawProposal[] = existingProposals.map(({ title, content, priority }) => ({
      title,
      content,
      priority,
    }));

    const input: Partial<GenerationState> = {
      projectId,
      actorUserId: userId,
      modelCardId,
      acText,
      feedback,
      existingProposals: existingAsRaw,
      profileContent,
      folderBackground,
      existingContext: '',
      proposals: [],
      suggestedBackground: null,
    };

    try {
      const result = await this.refinementGraph.invoke(input as GenerationState);
      return { proposals: result.proposals, suggestedBackground: result.suggestedBackground };
    } catch (err: any) {
      this.logger.error(`Refinement error: ${err.message}`);
      throw new ServiceUnavailableException(`AI refinement failed: ${err.message}`);
    }
  }

  private async fetchProfileAndFolder(
    profileId?: number,
    folderId?: number,
  ): Promise<[string | undefined, string | undefined]> {
    const [profileContent, folderBackground] = await Promise.all([
      profileId
        ? this.profilesService.findOne(profileId).then((p) => p.content).catch(() => undefined)
        : Promise.resolve(undefined),
      folderId
        ? this.foldersService.findOne(folderId).then((f) => f.background?.trim() || undefined).catch(() => undefined)
        : Promise.resolve(undefined),
    ]);
    return [profileContent, folderBackground];
  }
}
