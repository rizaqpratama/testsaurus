import {afterEach,describe,it,expect,vi} from 'vitest';
import {cleanup,render,screen,fireEvent,waitFor} from '@testing-library/react';
import type {InvestigationOverview as Overview} from '@testsaurus/shared';
import InvestigationOverview from './InvestigationOverview';
import {automationRepairsApi} from '@/lib/api/automation-repairs';
vi.mock('@/lib/api/automation-repairs',()=>({automationRepairsApi:{overview:vi.fn()}}));
const response:Overview={mode:'live',timezone:'Asia/Jakarta',from:'2026-10-19T02:00:00Z',to:'2026-10-20T02:00:00Z',snapshotPending:false,autoQueueEnabled:true,total:2,page:1,limit:50,rows:[
  {testRunId:1,name:'CRM regression',executionId:11,executionIndex:4,jobId:7,state:'ready',failures:60,selected:20,reviewed:20,excluded:40,coverageKnown:true},
  {testRunId:2,name:'Team without schedule',executionId:null,executionIndex:null,jobId:null,state:'no_execution',failures:0,selected:0,reviewed:0,excluded:0,coverageKnown:false},
]};
describe('project investigation review',()=>{
  afterEach(()=>{cleanup();vi.clearAllMocks()});
  it('shows capped coverage and a neutral absence state without offering automatic PR creation',async()=>{
    vi.mocked(automationRepairsApi.overview).mockResolvedValue({data:response} as never);
    render(<InvestigationOverview projectId={3}/>);
    expect(await screen.findByText('Ready for QA review')).toBeTruthy();
    expect(screen.getByText('20 of 60 failures investigated')).toBeTruthy();
    expect(screen.getByText('40 not investigated—case limit reached')).toBeTruthy();
    expect(screen.getByText('No execution received')).toBeTruthy();
    expect(screen.queryByText(/regression is late/i)).toBeNull();
    expect(screen.queryByRole('button',{name:/PR/})).toBeNull();
    expect(screen.getByRole('link',{name:'Open latest report'}).getAttribute('href')).toContain('build=4');
  });
  it('requests the selected 09:00 cutoff separately from the continuous live view',async()=>{
    vi.mocked(automationRepairsApi.overview).mockResolvedValue({data:response} as never);
    render(<InvestigationOverview projectId={3}/>);await screen.findByText('Ready for QA review');
    fireEvent.click(screen.getByRole('button',{name:'09:00 WIB snapshot'}));
    fireEvent.change(screen.getByLabelText('Review date'),{target:{value:'2026-10-19'}});
    await waitFor(()=>expect(automationRepairsApi.overview).toHaveBeenLastCalledWith(3,'snapshot','2026-10-19',1));
    expect(screen.getByText(/Statuses reflect the cutoff time/)).toBeTruthy();
  });
});
