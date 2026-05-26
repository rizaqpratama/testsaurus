import { IntentDecision } from '../../workflows/types/workflow.types';

export type ParentChatRoute =
  | { lane: 'assistant_help' }
  | { lane: 'workflow'; workflowIntent: Exclude<IntentDecision['intent'], 'assistant_help'> };

export function routeIntent(decision: IntentDecision): ParentChatRoute {
  if (decision.intent === 'assistant_help') return { lane: 'assistant_help' };
  return { lane: 'workflow', workflowIntent: decision.intent };
}

