import { describe, it, expect, vi } from 'vitest';
import { IntentControllerService } from './intent-controller.service';

describe('IntentControllerService', () => {
  const llmModelCards = {
    isChatLlmAvailable: vi.fn().mockResolvedValue(false),
    resolveForChat: vi.fn(),
  } as any;
  const llmFactory = {
    createFallbackGemini: vi.fn(),
    createChatModel: vi.fn(),
  } as any;

  const service = new IntentControllerService(llmModelCards, llmFactory);

  it('classifies Bahasa help intent in simple lane', async () => {
    const decision = await service.decide(
      {
        message: 'gimana cara pakai halaman ini?',
        session: { id: 1 } as any,
        userId: 1,
      },
      { activeIntent: 'assistant_help', lastStableIntent: 'assistant_help' },
    );

    expect(decision.intent).toBe('assistant_help');
    expect(decision.mode).toBe('simple');
  });

  it('keeps stable intent on low-confidence ambiguous text', async () => {
    const decision = await service.decide(
      {
        message: 'oke lanjut',
        session: { id: 1 } as any,
        userId: 1,
      },
      { activeIntent: 'test_case_generation', lastStableIntent: 'test_case_generation', intentHistory: [{ intent: 'test_case_generation', confidence: 0.8, at: new Date().toISOString() }] },
    );

    expect(decision.intent).toBe('test_case_generation');
    expect(decision.switchType).toBe('stay');
  });

  it('requires confirmation for side-effect automation switch', async () => {
    const decision = await service.decide(
      {
        message: 'please automate bulk update for test cases',
        session: { id: 1 } as any,
        userId: 1,
      },
      { activeIntent: 'assistant_help', lastStableIntent: 'assistant_help' },
    );

    expect(decision.intent).toBe('automation_task');
    expect(decision.switchType).toBe('confirm');
  });

  it('supports explicit override for pending confirm action', async () => {
    const decision = await service.decide(
      {
        message: 'override',
        session: { id: 1 } as any,
        userId: 1,
      },
      {
        activeIntent: 'assistant_help',
        pendingAction: { type: 'confirm_switch', targetIntent: 'automation_task', reason: 'risky switch' },
        lastStableIntent: 'assistant_help',
      },
    );

    expect(decision.intent).toBe('automation_task');
    expect(decision.switchType).toBe('auto_switch');
  });
});
