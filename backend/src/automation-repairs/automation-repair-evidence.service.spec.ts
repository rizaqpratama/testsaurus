import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationRepairEvidenceService } from './automation-repair-evidence.service';
import type { AutomationRepairJob } from './automation-repair-job.entity';

const job = { testRunId: 116, executionId: 155, repositoryOwner: 'qa', repositoryName: 'tests', failures: [{ itemId: 901, refId: 'TC-1' }] } as AutomationRepairJob;

describe('repair evidence collection', () => {
  let service: AutomationRepairEvidenceService;
  let items: { find: ReturnType<typeof vi.fn> };
  let artifacts: { find: ReturnType<typeof vi.fn> };
  let storage: { getObjectStream: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    items = { find: vi.fn().mockResolvedValue([{ testRunExecutionId: 154, tcRefId: 'TC-1', executionStatus: 'passed', createdAt: new Date('2026-10-12'),
      execution: { commit: 'a'.repeat(40), githubRepoOwner: 'qa', githubRepoName: 'tests', configurationVersion: 2, jobPlanYaml: 'plan' } }]) };
    artifacts = { find: vi.fn().mockResolvedValue([{ id: 8, testRunItemId: 901, originalName: 'console.log', storedName: 'private-key', mimeType: 'text/plain', size: 25 }]) };
    storage = { getObjectStream: vi.fn().mockResolvedValue({ body: Readable.from(['password="two words"']) }) };
    service = new AutomationRepairEvidenceService(items as never, artifacts as never, storage as never, { findOneBy: vi.fn().mockResolvedValue({ id: 155, commit: 'a'.repeat(40), githubRepoOwner: 'qa', githubRepoName: 'tests', configurationVersion: 2, jobPlanYaml: 'plan' }) } as never);
  });
  it('scopes attachments to the selected execution and redacts their text', async () => {
    const bundle = await service.collect(job);
    expect(items.find).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ execution: { githubRepoOwner: 'qa', githubRepoName: 'tests' } }) }));
    expect(artifacts.find).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ testRunItem: { testRunId: 116, testRunExecutionId: 155 } }) }));
    expect(bundle.attachments[0]).toMatchObject({ itemId: 901, content: 'password=[REDACTED]', encoding: 'utf8' });
    expect(JSON.stringify(bundle)).not.toContain('private-key');
    expect(JSON.stringify(bundle)).not.toContain('two words');
    expect(bundle.executionContext).toMatchObject({ executionId: 155, commit: 'a'.repeat(40), planDigest: bundle.history[0].planDigest });
    expect(bundle.history[0]).toMatchObject({ executionId: 154, status: 'passed', repository: 'qa/tests', configurationVersion: 2, planDigest: expect.any(String) });
  });
  it('returns screenshot contents with their case identity', async () => {
    artifacts.find.mockResolvedValue([{ id: 9, testRunItemId: 901, originalName: 'failure.png', storedName: 'image', mimeType: 'image/png', size: 8 }]);
    const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    storage.getObjectStream.mockResolvedValue({ body: Readable.from([bytes]) });
    expect((await service.collect(job)).attachments[0]).toMatchObject({ id: 9, itemId: 901, encoding: 'base64', content: bytes.toString('base64') });
  });
  it('reports missing storage without pretending attachment contents were inspected', async () => {
    storage.getObjectStream.mockRejectedValue(new Error('private connection detail'));
    const bundle = await service.collect(job);
    expect(bundle.attachments).toEqual([]);
    expect(bundle.limitations).toContain('Attachment #8 could not be read. Its contents were not used for classification.');
    expect(JSON.stringify(bundle)).not.toContain('private connection');
  });
  it('bounds the actual stream even if metadata understates its size', async () => {
    storage.getObjectStream.mockResolvedValue({ body: Readable.from([Buffer.alloc(2_000_001)]) });
    expect((await service.collect(job)).attachments).toEqual([]);
  });
  it('does not fetch unsupported report formats', async () => {
    artifacts.find.mockResolvedValue([{ id: 9, testRunItemId: 901, originalName: 'trace.zip', storedName: 'zip', mimeType: 'application/zip', size: 100 }]);
    const bundle = await service.collect(job);
    expect(storage.getObjectStream).not.toHaveBeenCalled();
    expect(bundle.limitations).toContain('Attachment #9 was not loaded: unsupported format or evidence size limit.');
  });
  it('loads recent failure screenshots from both cases before setup images or earlier global IDs', async () => {
    const failures=[{itemId:901,refId:'TC-1'},{itemId:902,refId:'TC-2'}];
    const records=[...Array.from({length:25},(_,i)=>({id:i+1,testRunItemId:901,originalName:'setup screenshot',storedName:`image-${i+1}`,mimeType:'image/png',size:8})),
      {id:22899,testRunItemId:902,originalName:'failure screenshot',storedName:'failure-image',mimeType:'image/png',size:8}];
    artifacts.find.mockImplementation(async ({where})=>records.filter(a=>a.testRunItemId===where.testRunItemId));
    storage.getObjectStream.mockImplementation(async()=>({body:Readable.from([Buffer.from([137,80,78,71,13,10,26,10])])}));
    const bundle=await service.collect({...job,failures} as AutomationRepairJob);
    expect(bundle.attachments.map(a=>a.id).slice(0,2)).toEqual([25,22899]);
    expect(bundle.attachments).toHaveLength(6);
    expect(artifacts.find).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({testRunItemId:902,testRunItem:{testRunId:116,testRunExecutionId:155}}),take:101}));
  });
  it('loads and redacts CSV assertion data and keeps byte-stream limits intact', async () => {
    artifacts.find.mockResolvedValue([{id:10,testRunItemId:901,originalName:'Data table',storedName:'csv',mimeType:'text/csv',size:40,stepIndex:8}]);
    const bundle=await service.collect({...job,failures:[{...job.failures[0],stepStatuses:[{index:8,status:'failed'}]}]} as AutomationRepairJob);
    expect(bundle.attachments[0]).toMatchObject({mimeType:'text/csv',encoding:'utf8',content:'password=[REDACTED]'});
  });
});
