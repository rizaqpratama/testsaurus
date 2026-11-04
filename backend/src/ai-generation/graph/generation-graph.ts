import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { END, START, StateGraph } from '@langchain/langgraph';
import { Logger } from '@nestjs/common';
import { EmbeddingService } from '../../embedding/embedding.service';
import { GenerationProfilesService } from '../../generation-profiles/generation-profiles.service';
import { summarizeLlmError } from '../../llm-model-cards/llm-error-logging';
import { ProductKnowledgeService } from '../../product-knowledge/product-knowledge.service';
import { FolderCatalogFacade } from '../../test-management/public/folder-catalog.facade';
import type { ProposedTestCase } from '../ai-generation.service';
import { GenerationAnnotation, GenerationState } from './generation-state';
import {
  buildPrompt,
  buildRefinementPrompt,
  extractBackground,
  fixGherkin,
  parseProposed,
  stripGherkinHeaders,
  validateGherkin,
} from './gherkin-utils';

export interface GenerationGraphServices {
  embeddingService: EmbeddingService;
  knowledgeService: ProductKnowledgeService;
  foldersService: FolderCatalogFacade;
  profilesService: GenerationProfilesService;
  resolveLlm: (state: GenerationState) => Promise<BaseChatModel>;
}

const logger = new Logger('GenerationGraph');

function buildGraph(
  services: GenerationGraphServices,
  promptBuilder: (state: GenerationState) => string,
) {
  const { embeddingService, knowledgeService, resolveLlm } = services;

  async function fetchContext(state: GenerationState): Promise<Partial<GenerationState>> {
    const [similar, knowledgeChunks] = await Promise.all([
      embeddingService.isEnabled
        ? embeddingService.searchByText(state.projectId, state.acText, 5).catch(() => [])
        : Promise.resolve([]),
      knowledgeService.searchChunks(state.projectId, state.acText, 3).catch(() => []),
    ]);

    const existingContext = similar.length > 0
      ? similar.map((tc) => `Title: ${tc.title}\n---`).join('\n')
      : '';

    const knowledgeContext = knowledgeChunks.length > 0
      ? knowledgeChunks.map((c) => c.content).join('\n\n---\n\n')
      : undefined;

    return { existingContext, knowledgeContext };
  }

  async function generate(state: GenerationState): Promise<Partial<GenerationState>> {
    const llm = await resolveLlm(state);
    const prompt = promptBuilder(state);
    let response;
    try {
      // Prevent nested generation model output from leaking into outer chat stream callbacks.
      response = await llm.invoke(prompt, { callbacks: [] });
    } catch (error) {
      logger.error(
        `LLM generation invoke failed: ${JSON.stringify({
          context: {
            actorUserId: state.actorUserId,
            projectId: state.projectId,
            modelCardId: state.modelCardId ?? null,
          },
          projectId: state.projectId,
          summary: summarizeLlmError(error),
        })}`,
      );
      throw error;
    }
    const rawText = typeof response.content === 'string' ? response.content : '';

    const rawProposed = parseProposed(rawText);
    if (!rawProposed.length) {
      return { proposals: [], suggestedBackground: null };
    }

    let suggestedBackground: string | null = null;
    const cleaned = rawProposed.map((tc) => {
      const bg = extractBackground(tc.content);
      if (bg && !suggestedBackground) suggestedBackground = bg;
      return { ...tc, content: stripGherkinHeaders(tc.content) };
    });

    return { proposals: cleaned as ProposedTestCase[], suggestedBackground };
  }

  async function validateAndRepair(state: GenerationState): Promise<Partial<GenerationState>> {
    const llm = await resolveLlm(state);
    const validated: ProposedTestCase[] = [];

    for (const tc of state.proposals) {
      if (validateGherkin(tc.content)) {
        validated.push(tc);
        continue;
      }
      logger.warn(`Invalid Gherkin for "${tc.title}" — attempting fix`);
      const fixed = await fixGherkin(llm, tc.title, tc.content);
      if (fixed) {
        validated.push({ ...tc, content: fixed });
      } else {
        logger.warn(`Could not fix Gherkin for "${tc.title}" — skipping`);
      }
    }

    return { proposals: validated };
  }

  async function checkSimilarity(state: GenerationState): Promise<Partial<GenerationState>> {
    if (!embeddingService.isEnabled || !state.proposals.length) {
      return { proposals: state.proposals.map((tc) => ({ ...tc, similarExisting: [] })) };
    }

    const proposals: ProposedTestCase[] = [];
    for (const tc of state.proposals) {
      const hits = await embeddingService.searchByText(
        state.projectId,
        `${tc.title}\n\n${tc.content}`,
        3,
      ).catch(() => []);
      const similarExisting = hits
        .filter((h) => h.similarity > 0.75)
        .map((h) => ({ id: h.id, refId: h.refId, title: h.title, similarity: h.similarity }));
      proposals.push({ ...tc, similarExisting });
    }

    return { proposals };
  }

  return new StateGraph(GenerationAnnotation)
    .addNode('fetch_context', fetchContext)
    .addNode('generate', generate)
    .addNode('validate_and_repair', validateAndRepair)
    .addNode('check_similarity', checkSimilarity)
    .addEdge(START, 'fetch_context')
    .addEdge('fetch_context', 'generate')
    .addEdge('generate', 'validate_and_repair')
    .addEdge('validate_and_repair', 'check_similarity')
    .addEdge('check_similarity', END)
    .compile();
}

export function buildGenerationGraph(services: GenerationGraphServices) {
  return buildGraph(services, (state) =>
    buildPrompt(
      state.acText,
      state.existingContext,
      state.profileContent,
      state.knowledgeContext,
      state.folderBackground,
    ),
  );
}

export function buildRefinementGraph(services: GenerationGraphServices) {
  return buildGraph(services, (state) => {
    const existingSection = (state.existingProposals ?? [])
      .map((p, i) => `Proposal ${i + 1} — ${p.title}\n${p.content}`)
      .join('\n\n---\n\n');

    return buildRefinementPrompt(
      state.acText,
      state.feedback ?? '',
      existingSection,
      state.profileContent,
      state.knowledgeContext,
      state.folderBackground,
    );
  });
}
