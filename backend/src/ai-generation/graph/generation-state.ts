import { Annotation } from '@langchain/langgraph';
import type { RawProposal } from './gherkin-utils';
import type { ProposedTestCase } from '../ai-generation.service';

export const GenerationAnnotation = Annotation.Root({
  projectId: Annotation<number>(),
  /** User invoking generation — required for model card / BYOK resolution. */
  actorUserId: Annotation<number>(),
  /** Optional override; when omitted, platform default (or GOOGLE_API_KEY fallback) applies. */
  modelCardId: Annotation<number | undefined>(),
  acText: Annotation<string>(),
  feedback: Annotation<string | undefined>(),
  existingProposals: Annotation<RawProposal[] | undefined>(),
  profileContent: Annotation<string | undefined>(),
  folderBackground: Annotation<string | undefined>(),
  existingContext: Annotation<string>(),
  knowledgeContext: Annotation<string | undefined>(),
  proposals: Annotation<ProposedTestCase[]>(),
  suggestedBackground: Annotation<string | null>(),
});

export type GenerationState = typeof GenerationAnnotation.State;
