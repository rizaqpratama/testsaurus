/** Shared eligibility for execution-based metrics. Aggregation windows stay metric-specific. */
export const TERMINAL_AUTOMATED_EXECUTION_SQL =
  `run."executionMode" = 'automated' AND execution.status IN ('completed', 'failed')`;
export const QUALIFYING_SCENARIO_OUTCOME_SQL =
  `item."executionStatus" IN ('passed', 'failed', 'error')`;
