import { Injectable } from '@nestjs/common';
import { IntentDecision } from '../workflows/types/workflow.types';

export interface IntentSessionState {
  activeIntent?: string;
  lastStableIntent?: string;
}

@Injectable()
export class IntentControllerService {
  decide(message: string, state?: IntentSessionState): IntentDecision {
    const text = (message ?? '').toLowerCase();

    const wantsHelp = ['how to', 'help', 'explain', 'what is', 'where to click'].some((k) => text.includes(k));
    if (wantsHelp) {
      return {
        intent: 'assistant_help',
        mode: 'simple',
        confidence: 0.92,
        riskLevel: 'safe',
        switchType: 'stay',
        reason: 'help-style request',
      };
    }

    const wantsGeneration = ['generate', 'acceptance criteria', 'ac ', 'jira', 'ticket', 'test case'].some((k) => text.includes(k));
    if (wantsGeneration) {
      const stickyHelp = state?.lastStableIntent === 'assistant_help';
      return {
        intent: 'test_case_generation',
        mode: 'workflow',
        confidence: stickyHelp ? 0.68 : 0.86,
        riskLevel: 'safe',
        switchType: stickyHelp ? 'stay' : 'auto_switch',
        reason: stickyHelp ? 'hysteresis: remain on prior stable help intent' : 'generation keywords',
      };
    }

    return {
      intent: (state?.lastStableIntent as any) ?? 'assistant_help',
      mode: 'simple',
      confidence: 0.55,
      riskLevel: 'safe',
      switchType: 'stay',
      reason: 'low confidence fallback',
    };
  }
}
