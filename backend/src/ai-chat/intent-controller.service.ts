import { Injectable, Logger } from '@nestjs/common';
import { AiChatSession } from '../intelligence/domain/ai-chat-session.entity';
import { LlmChatModelFactory } from '../llm-model-cards/llm-chat-model.factory';
import { LlmModelCardsService } from '../llm-model-cards/llm-model-cards.service';
import { IntentDecision } from './graph/intent.types';

export interface IntentSessionState {
  activeIntent?: string;
  activeWorkflowRunId?: number;
  pendingAction?: { type: 'confirm_switch'; targetIntent: string; reason: string } | null;
  intentHistory?: Array<{ intent: string; confidence: number; at: string }>;
  lastStableIntent?: string;
}

interface ClassifierInput {
  message: string;
  pathname?: string;
  recentMessages?: string[];
  session: AiChatSession;
  userId: number;
}

@Injectable()
export class IntentControllerService {
  private readonly logger = new Logger(IntentControllerService.name);
  private readonly switchThreshold = 0.72;
  private readonly marginOverCurrent = 0.12;
  /**
   * Keyword heuristics at or above this confidence are trusted outright, skipping the
   * classification LLM round trip. Every scoring branch in `classifyIntentFallback`
   * clears this except its 0.55 "no keywords matched" default, which still asks the LLM.
   */
  private readonly heuristicShortcutConfidence = 0.7;

  constructor(
    private readonly llmModelCards: LlmModelCardsService,
    private readonly llmFactory: LlmChatModelFactory,
  ) {}

  async decide(input: ClassifierInput, state?: IntentSessionState): Promise<IntentDecision> {
    const text = input.message ?? '';

    if (/\b(force switch|switch anyway|override|lanjutkan saja)\b/i.test(text) && state?.pendingAction?.type === 'confirm_switch') {
      return {
        intent: state.pendingAction.targetIntent as any,
        mode: state.pendingAction.targetIntent === 'assistant_help' ? 'simple' : 'workflow',
        confidence: 0.99,
        riskLevel: state.pendingAction.targetIntent === 'automation_task' ? 'side_effect' : 'safe',
        switchType: 'auto_switch',
        reason: 'explicit override command',
      };
    }

    const classified = await this.classifyIntent(input).catch(() => this.classifyIntentFallback(text));
    const history = state?.intentHistory ?? [];
    const currentConfidence = history.length > 0 ? history[history.length - 1].confidence : 0.5;

    if (classified.riskLevel !== 'safe' && state?.activeIntent && state.activeIntent !== classified.intent) {
      return { ...classified, switchType: 'confirm', reason: 'risky/side-effect switch requires confirmation' };
    }

    if (classified.confidence < this.switchThreshold || (classified.confidence - currentConfidence) < this.marginOverCurrent) {
      return {
        ...classified,
        intent: (state?.lastStableIntent as any) ?? 'assistant_help',
        mode: ((state?.lastStableIntent ?? 'assistant_help') === 'assistant_help' ? 'simple' : 'workflow'),
        switchType: 'stay',
        reason: 'low confidence hysteresis',
      };
    }

    if (state?.activeIntent && state.activeIntent !== classified.intent) {
      return { ...classified, switchType: 'auto_switch', reason: 'safe high-confidence switch' };
    }

    return { ...classified, switchType: 'stay' };
  }

  private async classifyIntent(input: ClassifierInput): Promise<IntentDecision> {
    // The keyword heuristics resolve most messages in microseconds. Only pay for the
    // classification LLM round trip when they fall through to their low-confidence default.
    const heuristic = this.classifyIntentFallback(input.message);
    if (heuristic.confidence >= this.heuristicShortcutConfidence) {
      return heuristic;
    }

    if (!(await this.llmModelCards.isChatLlmAvailable())) {
      return heuristic;
    }

    const resolved = await this.llmModelCards.resolveForChat(input.session, input.userId);
    // Emitting one small JSON label needs no deep reasoning; 'low' roughly halves this
    // call's latency and its variance without changing the classification.
    const llm = resolved.useFallbackGemini
      ? this.llmFactory.createFallbackGemini({ reasoningEffort: 'low' })
      : this.llmFactory.createChatModel(resolved.card!, input.userId, { reasoningEffort: 'low' });

    const prompt = [
      'Classify user intent for QA assistant. Return strict JSON only.',
      'Labels:',
      '- intent: assistant_help | test_case_generation | jira_generation | coverage_analysis | automation_task',
      '- mode: simple | workflow',
      '- confidence: 0..1',
      '- riskLevel: safe | risky | side_effect',
      '- reason: short rationale',
      'Rules:',
      '- Bahasa Indonesia and English both supported.',
      '- tolerate typos and indirect phrasing.',
      '- assistant_help for explanations/how-to/usage guidance.',
      '- automation_task for operational/bulk/change-run intents.',
      'Examples:',
      '- "How do I use this page?" => assistant_help, simple, safe',
      '- "Where do I configure Jira credentials?" => assistant_help, simple, safe',
      '- "Generate test cases from this AC" => test_case_generation, workflow, safe',
      '- "Generate test cases from Jira PROJ-123" => jira_generation, workflow, safe',
      '- "Check coverage for checkout flow" => coverage_analysis, workflow, safe',
      '- "Create an automation plan for release regression" => automation_task, workflow, side_effect',
      '',
      `Path: ${input.pathname ?? ''}`,
      `Recent: ${(input.recentMessages ?? []).join(' | ')}`,
      `Message: ${input.message}`,
    ].join('\n');

    const response = await llm.invoke(prompt, { callbacks: [] });
    const raw = typeof response.content === 'string' ? response.content : '';
    const parsed = this.parseClassifierJson(raw);
    if (!parsed) {
      this.logger.warn('Intent classifier JSON parse failed; using fallback heuristics');
      return heuristic;
    }

    return {
      intent: parsed.intent,
      mode: parsed.mode,
      confidence: Math.max(0, Math.min(1, Number(parsed.confidence ?? 0.6))),
      riskLevel: parsed.riskLevel,
      switchType: 'stay',
      reason: String(parsed.reason ?? 'llm classification'),
    };
  }

