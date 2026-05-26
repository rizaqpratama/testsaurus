import { Annotation } from '@langchain/langgraph';
import { BaseMessage } from '@langchain/core/messages';

export const AssistantHelpAnnotation = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: (left, right) => left.concat(right),
    default: () => [],
  }),
  systemPrompt: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
});

export type AssistantHelpState = typeof AssistantHelpAnnotation.State;

