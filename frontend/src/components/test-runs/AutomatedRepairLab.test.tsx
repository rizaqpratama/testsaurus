import { afterEach,beforeEach,describe,it,expect,vi } from 'vitest';
import { cleanup,render,screen,fireEvent,waitFor } from '@testing-library/react';
import type { TestRun } from '@/types';
import AutomatedRepairLab from './AutomatedRepairLab';
const mocks=vi.hoisted(()=>({list:vi.fn(),get:vi.fn(),create:vi.fn(),settings:vi.fn(),publish:vi.fn(),replace:vi.fn(),scope:vi.fn(),listExecutions:vi.fn(),getExecution:vi.fn(),navigation:{query:'view=repair-lab'}}));
vi.mock('@/lib/api/automation-repairs',()=>({automationRepairsApi:mocks}));
vi.mock('@/lib/useProjectScope',()=>({useHasScope:mocks.scope}));
vi.mock('next/navigation',()=>({useSearchParams:()=>new URLSearchParams(mocks.navigation.query),useRouter:()=>({replace:mocks.replace}),usePathname:()=>'/projects/1/test-runs/116'}));
vi.mock('@/lib/api/test-runs',()=>({testRunsApi:{listExecutions:mocks.listExecutions,getExecution:mocks.getExecution}}));
const run={id:116,projectId:1,name:'Regression',repairAgentEnabled:true,currentExecution:{id:601,executionIndex:6,status:'failed',repairReportsReadyAt:'2026-10-16T00:00:00Z',summary:{total:18,executed:18,byExecutionStatus:{failed:18}},items:[]}} as unknown as TestRun;
const report={id:91,projectId:1,testRunId:116,executionId:601,executionIndex:6,protocolVersion:2,status:'triaged',phase:'finished',createdAt:'2026-10-16',repositoryOwner:'team',repositoryName:'tests',caseCount:18,cases:[],progress:{total:18,reviewed:18,prepared:0,needsAction:18,unprocessed:0,complete:true}};
describe('one build repair report',()=>{
 beforeEach(()=>{vi.clearAllMocks();mocks.navigation.query='view=repair-lab';mocks.scope.mockReturnValue(true);mocks.settings.mockResolvedValue({data:{autoQueueEnabled:false,workerOnline:true}});mocks.list.mockResolvedValue({data:[]});mocks.get.mockResolvedValue({data:report});});
 afterEach(cleanup);
 it('manually queues the complete build without case selection or scheduling',async()=>{
  mocks.create.mockResolvedValue({data:report});render(<AutomatedRepairLab run={run}/>);
  const button=await screen.findByRole('button',{name:'Investigate this build'});await waitFor(()=>expect(button.hasAttribute('disabled')).toBe(false));
  expect(screen.queryByRole('checkbox')).toBeNull();expect(screen.getByText(/Automatic triggering is off/)).toBeTruthy();
  fireEvent.click(button);await waitFor(()=>expect(mocks.create).toHaveBeenCalledWith(116,{executionId:601}));
  expect(await screen.findByRole('heading',{name:'Build #6 investigation'})).toBeTruthy();expect(screen.queryByRole('heading',{name:'Repair history'})).toBeNull();
 });
 it('shows the existing investigation instead of offering a second queue action',async()=>{
  mocks.list.mockResolvedValue({data:[report]});render(<AutomatedRepairLab run={run}/>);
  expect(await screen.findByRole('heading',{name:'Build #6 investigation'})).toBeTruthy();expect(screen.queryByRole('button',{name:'Investigate this build'})).toBeNull();
  expect(screen.getByRole('button',{name:'Refresh report'})).toBeTruthy();
 });
 it('counts current-build failures from the run detail response without a build query',async()=>{
  const input={...run,currentExecution:{...run.currentExecution,summary:undefined,items:undefined},items:[
   {id:1,tcRefId:'TC-1',executionStatus:'passed'},
   {id:2,tcRefId:'TC-2#0',executionStatus:'error'},
   {id:3,tcRefId:null,executionStatus:'error'},
  ]};
  render(<AutomatedRepairLab run={input as unknown as TestRun}/>);
  const button=await screen.findByRole('button',{name:'Investigate this build'});
  await waitFor(()=>expect(button.hasAttribute('disabled')).toBe(false));
  expect(screen.getByText(/1 failed\/error cases/)).toBeTruthy();
  expect(screen.queryByRole('heading',{name:'No repair needed'})).toBeNull();
  expect(mocks.create).not.toHaveBeenCalled();
 });
 it('does not use current-build failures for a selected historical passing build',async()=>{
  mocks.navigation.query='view=repair-lab&build=5';
  mocks.listExecutions.mockResolvedValue({data:[{id:600}]});
  mocks.getExecution.mockResolvedValue({data:{id:600,executionIndex:5,status:'completed',repairReportsReadyAt:'2026-10-16T00:00:00Z',items:[{id:4,tcRefId:'TC-4',executionStatus:'passed'}]}});
  render(<AutomatedRepairLab run={{...run,items:[{id:2,tcRefId:'TC-2',executionStatus:'error'}]} as unknown as TestRun}/>);
  expect(await screen.findByRole('heading',{name:'No repair needed'})).toBeTruthy();
  expect(screen.getByRole('button',{name:'Investigate this build'}).hasAttribute('disabled')).toBe(true);
  expect(mocks.create).not.toHaveBeenCalled();
 });
 it.each(['not-ready','opted-out','permission'])('blocks the manual action when %s',async(mode)=>{
  if(mode==='permission')mocks.scope.mockReturnValue(false);
  const input=mode==='not-ready'?{...run,currentExecution:{...run.currentExecution,repairReportsReadyAt:null}}:mode==='opted-out'?{...run,repairAgentEnabled:false}:run;
  render(<AutomatedRepairLab run={input as TestRun}/>);const button=await screen.findByRole('button',{name:'Investigate this build'});
  expect(button.hasAttribute('disabled')).toBe(true);fireEvent.click(button);expect(mocks.create).not.toHaveBeenCalled();
 });
 it('prevents duplicate clicks while the queue request is in flight',async()=>{
  let finish:(value:unknown)=>void=()=>{};mocks.create.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));render(<AutomatedRepairLab run={run}/>);
  const button=await screen.findByRole('button',{name:'Investigate this build'});await waitFor(()=>expect(button.hasAttribute('disabled')).toBe(false));
  fireEvent.click(button);fireEvent.click(button);expect(mocks.create).toHaveBeenCalledTimes(1);finish({data:report});await screen.findByRole('heading',{name:'Build #6 investigation'});
 });
 it('redirects an old duplicate link to the canonical report',async()=>{
  mocks.navigation.query='view=repair-lab&repairJob=11';mocks.list.mockResolvedValue({data:[report]});render(<AutomatedRepairLab run={run}/>);
  expect(await screen.findByRole('heading',{name:'Build #6 investigation'})).toBeTruthy();expect(mocks.replace).toHaveBeenCalledWith(expect.stringContaining('repairJob=91'),{scroll:false});
 });
 it('keeps disclosures open during a report refresh',async()=>{
  mocks.list.mockResolvedValue({data:[report]});render(<AutomatedRepairLab run={run}/>);fireEvent.click(await screen.findByRole('button',{name:'View evidence'}));
  const details=screen.getByText('Evidence and analysis').closest('details');expect(details?.open).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Refresh report'}));await waitFor(()=>expect(mocks.get).toHaveBeenCalledTimes(2));expect(details?.open).toBe(true);
 });
 it('loads additional case outcomes without changing the investigation',async()=>{
  mocks.list.mockResolvedValue({data:[report]});mocks.get.mockImplementation(async(_run:number,_id:number,offset=0)=>({data:{...report,hasMoreCases:!offset,cases:offset?[{itemId:51,refId:'TC-51',title:'Remaining case',artifacts:[]}]:Array.from({length:50},(_,i)=>({itemId:i+1,refId:`TC-${i+1}`,title:`Case ${i+1}`,artifacts:[]})),caseCount:51}}));
  render(<AutomatedRepairLab run={run}/>);fireEvent.click(await screen.findByRole('button',{name:'Load more case outcomes'}));await waitFor(()=>expect(mocks.get).toHaveBeenCalledWith(116,91,50));
  await waitFor(()=>expect(screen.queryByRole('button',{name:'Load more case outcomes'})).toBeNull());expect(mocks.create).not.toHaveBeenCalled();
 });
 it('does not claim passing builds need repair',async()=>{
  render(<AutomatedRepairLab run={{...run,currentExecution:{...run.currentExecution,status:'completed',summary:{total:18,executed:18,byExecutionStatus:{passed:18}}}} as TestRun}/>);
  expect(await screen.findByRole('heading',{name:'No repair needed'})).toBeTruthy();expect(screen.getByRole('button',{name:'Investigate this build'}).hasAttribute('disabled')).toBe(true);
 });
 it('creates a PR only on an explicit click and prevents duplicate in-flight requests',async()=>{
  const saved={...report,status:'patch_ready',publicationStatus:'off',progress:{...report.progress,prepared:1,needsAction:17}};
  mocks.list.mockResolvedValue({data:[saved]});mocks.get.mockResolvedValue({data:saved});
  mocks.settings.mockResolvedValue({data:{publishingConfigured:true,workerOnline:true}});
  let finish:(value:unknown)=>void=()=>{};mocks.publish.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  render(<AutomatedRepairLab run={run}/>);
  const button=await screen.findByRole('button',{name:'Create draft PR'});
  await waitFor(()=>expect(button.hasAttribute('disabled')).toBe(false));
  fireEvent.click(screen.getByRole('button',{name:'Refresh report'}));
  await waitFor(()=>expect(mocks.get).toHaveBeenCalledTimes(2));expect(mocks.publish).not.toHaveBeenCalled();
  fireEvent.click(button);fireEvent.click(button);expect(mocks.publish).toHaveBeenCalledTimes(1);expect(mocks.publish).toHaveBeenCalledWith(116,91);
  finish({data:saved});await waitFor(()=>expect(screen.queryByRole('button',{name:'Queuing…'})).toBeNull());
 });

});