  private parseClassifierJson(raw: string): {
    intent: IntentDecision['intent'];
    mode: IntentDecision['mode'];
    confidence: number;
    riskLevel: IntentDecision['riskLevel'];
    reason: string;
  } | null {
    try {
      const jsonText = raw.includes('{') ? raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1) : raw;
      const obj = JSON.parse(jsonText) as any;
      const validIntent = ['assistant_help', 'test_case_generation', 'jira_generation', 'coverage_analysis', 'automation_task'];
      const validMode = ['simple', 'workflow'];
      const validRisk = ['safe', 'risky', 'side_effect'];
      if (!validIntent.includes(obj.intent) || !validMode.includes(obj.mode) || !validRisk.includes(obj.riskLevel)) {
        return null;
      }
      return {
        intent: obj.intent,
        mode: obj.mode,
        confidence: Number(obj.confidence ?? 0.6),
        riskLevel: obj.riskLevel,
        reason: String(obj.reason ?? ''),
      };
    } catch {
      return null;
    }
  }

  private classifyIntentFallback(message: string): IntentDecision {
    const text = (message ?? '').toLowerCase();
    const wantsHelp = [
      'how to', 'help', 'explain', 'what is', 'where to click',
      'cara', 'bagaimana', 'jelaskan', 'bantu',
    ].some((k) => text.includes(k));
    if (wantsHelp) {
      return {
        intent: 'assistant_help',
        mode: 'simple',
        confidence: 0.8,
        riskLevel: 'safe',
        switchType: 'stay',
        reason: 'help keywords (fallback)',
      };
    }

    const wantsAutomation = ['automate', 'automation task', 'bulk', 'mass update', 'operational task', 'otomatis', 'massal'].some((k) => text.includes(k));
    if (wantsAutomation) {
      return {
        intent: 'automation_task',
        mode: 'workflow',
        confidence: 0.78,
        riskLevel: 'side_effect',
        switchType: 'stay',
        reason: 'automation keywords (fallback)',
      };
    }

    // A pasted ticket URL or a bare ticket ref is how users answer "which ticket?", and it
    // carries none of the generation keywords below. Matched narrowly so incidental refs
    // like "TC-12 is failing" still fall through to the classifier.
    const jiraTicketRef = /\/browse\/[a-z][a-z0-9_]*-\d+/i.test(message)
      || /^[a-z][a-z0-9_]*-\d+$/i.test(message.trim());
    if (jiraTicketRef) {
      return {
        intent: 'jira_generation',
        mode: 'workflow',
        confidence: 0.82,
        riskLevel: 'safe',
        switchType: 'stay',
        reason: 'jira ticket reference (fallback)',
      };
    }

    const wantsJiraGeneration = ['jira', 'ticket', 'story'].some((k) => text.includes(k))
      && ['generate', 'test case', 'buat test case', 'testcase'].some((k) => text.includes(k));
    if (wantsJiraGeneration) {
      return {
        intent: 'jira_generation',
        mode: 'workflow',
        confidence: 0.79,
        riskLevel: 'safe',
        switchType: 'stay',
        reason: 'jira generation keywords (fallback)',
      };
    }

    const wantsCoverage = ['coverage', 'cakupan', 'uncovered', 'gap coverage', 'check coverage'].some((k) => text.includes(k));
    if (wantsCoverage) {
      return {
        intent: 'coverage_analysis',
        mode: 'workflow',
        confidence: 0.78,
        riskLevel: 'safe',
        switchType: 'stay',
        reason: 'coverage keywords (fallback)',
      };
    }

    const wantsGeneration = ['generate', 'acceptance criteria', 'ac ', 'test case', 'buat test case', 'generate testcase'].some((k) => text.includes(k));
    if (wantsGeneration) {
      return {
        intent: 'test_case_generation',
        mode: 'workflow',
        confidence: 0.77,
        riskLevel: 'safe',
        switchType: 'stay',
        reason: 'generation keywords (fallback)',
      };
    }

    return {
      intent: 'assistant_help',
      mode: 'simple',
      confidence: 0.55,
      riskLevel: 'safe',
      switchType: 'stay',
      reason: 'fallback default',
    };
  }
}
