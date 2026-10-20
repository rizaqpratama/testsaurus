export type InvestigationOverviewState = 'no_execution' | 'regression_running' | 'awaiting_evidence' | 'no_failures' | 'not_queued' | 'queued' | 'investigating' | 'ready' | 'failed' | 'cancelled';
export interface InvestigationOverviewRow {
  testRunId:number; name:string; executionId:number|null; executionIndex:number|null; jobId:number|null;
  state:InvestigationOverviewState; failures:number; selected:number; reviewed:number; excluded:number;coverageKnown:boolean;
}
export interface InvestigationOverview {
  mode:'live'|'snapshot'; timezone:'Asia/Jakarta'; from:string; to:string; snapshotPending:boolean;
  autoQueueEnabled:boolean; total:number; page:number; limit:number; rows:InvestigationOverviewRow[];
}
