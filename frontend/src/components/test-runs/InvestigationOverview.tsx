'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import type {InvestigationOverview as Overview,InvestigationOverviewState} from '@testsaurus/shared';
import {automationRepairsApi} from '@/lib/api/automation-repairs';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';

const labels:Record<InvestigationOverviewState,string>={no_execution:'No execution received',regression_running:'Regression running',awaiting_evidence:'Waiting for evidence',no_failures:'No failures',not_queued:'Investigation not queued',queued:'Investigation queued',investigating:'Investigating',ready:'Ready for QA review',failed:'Investigation failed',cancelled:'Investigation cancelled'};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const displayTime=(value:string)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
export default function InvestigationOverview({projectId}:{projectId:number}) {
  const [mode,setMode]=useState<'live'|'snapshot'>('live'),[date,setDate]=useState(today),[page,setPage]=useState(1);
  const [data,setData]=useState<Overview|null>(null),[error,setError]=useState<string|null>(null),[revision,setRevision]=useState(0);
  useEffect(()=>{
    let cancelled=false,inFlight=false;
    setData(null);setError(null);
    const load=async()=>{
      if(inFlight)return;inFlight=true;
      try{const response=await automationRepairsApi.overview(projectId,mode,date,page);if(!cancelled){setData(response.data);setError(null)}}
      catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Could not load investigations')}
      finally{inFlight=false}
    };
    void load();
    const timer=mode==='live'||date>=today()?setInterval(()=>void load(),10_000):undefined;
    return()=>{cancelled=true;clearInterval(timer)};
  },[projectId,mode,date,page,revision]);
  return <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8">
    <Link href={`/projects/${projectId}/test-runs`} className="text-sm text-[var(--muted-foreground)] underline">Back to test runs</Link>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-lg font-semibold">Regression investigations</h1><p className="mt-1 text-sm text-[var(--muted-foreground)]">Investigations continue throughout the day. QA requests fixes and PRs separately.</p></div>
      <Button variant="outline" onClick={()=>setRevision(value=>value+1)}>Refresh</Button>
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <Button variant={mode==='live'?'cta':'outline'} aria-pressed={mode==='live'} onClick={()=>{setMode('live');setPage(1)}}>Live · last 24 hours</Button>
      <Button variant={mode==='snapshot'?'cta':'outline'} aria-pressed={mode==='snapshot'} onClick={()=>{setMode('snapshot');setPage(1)}}>09:00 WIB snapshot</Button>
      {mode==='snapshot'&&<label className="flex flex-col gap-1 text-sm">Review date<Input aria-label="Review date" type="date" value={date} max={today()} onChange={event=>{setDate(event.target.value);setPage(1)}}/></label>}
    </div>
    {error&&<p role="alert" className="rounded-md border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]">{error}</p>}
    {!data&&!error&&<p role="status" className="text-sm text-[var(--muted-foreground)]">Loading investigations…</p>}
    {data&&<>
      <div className="space-y-1 text-sm text-[var(--muted-foreground)]">
        <p>{displayTime(data.from)} – {displayTime(data.to)} WIB · {data.total} opted-in runs</p>
        <p>Currently opted-in runs; latest execution received in this window. No execution received does not imply a late regression.</p>
        {mode==='snapshot'&&<p>Statuses reflect the cutoff time. Report links open the latest saved report.</p>}
        {data.snapshotPending&&<p role="status">The 09:00 WIB cutoff has not arrived yet. This snapshot is still forming.</p>}
        {!data.autoQueueEnabled&&<p role="status">Automatic investigations are paused. Runs can still be investigated manually.</p>}
      </div>
      <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--card)]">
        <table aria-label="Investigation overview" className="w-full text-left text-sm">
          <thead className="border-b border-[var(--border)]"><tr>{['Test run','Build','Status','Coverage','Report'].map(label=><th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}</tr></thead>
          <tbody>{data.rows.map(row=><tr key={row.testRunId} className="border-b border-[var(--border)] last:border-0">
            <td className="px-4 py-3"><Link className="underline underline-offset-2" href={`/projects/${projectId}/test-runs/${row.testRunId}`}>{row.name}</Link></td>
            <td className="px-4 py-3">{row.executionIndex?`#${row.executionIndex}`:'—'}</td>
            <td className="px-4 py-3">{labels[row.state]}</td>
            <td className="px-4 py-3">{row.jobId&&!row.coverageKnown?'Coverage unavailable':row.executionId?<><span>{row.reviewed} of {row.failures} failures investigated</span>{row.excluded>0&&<p className="mt-1 text-xs text-[var(--muted-foreground)]">{row.excluded} not investigated—case limit reached</p>}</>:'—'}</td>
            <td className="px-4 py-3">{row.jobId?<Link className="underline underline-offset-2" href={`/projects/${projectId}/test-runs/${row.testRunId}?view=repair-lab&repairJob=${row.jobId}&build=${row.executionIndex}`}>Open latest report</Link>:'—'}</td>
          </tr>)}</tbody>
        </table>
        {!data.rows.length&&<p className="p-4 text-sm text-[var(--muted-foreground)]">No opted-in automated runs on this page.</p>}
      </div>
      <div className="flex items-center gap-3"><Button variant="outline" disabled={page===1} onClick={()=>setPage(value=>value-1)}>Previous</Button><span className="text-sm">Page {page} of {Math.max(1,Math.ceil(data.total/data.limit))}</span><Button variant="outline" disabled={page*data.limit>=data.total} onClick={()=>setPage(value=>value+1)}>Next</Button></div>
      <p className="text-xs text-[var(--muted-foreground)]">Investigation uses recorded evidence and source inspection. Scenarios are not rerun or validated.</p>
    </>}
  </div>;
}
