import {BadRequestException,Injectable} from '@nestjs/common';
import {DataSource} from 'typeorm';
import type {InvestigationOverview,InvestigationOverviewState} from '@testsaurus/shared';

export function investigationWindow(mode:'live'|'snapshot',date:string|undefined,now=new Date()) {
  let to=now;
  if(mode==='snapshot') {
    if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new BadRequestException('Choose a review date in YYYY-MM-DD format');
    const cutoff=new Date(`${date}T09:00:00+07:00`);
    if(!Number.isFinite(cutoff.getTime())||cutoff.toISOString().slice(0,10)!==date)throw new BadRequestException('Invalid review date');
    to=cutoff;
  }
  return {from:new Date(to.getTime()-86_400_000),to,snapshotPending:to>now};
}
interface OverviewRecord {
  testRunId:number;name:string;executionId:number|null;executionIndex:number|null;jobId:number|null;
  executionDone:boolean;reportsReady:boolean;failures:number;attemptStarted:boolean;attemptDone:boolean;
  attemptStatus:string|null;jobDone:boolean;jobStatus:string|null;selected:number;reviewed:number;excluded:number;coverageKnown:boolean;
}
export function investigationState(row:OverviewRecord):InvestigationOverviewState {
  if(!row.executionId)return 'no_execution';
  if(!row.executionDone)return 'regression_running';
  if(!row.reportsReady)return 'awaiting_evidence';
  if(!row.failures)return 'no_failures';
  if(!row.jobId)return 'not_queued';
  // A retry clears the old attempt's terminal status but leaves its history in
  // place. The current queue state must win for the live projection; snapshot
  // SQL nulls post-cutoff job statuses so historical terminal states survive.
  if(row.jobStatus==='queued')return 'queued';
  if(row.attemptStarted && !row.attemptDone)return 'investigating';
  if(row.attemptDone) {
    if(row.attemptStatus==='failed')return 'failed';
    if(row.attemptStatus==='cancelled')return 'cancelled';
    return 'ready';
  }
  if(row.jobDone && ['failed','cancelled'].includes(row.jobStatus??''))return row.jobStatus as 'failed'|'cancelled';
  return 'queued';
}

