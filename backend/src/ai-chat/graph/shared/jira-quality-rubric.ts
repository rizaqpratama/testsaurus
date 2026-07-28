import type { JiraReadiness, GenerationMode } from '@testsaurus/shared';

/**
 * Shared rubric, prompt, and scoring logic for the Jira ticket quality gate.
 *
 * Consumed by both:
 *  - `jira-quality-evaluation.service.ts` (LangGraph native pipeline)
 *  - `chat-tools.ts` (`check_jira_ticket_quality` tool)
 *
 * Keeping the prompt + parser in one place avoids the historical drift where
 * one caller accepted camelCase LLM output while the other only accepted snake_case,
 * leading to silent 0/31 NOT_READY verdicts despite the LLM stating the ticket was ready.
 */

export const RUBRIC_MAX: Record<string, number> = {
  requirementClarity: 3,
  acceptanceCriteriaTestability: 4,
  actorRoleClarity: 2,
  scopeBoundary: 3,
  dataFieldRules: 3,
  positiveBehavior: 2,
  negativeBehavior: 3,
  workflowStateRules: 3,
  uiApiContract: 3,
  dependenciesConfig: 2,
  testDataReadiness: 2,
  sideEffectsObservability: 1,
};

export const RUBRIC_TOTAL_MAX = Object.values(RUBRIC_MAX).reduce((sum, v) => sum + v, 0);

/** Maps between snake_case keys historically emitted by the LLM and camelCase rubric keys. */
const SNAKE_TO_CAMEL: Record<string, string> = {
  requirement_clarity: 'requirementClarity',
  acceptance_criteria_testability: 'acceptanceCriteriaTestability',
  actor_and_role_clarity: 'actorRoleClarity',
  scope_boundary: 'scopeBoundary',
  data_and_field_rules: 'dataFieldRules',
  positive_behavior: 'positiveBehavior',
  negative_behavior: 'negativeBehavior',
  workflow_and_state_rules: 'workflowStateRules',
  ui_api_contract: 'uiApiContract',
  dependencies_and_configuration: 'dependenciesConfig',
  test_data_readiness: 'testDataReadiness',
  side_effects_and_observability: 'sideEffectsObservability',
};

/**
 * Evaluation prompt. The output schema is now explicit — previously the prompt
 * only said "return valid JSON", so the LLM invented its own key naming (camelCase
 * OR snake_case OR arbitrary), and the legacy parser only hunted snake_case keys.
 * That mismatch collapsed every dimension to 0 and forced NOT_READY regardless of
 * the LLM's actual verdict.
 */
