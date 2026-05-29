export type IntentType =
  | 'assistant_help'
  | 'test_case_generation'
  | 'jira_generation'
  | 'coverage_analysis'
  | 'automation_task';

export type RiskLevel = 'safe' | 'risky' | 'side_effect';

export interface IntentDecision {
  intent: IntentType;
  mode: 'simple' | 'workflow';
  confidence: number;
  riskLevel: RiskLevel;
  switchType: 'stay' | 'auto_switch' | 'confirm';
  reason: string;
}