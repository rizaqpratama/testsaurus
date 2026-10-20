import {describe,it,expect,vi} from 'vitest';
import {GUARDS_METADATA} from '@nestjs/common/constants';
import {investigationWindow,investigationState,AutomationRepairOverviewService} from './automation-repair-overview.service';
import {AutomationRepairOverviewController} from './automation-repair-overview.controller';
import {AuthGuard} from '../common/guards/auth.guard';
import {ProjectScopeGuard} from '../common/guards/project-scope.guard';
const ready={testRunId:1,name:'Regression',executionId:10,executionIndex:1,jobId:5,executionDone:true,reportsReady:true,failures:60,attemptStarted:true,attemptDone:true,attemptStatus:'triaged',jobDone:true,jobStatus:'triaged',selected:20,reviewed:20,excluded:40,coverageKnown:true};
describe('continuous investigation overview',()=>{
  it('uses 09:00 Jakarta as a snapshot cutoff and keeps live processing independent',()=>{
    const now=new Date('2026-10-20T05:00:00Z');
    expect(investigationWindow('snapshot','2026-10-20',now)).toEqual({from:new Date('2026-10-19T02:00:00Z'),to:new Date('2026-10-20T02:00:00Z'),snapshotPending:false});
    expect(investigationWindow('live',undefined,now).to).toEqual(now);
    expect(investigationWindow('snapshot','2026-10-21',now).snapshotPending).toBe(true);
    for(const date of ['2026-02-30','bad','2026-13-01',undefined])expect(()=>investigationWindow('snapshot',date,now)).toThrow();
  });
  it('distinguishes missing evidence and no execution without inferring a missing schedule',()=>{
    expect(investigationState({...ready,executionId:null})).toBe('no_execution');
    expect(investigationState({...ready,executionDone:false})).toBe('regression_running');
    expect(investigationState({...ready,reportsReady:false})).toBe('awaiting_evidence');
    expect(investigationState({...ready,failures:0})).toBe('no_failures');
    expect(investigationState({...ready,jobId:null})).toBe('not_queued');
    expect(investigationState({...ready,jobStatus:'queued'})).toBe('queued');
    expect(investigationState({...ready,attemptStarted:false,attemptDone:false,jobDone:false})).toBe('queued');
    expect(investigationState({...ready,attemptDone:false})).toBe('investigating');
    expect(investigationState(ready)).toBe('ready');
    expect(investigationState({...ready,attemptStatus:'failed'})).toBe('failed');
  });
  it('keeps access project-scoped and excludes payloads, keys and transcripts from rows',async()=>{
    const query=vi.fn().mockResolvedValueOnce([{total:1}]).mockResolvedValueOnce([{...ready,privatePayload:'never public'}]);
    const result=await new AutomationRepairOverviewService({query} as never).get(7,'snapshot','2026-10-20');
    expect(query.mock.calls.every(call=>call[1][0]===7)).toBe(true);
    expect(JSON.stringify(result)).not.toContain('privatePayload');
    expect(result.rows[0]).toMatchObject({state:'ready',reviewed:20,failures:60,excluded:40});
    expect(Reflect.getMetadata(GUARDS_METADATA,AutomationRepairOverviewController)).toEqual(expect.arrayContaining([AuthGuard,ProjectScopeGuard]));
  });
});