export const EVALUATION_PROMPT = `You are a QA test design assistant evaluating whether a Jira ticket is ready for automated test case generation.

Your job is NOT to generate test cases yet.
Your job is to inspect the Jira ticket and determine whether the information is sufficient to generate reliable test cases without inventing requirements.

Evaluate the ticket based on these dimensions:

1. Requirement clarity
   - Is the intended behavior clear?
   - Is the problem or user goal understandable?
   - Are vague terms used without explanation?

2. Acceptance criteria testability
   - Are acceptance criteria present?
   - Can each acceptance criterion be converted into test cases?
   - Are preconditions, user actions, and expected results clear?

3. Actor and role clarity
   - Is the user role or system actor clear?
   - Are permission rules mentioned when relevant?

4. Scope boundary
   - Is the affected module/page/API/process clear?
   - Are in-scope and out-of-scope items clear?
   - Is it clear whether existing behavior/data is affected?

5. Data and field rules
   - Are required fields, optional fields, validation rules, formats, limits, and allowed values defined?

6. Positive behavior
   - Is the success path clear enough to generate happy-path test cases?

7. Negative behavior
   - Are validation failures, permission errors, invalid inputs, empty states, duplicate cases, or error messages defined?

8. Workflow and state rules
   - Are entity statuses, state transitions, and preconditions clear?

9. UI/API contract
   - For UI changes: are page behavior, component behavior, messages, loading/error/empty states clear?
   - For API changes: are endpoints, request/response payloads, status codes, and error codes clear?

10. Dependencies and configuration
    - Are feature flags, environment dependencies, external services, migrations, or background jobs mentioned?

11. Test data readiness
    - Is the required test data clear?
    - Can QA create or identify the required data?

12. Side effects and observability
    - Are logs, audit trails, emitted events, notifications, database updates, or integration side effects mentioned when relevant?

Important rules:
- Do not assume missing requirements.
- Do not invent business rules.
- If information is missing, mark it as missing.
- If the ticket is partially usable, identify which types of test cases can still be generated.
- If acceptance criteria are missing or not testable, the maximum readiness is PARTIAL_GENERATION_ONLY.
- If the intended behavior is unclear, the readiness must be NOT_READY.
- Be strict but practical.

Score each rubric dimension on a 0–3 scale:
- 0 = missing / no information
- 1 = unclear / not testable
- 2 = partial
- 3 = clear / fully testable

Return your answer as VALID JSON ONLY.
Do NOT wrap the response in markdown code fences.
Do NOT include any text outside the JSON object.
Do NOT include explanations outside the JSON.

The JSON MUST have EXACTLY this shape (use the camelCase keys as shown):

{
  "readiness": "READY_FOR_TEST_GENERATION | PARTIAL_GENERATION_ONLY | NOT_READY",
  "summary": "<one or two sentences explaining the readiness verdict>",
  "score": {
    "breakdown": {
      "requirementClarity": 0,
      "acceptanceCriteriaTestability": 0,
      "actorRoleClarity": 0,
      "scopeBoundary": 0,
      "dataFieldRules": 0,
      "positiveBehavior": 0,
      "negativeBehavior": 0,
      "workflowStateRules": 0,
      "uiApiContract": 0,
      "dependenciesConfig": 0,
      "testDataReadiness": 0,
      "sideEffectsObservability": 0
    }
  },
  "canGenerate": {
    "happyPath": false,
    "negativeCases": false,
    "permissionCases": false,
    "edgeCases": false,
    "apiCases": false,
    "uiCases": false,
    "integrationCases": false,
    "regressionCases": false
  },
  "missingInformation": [
    { "category": "<short tag>", "issue": "<what is missing>", "impact": "<why it matters for test generation>" }
  ],
  "ambiguousStatements": ["<quoted phrase from the ticket that is ambiguous>"],
  "riskFlags": ["<short tag describing a quality risk>"],
  "recommendedClarifyingQuestions": ["<question to ask the PO/PM>"],
  "suggestedImprovedAcceptanceCriteria": ["<rewritten AC the team could add>"],
  "testGenerationGuidance": {
    "recommendedMode": "FULL | HAPPY_PATH_ONLY | SKELETON_ONLY | BLOCKED",
    "instruction": "<practical guidance for the generator>"
  }
}

Example (a fully ready ticket):

{
  "readiness": "READY_FOR_TEST_GENERATION",
  "summary": "The ticket is fully ready for test case generation.",
  "score": {
    "breakdown": {
      "requirementClarity": 3,
      "acceptanceCriteriaTestability": 3,
      "actorRoleClarity": 3,
      "scopeBoundary": 3,
      "dataFieldRules": 3,
      "positiveBehavior": 3,
      "negativeBehavior": 3,
      "workflowStateRules": 2,
      "uiApiContract": 3,
      "dependenciesConfig": 2,
      "testDataReadiness": 2,
      "sideEffectsObservability": 1
    }
  },
  "canGenerate": {
    "happyPath": true,
    "negativeCases": true,
    "permissionCases": true,
    "edgeCases": true,
    "apiCases": true,
    "uiCases": true,
    "integrationCases": true,
    "regressionCases": true
  },
  "missingInformation": [],
  "ambiguousStatements": [],
  "riskFlags": [],
  "recommendedClarifyingQuestions": [],
  "suggestedImprovedAcceptanceCriteria": [],
  "testGenerationGuidance": { "recommendedMode": "FULL", "instruction": "Generate full test suite." }
}

TICKET_AC_TEXT:
{combinedACText}`;

export function normalizeReadiness(value: unknown): JiraReadiness {
  const v = String(value ?? '').trim().toUpperCase();
  if (!v) return 'NOT_READY';
  // NOT_READY must be checked before any `includes('READY')` heuristic, otherwise
  // "NOT_READY" itself contains the substring "READY" and is misclassified as
  // READY_FOR_TEST_GENERATION.
  if (v === 'NOT_READY' || v.startsWith('NOT_READY') || v.includes('NOT_READY')) return 'NOT_READY';
  if (v.includes('READY_FOR_TEST_GENERATION')) return 'READY_FOR_TEST_GENERATION';
  if (v === 'READY' || v === 'READY_FOR_GENERATION' || v.includes('READY')) {
    return 'READY_FOR_TEST_GENERATION';
  }
  if (v.includes('PARTIAL_GENERATION_ONLY')) return 'PARTIAL_GENERATION_ONLY';
  if (v === 'PARTIAL' || v.includes('PARTIAL')) return 'PARTIAL_GENERATION_ONLY';
  return 'NOT_READY';
}