@Injectable()
/** Review projections never enqueue work or change the regression schedule. */
export class AutomationRepairOverviewService {
  constructor(private readonly source:DataSource){}
  async get(projectId:number,mode:'live'|'snapshot',date?:string,page=1):Promise<InvestigationOverview> {
    const window=investigationWindow(mode,date),limit=50;
    const counts=await this.source.query(`SELECT count(*)::int AS total FROM test_runs WHERE "projectId"=$1 AND "executionMode"='automated' AND "repairAgentEnabled"=true`,[projectId]);
    const rows:OverviewRecord[]=await this.source.query(`
SELECT r.id AS "testRunId",r.name,e.id AS "executionId",e."executionIndex",j.id AS "jobId",
  (e."finishedAt" IS NOT NULL AND e."finishedAt" <= ($3::timestamptz AT TIME ZONE 'UTC')) AS "executionDone",
  (e."repairReportsReadyAt" IS NOT NULL AND e."repairReportsReadyAt" <= ($3::timestamptz AT TIME ZONE 'UTC')) AS "reportsReady",
  CASE WHEN e."repairReportsReadyAt"<=($3::timestamptz AT TIME ZONE 'UTC') THEN (SELECT count(*)::int FROM test_run_items i WHERE i."testRunExecutionId"=e.id AND i."executionStatus" IN ('failed','error')
    AND NOT EXISTS(SELECT 1 FROM test_run_items child WHERE child."parentOutlineId"=i.id AND child."testRunExecutionId"=e.id)) ELSE 0 END AS failures,
  (a.id IS NOT NULL) AS "attemptStarted",(a."finishedAt" IS NOT NULL AND a."finishedAt"<=($3::timestamptz AT TIME ZONE 'UTC')) AS "attemptDone",a.status AS "attemptStatus",
  (j."updatedAt"<=($3::timestamptz AT TIME ZONE 'UTC') AND j."finishedAt" IS NOT NULL AND j."finishedAt"<=($3::timestamptz AT TIME ZONE 'UTC')) AS "jobDone",
  CASE WHEN j."updatedAt"<=($3::timestamptz AT TIME ZONE 'UTC') THEN j.status ELSE NULL END AS "jobStatus",
  COALESCE((a.result->'investigationCoverage'->>'selected')::int,CASE WHEN j."updatedAt"<=($3::timestamptz AT TIME ZONE 'UTC') THEN COALESCE((SELECT sum(jsonb_array_length(b->'itemIds'))::int FROM jsonb_array_elements(j."buildState"->'batches') b),jsonb_array_length(j.failures),0) ELSE 0 END) AS selected,
  CASE WHEN a."finishedAt"<=($3::timestamptz AT TIME ZONE 'UTC') AND a.status IN ('triaged','patch_ready','needs_human')
    THEN COALESCE((a.result->'investigationCoverage'->>'reviewed')::int,CASE WHEN j."updatedAt"<=($3::timestamptz AT TIME ZONE 'UTC') THEN COALESCE((SELECT sum(jsonb_array_length(b->'itemIds'))::int FROM jsonb_array_elements(j."buildState"->'batches') b),jsonb_array_length(j.failures),0) ELSE 0 END) ELSE 0 END AS reviewed,
  COALESCE((a.result->'investigationCoverage'->>'excluded')::int,CASE WHEN j."updatedAt"<=($3::timestamptz AT TIME ZONE 'UTC') THEN COALESCE(jsonb_array_length(j."buildState"->'excludedItemIds'),0) ELSE 0 END) AS excluded,
  (a.result->'investigationCoverage' IS NOT NULL OR j."updatedAt"<=($3::timestamptz AT TIME ZONE 'UTC')) AS "coverageKnown"
FROM test_runs r
LEFT JOIN LATERAL(SELECT * FROM test_run_executions x WHERE x."testRunId"=r.id
  AND (x."createdAt">=($2::timestamptz AT TIME ZONE 'UTC') OR x."finishedAt" IS NULL OR x."finishedAt">($3::timestamptz AT TIME ZONE 'UTC'))
  AND x."createdAt"<=($3::timestamptz AT TIME ZONE 'UTC') ORDER BY x."createdAt" DESC,x.id DESC LIMIT 1)e ON true
LEFT JOIN LATERAL(SELECT * FROM automation_repair_jobs x WHERE x."executionId"=e.id AND x."testRunId"=r.id AND x."archivedToJobId" IS NULL
  AND x."createdAt"<=($3::timestamptz AT TIME ZONE 'UTC') ORDER BY x."createdAt" DESC,x.id DESC LIMIT 1)j ON true
LEFT JOIN LATERAL(SELECT x.id,x.status,x."startedAt",x."finishedAt",CASE WHEN x."finishedAt"<=($3::timestamptz AT TIME ZONE 'UTC') THEN x.result ELSE NULL END AS result FROM automation_repair_attempts x WHERE x."jobId"=j.id AND x."startedAt"<=($3::timestamptz AT TIME ZONE 'UTC') ORDER BY x."attemptNumber" DESC LIMIT 1)a ON true
WHERE r."projectId"=$1 AND r."executionMode"='automated' AND r."repairAgentEnabled"=true
ORDER BY r.name,r.id LIMIT $4 OFFSET $5`,[projectId,window.from.toISOString(),window.to.toISOString(),limit,(page-1)*limit]);
    return {mode,timezone:'Asia/Jakarta',from:window.from.toISOString(),to:window.to.toISOString(),snapshotPending:window.snapshotPending,
      autoQueueEnabled:process.env.AUTOMATION_REPAIR_AUTO_QUEUE_ENABLED==='true',total:counts[0].total,page,limit,
      rows:rows.map(row=>({testRunId:row.testRunId,name:row.name,executionId:row.executionId,executionIndex:row.executionIndex,jobId:row.jobId,
        state:investigationState(row),failures:row.failures,selected:row.selected,reviewed:row.reviewed,excluded:row.excluded,coverageKnown:row.coverageKnown===true}))};
  }
}
