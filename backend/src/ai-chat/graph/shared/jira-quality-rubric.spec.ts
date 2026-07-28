import { describe, expect, it } from 'vitest';
import {
  EVALUATION_PROMPT,
  RUBRIC_MAX,
  RUBRIC_TOTAL_MAX,
  applyHardRules,
  extractBreakdown,
  mapLevel,
  normalizeReadiness,
  rubricScore,
} from './jira-quality-rubric';

/**
 * Regression guard for the "review says ready, score is 0/31 NOT_READY" bug.
 *
 * Root cause: the old prompt told the LLM to "return valid JSON only" without
 * specifying the shape. The LLM frequently emitted camelCase rubric keys
 * (`requirementClarity`, `acceptanceCriteriaTestability`, ...), but the legacy
 * fallback parser only inspected snake_case keys (`requirement_clarity`, etc.),
 * so every dimension defaulted to 0. `applyHardRules` then forced NOT_READY
 * despite the LLM having concluded the ticket was fully ready.
 *
 * These tests pin the fix: extractBreakdown must accept camelCase, snake_case
 * AND the canonical `score.breakdown` shape; the prompt must explicitly request
 * the canonical JSON schema.
 */
describe('jira-quality-rubric', () => {
  describe('EVALUATION_PROMPT', () => {
    it('tells the LLM the exact JSON schema and key naming', () => {
      expect(EVALUATION_PROMPT).toContain('"readiness"');
      expect(EVALUATION_PROMPT).toContain('"score":');
      expect(EVALUATION_PROMPT).toContain('"breakdown":');
      expect(EVALUATION_PROMPT).toContain('"requirementClarity"');
      expect(EVALUATION_PROMPT).toContain('"acceptanceCriteriaTestability"');
    });

    it('forbids markdown fences and explanations outside JSON', () => {
      expect(EVALUATION_PROMPT).toContain('VALID JSON ONLY');
      expect(EVALUATION_PROMPT).toContain('Do NOT wrap the response in markdown code fences');
    });

    it('documents the 0–3 rubric vocabulary', () => {
      expect(EVALUATION_PROMPT).toMatch(/missing \/ no information/i);
      expect(EVALUATION_PROMPT).toMatch(/unclear \/ not testable/i);
      expect(EVALUATION_PROMPT).toMatch(/partial/i);
      expect(EVALUATION_PROMPT).toMatch(/clear \/ fully testable/i);
    });
  });

  describe('normalizeReadiness', () => {
    it.each([
      ['READY_FOR_TEST_GENERATION', 'READY_FOR_TEST_GENERATION'],
      ['READY', 'READY_FOR_TEST_GENERATION'],
      ['The ticket is READY.', 'READY_FOR_TEST_GENERATION'],
      ['PARTIAL_GENERATION_ONLY', 'PARTIAL_GENERATION_ONLY'],
      ['PARTIAL', 'PARTIAL_GENERATION_ONLY'],
      ['NOT_READY', 'NOT_READY'],
      ['', 'NOT_READY'],
      [undefined, 'NOT_READY'],
      ['some other value', 'NOT_READY'],
    ])('normalizes %s → %s', (input, expected) => {
      expect(normalizeReadiness(input)).toBe(expected);
    });
  });

  describe('mapLevel', () => {
    it.each([
      [3, 3],
      [4, 3],
      [0, 0],
      [-1, 0],
      [2.4, 2],
      ['CLEAR', 3],
      ['TESTABLE', 3],
      ['CLEAR enough', 3],
      ['PARTIAL', 2],
      ['partially', 2],
      ['UNCLEAR', 1],
      ['NOT_TESTABLE', 1],
      ['MISSING', 1],
      ['NO', 1],
      ['YES', 3],
      ['TRUE', 3],
      ['', 0],
      [undefined, 0],
      ['banana', 0],
    ])('maps %p → %d', (input, expected) => {
      expect(mapLevel(input)).toBe(expected);
    });
  });

  describe('extractBreakdown', () => {
    it('reads the canonical shape: score.breakdown.<camelCase>', () => {
      const raw = {
        score: {
          breakdown: {
            requirementClarity: 3,
            acceptanceCriteriaTestability: 3,
          },
        },
      };
      const result = extractBreakdown(raw);
      expect(result.requirementClarity).toBe(3);
      expect(result.acceptanceCriteriaTestability).toBe(3);
      // Every rubric dimension is present, defaulted to 0 when LLM omitted it.
      expect(Object.keys(result).sort()).toEqual(Object.keys(RUBRIC_MAX).sort());
      expect(result.scopeBoundary).toBe(0);
    });

    it('reads legacy flat snake_case shape without score wrapper (original behaviour)', () => {
      const raw = {
        requirement_clarity: 'CLEAR',
        acceptance_criteria_testability: 'TESTABLE',
        actor_and_role_clarity: 'YES',
        scope_boundary: 2,
      };
      const result = extractBreakdown(raw);
      expect(result.requirementClarity).toBe(3);
      expect(result.acceptanceCriteriaTestability).toBe(3);
      expect(result.actorRoleClarity).toBe(3);
      expect(result.scopeBoundary).toBe(2);
    });

    /**
     * THE BUG: LLM returns camelCase flat keys (no score.breakdown wrapper),
     * e.g. { readiness: 'READY_FOR_TEST_GENERATION', summary: 'fully ready',
     *       requirementClarity: 'CLEAR', acceptanceCriteriaTestability: "TESTABLE", ... }.
     * Previously this collapsed to all-zero and forced NOT_READY.
     */
    it('reads legacy flat camelCase shape (bug-fix regression)', () => {
      const raw = {
        readiness: 'READY_FOR_TEST_GENERATION',
        summary: 'The ticket is fully ready for test case generation.',
        requirementClarity: 'CLEAR',
        acceptanceCriteriaTestability: 'TESTABLE',
        actorRoleClarity: 'YES',
        scopeBoundary: 'CLEAR',
        dataFieldRules: 'PARTIAL',
        positiveBehavior: 'TESTABLE',
        negativeBehavior: 'CLEAR',
        workflowStateRules: 'PARTIAL',
        uiApiContract: 'CLEAR',
        dependenciesConfig: 'YES',
        testDataReadiness: 'PARTIAL',
        sideEffectsObservability: 'NO',
      };
      const result = extractBreakdown(raw);
      expect(result.requirementClarity).toBe(3);
      expect(result.acceptanceCriteriaTestability).toBe(3);
      expect(result.scopeBoundary).toBe(3);
      expect(result.dataFieldRules).toBe(2);
      expect(result.sideEffectsObservability).toBe(1);
    });

    it('falls back to 0 for every dimension when no usable keys are present', () => {
      const result = extractBreakdown({ unrelated: 'x' });
      expect(Object.keys(result).sort()).toEqual(Object.keys(RUBRIC_MAX).sort());
      for (const v of Object.values(result)) expect(v).toBe(0);
    });

    it('resolves mixed shapes (score.breakdown with snake_case + flat camelCase fallbacks)', () => {
      const raw = {
        score: { breakdown: { requirement_clarity: 'CLEAR' } },
        acceptanceCriteriaTestability: 3,
        scope_boundary: 2,
      };
      const result = extractBreakdown(raw);
      expect(result.requirementClarity).toBe(3);
      expect(result.acceptanceCriteriaTestability).toBe(3);
      expect(result.scopeBoundary).toBe(2);
    });
  });

  describe('rubricScore', () => {
    it('maxes out at RUBRIC_TOTAL_MAX when every dimension is 3', () => {
      const breakdown = Object.fromEntries(Object.keys(RUBRIC_MAX).map((k) => [k, 3]));
      const { total, max, breakdown: scaled } = rubricScore(breakdown);
      expect(max).toBe(RUBRIC_TOTAL_MAX);
      expect(total).toBe(RUBRIC_TOTAL_MAX);
      expect(scaled.acceptanceCriteriaTestability).toBe(4);
      expect(scaled.sideEffectsObservability).toBe(1);
    });

    it('reports 0/total when every dimension is 0 (the bug visible state)', () => {
      const breakdown = Object.fromEntries(Object.keys(RUBRIC_MAX).map((k) => [k, 0]));
      const { total, max } = rubricScore(breakdown);
      expect(total).toBe(0);
      expect(max).toBe(RUBRIC_TOTAL_MAX);
    });
  });

  describe('applyHardRules', () => {
    it('forces NOT_READY / BLOCKED when AC testability <= 1 (veto on untestable AC)', () => {
      const { readiness, generationMode } = applyHardRules(
        'READY_FOR_TEST_GENERATION',
        1,
        30,
        { happyPath: true },
      );
      expect(readiness).toBe('NOT_READY');
      expect(generationMode).toBe('BLOCKED');
    });

    it('returns PARTIAL_GENERATION_ONLY when AC testability = 2 regardless of total', () => {
      const { readiness, generationMode } = applyHardRules(
        'NOT_READY',
        2,
        30,
        { happyPath: true },
      );
      expect(readiness).toBe('PARTIAL_GENERATION_ONLY');
      expect(generationMode).toBe('HAPPY_PATH_ONLY');
    });

    it('returns READY_FOR_TEST_GENERATION / FULL when total >= 25 and AC is fully testable', () => {
      const { readiness, generationMode } = applyHardRules(
        'READY_FOR_TEST_GENERATION',
        3,
        27,
        { happyPath: true },
      );
      expect(readiness).toBe('READY_FOR_TEST_GENERATION');
      expect(generationMode).toBe('FULL');
    });

    /**
     * THE BUG (full scenario): LLM verdict is READY and the breakdown is supplied
     * in camelCase flat shape. End-to-end pipeline should preserve that readiness
     * verdict and report a high score, NOT 0/31 NOT_READY.
     */
    it('regression: full ready camelCase payload → READY with high score, not 0/31 NOT_READY', () => {
      const raw = {
        readiness: 'READY_FOR_TEST_GENERATION',
        summary: 'The ticket is fully ready for test case generation.',
        requirementClarity: 'CLEAR',
        acceptanceCriteriaTestability: 'TESTABLE',
        actorRoleClarity: 'CLEAR',
        scopeBoundary: 'CLEAR',
        dataFieldRules: 'PARTIAL',
        positiveBehavior: 'TESTABLE',
        negativeBehavior: 'CLEAR',
        workflowStateRules: 'PARTIAL',
        uiApiContract: 'CLEAR',
        dependenciesConfig: 'YES',
        testDataReadiness: 'PARTIAL',
        sideEffectsObservability: 'NO',
        canGenerate: {
          happyPath: true,
          negativeCases: true,
          permissionCases: true,
          edgeCases: true,
          apiCases: true,
          uiCases: true,
          integrationCases: true,
          regressionCases: true,
        },
      };

      const breakdown = extractBreakdown(raw);
      const { total, max } = rubricScore(breakdown);
      const acTestabilityRaw = breakdown.acceptanceCriteriaTestability;
      const { readiness, generationMode } = applyHardRules(
        normalizeReadiness(raw.readiness),
        acTestabilityRaw,
        total,
        raw.canGenerate,
      );

      expect(total).toBeGreaterThan(0);
      expect(total).toBeLessThanOrEqual(max);
      expect(acTestabilityRaw).toBe(3);
      expect(readiness).toBe('READY_FOR_TEST_GENERATION');
      expect(generationMode).toBe('FULL');
    });
  });
});