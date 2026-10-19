import { afterEach,describe,it,expect } from 'vitest';
import { cleanup,render,screen,fireEvent } from '@testing-library/react';
import { BuildRepairCaseOutcomes } from './BuildRepairCaseOutcomes';
import type { AutomationRepairJob } from '@/lib/api/automation-repairs';
const finding={cause:'environment' as const,baselineState:'unknown' as const,action:'investigate' as const,repeatability:'unknown' as const,confidence:'medium' as const,summary:'The recorded environment was unavailable.',reasoning:'An environment issue is suspected.',evidence:[],limitations:[]};
describe('build case outcome groups',()=>{
 afterEach(cleanup);
 it('keeps 45 cases in compact collapsed groups with evidence access and no duplicate prompts',()=>{
  const cases=Array.from({length:45},(_,i)=>({itemId:i+1,refId:`TC-${i+1}`,title:`Scenario ${i+1}`,outlineIndex:null,steps:[],background:null,errorLog:'Recorded failure',finding,artifacts:[],...(i<20?{preparation:{itemId:i+1,status:'prepared' as const,summary:'Adjusted the automation locator.'}}:{})}));
  render(<BuildRepairCaseOutcomes job={{id:1,projectId:1,testRunId:116,protocolVersion:2,caseCount:45,cases} as unknown as AutomationRepairJob}/>);
  const prepared=screen.getByText('Automation changes prepared (20)').closest('details');
  const other=screen.getByText('Needs other action (25)').closest('details');
  expect(prepared?.open).toBe(false);expect(other?.open).toBe(false);
  fireEvent.click(screen.getByText('Needs other action (25)'));
  expect(screen.getByText('TC-45 · Scenario 45')).toBeTruthy();
  expect(screen.getByText('Evidence and analysis · TC-45').closest('details')?.open).toBe(false);
  expect(screen.queryByText('Copy case prompt')).toBeNull();
  expect(screen.queryByText('Preview updated prompt')).toBeNull();
 });
 it('does not invent individual findings for a migrated historical report',()=>{
  render(<BuildRepairCaseOutcomes job={{id:10,protocolVersion:1,cases:[{itemId:1,refId:'TC-1',title:'Scenario',artifacts:[],historicalFinding:true,historicalInvestigationId:12}]} as unknown as AutomationRepairJob}/>);
  expect(screen.getByText(/not a new full-build review/)).toBeTruthy();
  fireEvent.click(screen.getByText('Historical findings (1)'));
  expect(screen.getByText(/historical investigation #12/)).toBeTruthy();
 });
});
