import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationRepairReviewService } from './automation-repair-review.service';
import { repairHash } from './automation-repair-context.service';
const patch = 'proposal';
function setup() {
  const job: any = {
    id: 1,
    testRunId: 116,
    projectId: 1,
    status: 'patch_ready',
    publicationStatus: 'published',
    pullRequestUrl: 'https://github.com/qa/repo/pull/1',
    publicationCommit: 'a'.repeat(40),
    attemptCount: 1,
    patchDiff: patch,
    failures: [
      {
        itemId: 7,
        refId: 'TC-7',
        title: 'Case',
        steps: ['Then expected'],
        background: null,
        outlineIndex: null,
      },
    ],
    decisionContext: {
      protocolVersion: 2,
      context: null,
      comparisons: [],
      sources: [],
      limitations: [],
    },
  };
  const reviews: any[] = [];
  const jobRepo = {
    findOne: vi.fn(async () => job),
    findOneBy: vi.fn(async () => job),
    update: vi.fn(async (_id, data) => Object.assign(job, data)),
  };
  const reviewRepo = {
    insert: vi.fn(async (data) =>
      reviews.push({ id: reviews.length + 1, ...data }),
    ),
    find: vi.fn(async () => reviews),
    findOne: vi.fn(async () => reviews[reviews.length - 1]),
  };
  const expectationRepo = {
    create: (data: any) => data,
    save: vi.fn(async (data) => ({ ...data, id: 3 })),
    update: vi.fn(),
  };
  const eventRepo = { insert: vi.fn() };
  const manager = {
    getRepository: (e: any) =>
      e.name === 'AutomationRepairJob'
        ? jobRepo
        : e.name === 'AutomationRepairReview'
          ? reviewRepo
          : e.name === 'AutomationRepairExpectation'
            ? expectationRepo
            : e.name === 'TestRunExecution'
              ? { findOneBy: async () => ({ id: 155 }) }
              : e.name === 'TestRun'
                ? {
                    findOneBy: async () => ({
                      repairAgentEnabled: true,
                      repairContext: null,
                    }),
                  }
                : eventRepo,
  };
  const db = { ...manager, transaction: async (fn: any) => fn(manager) };
  const repairs = {
    getForRun: vi.fn(async () => job),
    createForExecution: vi.fn(),
  };
  const contexts = {
    check: vi.fn(async () => []),
    build: vi.fn(async () => ({
      protocolVersion: 2,
      context: null,
      sources: [],
      comparisons: [],
      limitations: [],
    })),
  };
  const service = new AutomationRepairReviewService(
    db as never,
    repairs as never,
    contexts as never,
  );
  const dto: any = {
    attemptNumber: 1,
    patchDigest: repairHash(patch),
    publicationCommit: 'a'.repeat(40),
    itemIds: [7],
    verdict: 'accept',
    explanation: 'The fix preserves the approved requirement',
    validation: 'not_run',
    validationNote: '',
  };
  return {
    service,
    job,
    reviews,
    dto,
    jobRepo,
    reviewRepo,
    expectationRepo,
    repairs,
  };
}
describe('QA review and explicit revision', () => {
  it('rejects a revision whose publication head changed since the review', async () => { const f = setup(); await f.service.review(116, 1, 5, { ...f.dto, verdict: 'request_changes' }); f.job.publicationCommit = 'b'.repeat(40); await expect(f.service.revise(116, 1, 1)).rejects.toThrow(/latest change request/); });
  it('does not let a later acceptance erase a product-defect stop for the same proposal', async () => {
    const f = setup();
    await f.service.review(116, 1, 5, { ...f.dto, verdict: 'product_defect' });
    await f.service.review(116, 1, 5, f.dto);
    expect(f.job.publicationBlocked).toBe(true);
  });
  it('creates an explicit linked subset for fresh triage and respects QA product verdicts', async () => {
    const f = setup();
    const supported = {
      itemId: 7,
      expectedBehavior: 'Loads',
      observedBehavior: 'Locator mismatch',
      expectationCitations: [{ sourceId: 'case:7', quote: 'Loads' }],
      whyAutomationIsWrong: 'Anchor is wrong',
      intentImpact: 'preserves',
      cause: 'automation_defect',
      action: 'repair',
      repeatability: 'unknown',
      baselineState: 'defect_present',
      confidence: 'high',
      evidence: ['Source anchor mismatch'],
      limitations: [],
    };
    f.job.triage = { action: 'investigate', cases: [supported] };
    await f.service.followUp(116, 1, 5, { itemIds: [7] });
    expect(f.repairs.createForExecution).toHaveBeenCalledWith(
      116,
      5,
      expect.objectContaining({ itemIds: [7] }),
      1,
    );
    f.reviews.push({
      attemptNumber: 1,
      itemIds: [7],
      verdict: 'product_defect',
    });
    await expect(
      f.service.followUp(116, 1, 5, { itemIds: [7] }),
    ).rejects.toThrow(/product-defect/);
    await expect(
      f.service.followUp(116, 1, 5, { itemIds: [8] }),
    ).rejects.toThrow(/supported repair/);
  });
  it('records acceptance without changing worker validation or merging', async () => {
    const f = setup();
    await f.service.review(116, 1, 5, f.dto);
    expect(f.reviewRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 5,
        validation: 'not_run',
        patchDigest: repairHash(patch),
      }),
    );
    expect(f.job.status).toBe('patch_ready');
    expect(f.job.publicationStatus).toBe('published');
  });
  it.each([
    { attemptNumber: 2 },
    { patchDigest: repairHash('stale') },
    { publicationCommit: 'b'.repeat(40) },
  ])('rejects stale proposal references', async (stale) => {
    const f = setup();
    await expect(
      f.service.review(116, 1, 5, { ...f.dto, ...stale }),
    ).rejects.toThrow(/changed/);
    expect(f.reviewRepo.insert).not.toHaveBeenCalled();
  });
  it('rejects review during publication or an active attempt', async () => {
    const f = setup();
    f.job.publicationStatus = 'publishing';
    await expect(f.service.review(116, 1, 5, f.dto)).rejects.toThrow(/Wait/);
  });
  it('blocks publication for a product verdict but does not queue a revision', async () => {
    const f = setup();
    await f.service.review(116, 1, 5, { ...f.dto, verdict: 'product_defect' });
    expect(f.job.publicationBlocked).toBe(true);
    expect(f.job.status).toBe('patch_ready');
  });
  it('does not let a partial acceptance erase another case’s rejection', async () => {
    const f = setup();
    f.job.failures.push({ itemId: 8 });
    f.reviews.push({
      attemptNumber: 1,
      itemIds: [8],
      verdict: 'product_defect',
    });
    await f.service.review(116, 1, 5, f.dto);
    expect(f.job.publicationBlocked).toBe(true);
  });
  it('blocks revisions when another case still has a product-defect verdict', async () => {
    const f = setup();
    f.job.failures.push({ itemId: 8 });
    await f.service.review(116, 1, 5, {
      ...f.dto,
      itemIds: [8],
      verdict: 'product_defect',
    });
    await f.service.review(116, 1, 5, { ...f.dto, verdict: 'request_changes' });
    await expect(f.service.revise(116, 1, 2)).rejects.toThrow(/product-defect/);
    expect(f.job.status).toBe('patch_ready');
  });
  it('snapshots the reviewed proposal when revision is explicitly requested', async () => {
    const f = setup();
    await f.service.review(116, 1, 5, { ...f.dto, verdict: 'request_changes' });
    expect(f.job.status).toBe('patch_ready');
    await f.service.revise(116, 1, 1);
    expect(f.job).toMatchObject({
      status: 'queued',
      triage: null,
      revision: {
        reviewId: 1,
        previousPatch: patch,
        previousAttemptNumber: 1,
        expectedHead: 'a'.repeat(40),
      },
    });
  });
  it('rejects a duplicate revision after the first queues work', async () => {
    const f = setup();
    await f.service.review(116, 1, 5, { ...f.dto, verdict: 'request_changes' });
    await f.service.revise(116, 1, 1);
    await expect(f.service.revise(116, 1, 1)).rejects.toThrow(/Wait/);
  });
  it('saves job-only clarification unless reuse is explicitly selected', async () => {
    const f = setup();
    await f.service.clarify(116, 1, 5, {
      attemptNumber: 1,
      itemIds: [7],
      expectedBehavior: 'Exact heading is required',
      basis: 'Acceptance criteria v3',
      saveForReuse: false,
    });
    expect(f.expectationRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        reusable: false,
        refId: 'TC-7',
        contextRevision: 'none',
        testRunId: 116,
      }),
    );
    expect(f.job.decisionContext.sources[0].id).toBe('clarification:3');
  });
  it('snapshots context and requires fresh triage when revising a legacy proposal', async () => {
    const f = setup();
    f.job.decisionContext = null;
    await f.service.review(116, 1, 5, { ...f.dto, verdict: 'request_changes' });
    await f.service.revise(116, 1, 1);
    expect(f.job).toMatchObject({
      status: 'queued',
      triage: null,
      decisionContext: { protocolVersion: 2 },
    });
  });
});
