import { Annotation } from '@langchain/langgraph';
import type { RawProposal } from './gherkin-utils';
import type { ProposedTestCase } from '../ai-generation.service';

export const GenerationAnnotation = Annotation.Root({
  projectId: Annotation<number>(),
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
