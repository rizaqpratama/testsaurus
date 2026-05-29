import { ParentChatAnnotation, ChatLane } from './parent-chat-annotation';
import type { ParentChatState } from './parent-chat-annotation';
import { IntentControllerService, IntentSessionState } from '../intent-controller.service';
import type { IntentDecision } from './intent.types';

export function routeByLane(state: ParentChatState): string {
  switch (state.activeLane) {
    case 'jira_pipeline':
      return 'jira_pipeline';
    case 'coverage_pipeline':
      return 'coverage_pipeline';
    case 'automation_task':
      return 'placeholder_response';
    case 'chat':
    default:
      return 'chat_agent';
  }
}

export function createClassifyIntentNode(
  intentController: IntentControllerService,
) {
  return async function classifyIntentNode(
    state: ParentChatState,
  ): Promise<Partial<ParentChatState>> {
    const lastMessage = state.messages[state.messages.length - 1];
    const userMessage = typeof lastMessage?.content === 'string'
      ? lastMessage.content
      : Array.isArray(lastMessage?.content)
        ? (lastMessage.content as any[]).filter((b: any) => b.type === 'text').map((b: any) => b.text).join(' ')
        : '';

    if (!userMessage.trim()) {
      return { activeLane: 'chat' as ChatLane };
    }

    const currentState: IntentSessionState = {
      activeIntent: undefined,
      activeWorkflowRunId: undefined,
      pendingAction: null,
      intentHistory: [],
      lastStableIntent: undefined,
    };

    const decision: IntentDecision = await intentController.decide(
      {
        message: userMessage,
        recentMessages: [],
        session: { id: state.sessionId, projectId: state.projectId, userId: state.actorId } as any,
        userId: state.actorId,
      },
      currentState,
    ).catch((): IntentDecision => ({
      intent: 'assistant_help',
      mode: 'simple',
      confidence: 0.5,
      riskLevel: 'safe',
      switchType: 'stay',
      reason: 'fallback default',
    }));

    let activeLane: ChatLane;
    switch (decision.intent) {
      case 'jira_generation':
      case 'test_case_generation':
        activeLane = 'jira_pipeline';
        break;
      case 'coverage_analysis':
        activeLane = 'coverage_pipeline';
        break;
      case 'automation_task':
        activeLane = 'automation_task';
        break;
      case 'assistant_help':
      default:
        activeLane = 'chat';
        break;
    }

    if (decision.intent === 'jira_generation' && userMessage.trim()) {
      const urlMatch = userMessage.match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)/i) ?? userMessage.match(/([A-Z][A-Z0-9_]+-\d+)$/i);
      if (urlMatch) {
        return { activeLane, jiraTicketId: urlMatch[1].toUpperCase() };
      }
    }

    return { activeLane };
  };
}