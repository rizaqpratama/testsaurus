import { Injectable, Logger, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { EmbeddingService } from '../embedding/embedding.service';
import { JiraService } from '../jira/jira.service';
import { GenerationProfilesService } from '../generation-profiles/generation-profiles.service';
import { ProductKnowledgeService } from '../product-knowledge/product-knowledge.service';
import { TestCasesService } from '../test-cases/test-cases.service';
import { FoldersService } from '../folders/folders.service';
import { buildGenerationGraph, buildRefinementGraph } from './graph/generation-graph';
import type { GenerationState } from './graph/generation-state';
import type { RawProposal } from './graph/gherkin-utils';

export interface ProposedTestCase {
  title: string;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  similarExisting: { id: number; refId: string; title: string; similarity: number }[];
}

const MODEL = 'gemini-3.1-flash-lite';

@Injectable()
export class AiGenerationService implements OnModuleInit {
  private readonly logger = new Logger(AiGenerationService.name);
  private llm: ChatGoogleGenerativeAI | null = null;
  private generationGraph!: ReturnType<typeof buildGenerationGraph>;
  private refinementGraph!: ReturnType<typeof buildRefinementGraph>;

  constructor(
    private readonly config: ConfigService,
    private readonly embeddingService: EmbeddingService,
    private readonly jiraService: JiraService,
    private readonly profilesService: GenerationProfilesService,
    private readonly knowledgeService: ProductKnowledgeService,
    private readonly testCasesService: TestCasesService,
    private readonly foldersService: FoldersService,
  ) {}

  onModuleInit() {
    const apiKey = this.config.get<string>('GOOGLE_API_KEY');
    if (!apiKey) return;

    this.llm = new ChatGoogleGenerativeAI({ model: MODEL, apiKey });
    const graphServices = {
      embeddingService: this.embeddingService,
      knowledgeService: this.knowledgeService,
      foldersService: this.foldersService,
      profilesService: this.profilesService,
      llm: this.llm,
    };
    this.generationGraph = buildGenerationGraph(graphServices);
    this.refinementGraph = buildRefinementGraph(graphServices);
  }

  get isEnabled(): boolean {
    return this.llm !== null;
  }

  async generateFromAC(params: {
    projectId: number;
    acText: string;
    ticketRef?: string;
    profileId?: number;
    folderId?: number;
  }): Promise<{ proposals: ProposedTestCase[]; suggestedBackground: string | null }> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('AI generation not available — GOOGLE_API_KEY not set');
    }

    const { projectId, acText, profileId, folderId } = params;
    const [profileContent, folderBackground] = await this.fetchProfileAndFolder(profileId, folderId);

    const input: Partial<GenerationState> = {
      projectId,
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
    ticketId: string;
    profileId?: number;
    jiraCreds?: { token: string; baseUrl: string; userEmail?: string };
  }): Promise<{ ticket: { id: string; summary: string; acceptanceCriteria: string | null; url: string }; proposals: ProposedTestCase[]; suggestedBackground: string | null }> {
    const ticket = await this.jiraService.getTicket(params.ticketId, params.jiraCreds);
    const acText = ticket.acceptanceCriteria || ticket.summary;
    const { proposals, suggestedBackground } = await this.generateFromAC({
      projectId: params.projectId,
      acText,
      ticketRef: params.ticketId,
      profileId: params.profileId,
    });
    return { ticket, proposals, suggestedBackground };
  }

  async generateProfileSuggestion(params: {
    projectId: number;
    prompt: string;
    folderId?: number;
  }): Promise<string> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('AI services not available — GOOGLE_API_KEY not set');
    }

    const { prompt, folderId } = params;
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
      const response = await this.llm!.invoke(systemPrompt);
      return typeof response.content === 'string' ? response.content : '';
    } catch (err: any) {
      this.logger.error(`Profile suggestion error: ${err.message}`);
      throw new ServiceUnavailableException(`AI suggestion failed: ${err.message}`);
    }
  }

  async refineProposals(params: {
    projectId: number;
    acText: string;
    feedback: string;
    existingProposals: ProposedTestCase[];
    folderId?: number;
    profileId?: number;
  }): Promise<{ proposals: ProposedTestCase[]; suggestedBackground: string | null }> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('AI generation not available — GOOGLE_API_KEY not set');
    }

    const { projectId, acText, feedback, existingProposals, folderId, profileId } = params;
    const [profileContent, folderBackground] = await this.fetchProfileAndFolder(profileId, folderId);

    const existingAsRaw: RawProposal[] = existingProposals.map(({ title, content, priority }) => ({
      title,
      content,
      priority,
    }));

    const input: Partial<GenerationState> = {
      projectId,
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
