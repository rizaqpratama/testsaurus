import { describe, expect, it } from 'vitest';
import { routeByLane } from './parent-chat-nodes';
import type { ParentChatState } from './parent-chat-annotation';
import { BaseMessage } from '@langchain/core/messages';

function makeState(lane: string): ParentChatState {
  return {
    messages: [],
    projectId: 1,
    sessionId: 1,
    actorId: 1,
    systemPrompt: '',
    activeLane: lane as any,
  } as ParentChatState;
}

describe('parent-chat route decisions', () => {
  it('routes jira_generation intent to jira_pipeline lane', () => {
    expect(routeByLane(makeState('jira_pipeline'))).toBe('jira_pipeline');
  });

  it('routes coverage_analysis intent to coverage_pipeline lane', () => {
    expect(routeByLane(makeState('coverage_pipeline'))).toBe('coverage_pipeline');
  });

  it('routes chat intent to chat_agent lane', () => {
    expect(routeByLane(makeState('chat'))).toBe('chat_agent');
  });

  it('routes automation intent to placeholder_response', () => {
    expect(routeByLane(makeState('automation_task'))).toBe('placeholder_response');
  });
});