/** Maps an LLM-emitted level value (number or keyword) to 0–3. */
export function mapLevel(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(3, Math.max(0, Math.round(value)));
  }
  const v = String(value ?? '').trim().toUpperCase();
  if (!v) return 0;
  if (v === 'CLEAR' || v === 'TESTABLE') return 3;
  if (v === 'PARTIAL') return 2;
  if (v === 'UNCLEAR' || v === 'NOT_TESTABLE' || v === 'MISSING') return 1;
  if (/^(YES|TRUE)\b/.test(v) || v.includes('CLEAR') || v.includes('TESTABLE')) return 3;
  if (v.includes('PARTIAL')) return 2;
  if (/^(NO|FALSE)\b/.test(v) || v.includes('UNCLEAR') || v.includes('MISSING') || v.includes('NOT TESTABLE')) return 1;
  return 0;
}

/**
 * Extract a camelCase-keyed breakdown record from a raw LLM evaluation object,
 * accepting any of the historical output shapes:
 *   1. { score: { breakdown: { requirementClarity: 3, ... } } }   (current canonical)
 *   2. { requirement_clarity: 3, acceptance_criteria_testability: 3, ... }   (legacy snake_case)
 *   3. { requirementClarity: 3, acceptanceCriteriaTestability: 3, ... }   (legacy camelCase, the bug)
 *   4. Mixed: nested score.breakdown with snake_case, flat camelCase, etc.
 *
 * Returns 0 for any dimension that cannot be resolved rather than dropping it,
 * so downstream code can always rely on the camelCase keys present in RUBRIC_MAX.
 */
export function extractBreakdown(rawEvaluation: any): Record<string, number> {
  const breakdown: Record<string, number> = {};
  const direct = rawEvaluation?.score?.breakdown ?? {};
  for (const camelKey of Object.keys(RUBRIC_MAX)) {
    if (typeof direct[camelKey] !== 'undefined') {
      breakdown[camelKey] = mapLevel(direct[camelKey]);
      continue;
    }
    const snakeKey = Object.entries(SNAKE_TO_CAMEL).find(([, c]) => c === camelKey)?.[0];
    if (snakeKey && typeof direct[snakeKey] !== 'undefined') {
      breakdown[camelKey] = mapLevel(direct[snakeKey]);
      continue;
    }
    if (typeof (rawEvaluation as any)?.[camelKey] !== 'undefined') {
      breakdown[camelKey] = mapLevel((rawEvaluation as any)[camelKey]);
      continue;
    }
    if (snakeKey && typeof (rawEvaluation as any)?.[snakeKey] !== 'undefined') {
      breakdown[camelKey] = mapLevel((rawEvaluation as any)[snakeKey]);
      continue;
    }
    breakdown[camelKey] = 0;
  }
  return breakdown;
}

/** Scale a 0–3 raw level up to the rubric max for each dimension and total it. */
export function rubricScore(breakdown: Record<string, number>): {
  total: number;
  max: number;
  breakdown: Record<string, number>;
} {
  const scaled: Record<string, number> = {};
  let total = 0;
  for (const [dimension, rubricMax] of Object.entries(RUBRIC_MAX)) {
    const rawScore = breakdown[dimension] ?? 0;
    const normalized = Math.min(3, Math.max(0, rawScore));
    const scaledScore = Math.round((normalized / 3) * rubricMax * 100) / 100;
    scaled[dimension] = scaledScore;
    total += scaledScore;
  }
  return { total: Math.round(total * 100) / 100, max: RUBRIC_TOTAL_MAX, breakdown: scaled };
}

export function applyHardRules(
  llmReadiness: string | undefined,
  acTestabilityRawScore: number,
  total: number,
  canGenerate: Record<string, boolean>,
): { readiness: JiraReadiness; generationMode: GenerationMode } {
  // Hard rule: AC not testable → NOT_READY
  if (acTestabilityRawScore <= 1) {
    return { readiness: 'NOT_READY', generationMode: 'BLOCKED' };
  }

  let readiness: JiraReadiness;
  if (acTestabilityRawScore === 2) readiness = 'PARTIAL_GENERATION_ONLY';
  else if (total >= 25) readiness = 'READY_FOR_TEST_GENERATION';
  else if (total >= 16) readiness = 'PARTIAL_GENERATION_ONLY';
  else readiness = 'NOT_READY';

  let generationMode: GenerationMode;
  if (readiness === 'READY_FOR_TEST_GENERATION') {
    generationMode = 'FULL';
  } else if (readiness === 'PARTIAL_GENERATION_ONLY') {
    if (canGenerate?.happyPath) generationMode = 'HAPPY_PATH_ONLY';
    else generationMode = 'SKELETON_ONLY';
  } else {
    generationMode = 'BLOCKED';
  }

  return { readiness, generationMode };
}