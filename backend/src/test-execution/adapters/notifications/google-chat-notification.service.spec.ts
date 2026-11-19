import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  buildNotificationSubtitle,
  formatNotificationBuild,
  formatNotificationDuration,
  type GoogleChatIngestNotificationContext,
  formatNotificationPassRate,
  formatNotificationResults,
  GoogleChatNotificationService,
} from './google-chat-notification.service';

describe('google chat notification formatting', () => {
  it('formats duration for long runs', () => {
    expect(formatNotificationDuration(47 * 60 * 1000 + 12 * 1000)).toBe('47m 12s');
    expect(formatNotificationDuration(2 * 60 * 1000 + 5 * 1000)).toBe('2m 5s');
    expect(formatNotificationDuration(null)).toBe('—');
  });

  it('formats pass rate from conclusive outcomes', () => {
    expect(formatNotificationPassRate({
      total: 2000,
      executed: 1989,
      byExecutionStatus: { passed: 1964, failed: 23, error: 2 },
    })).toBe('98.7%');
  });

  it.each([
    [{ passed: 41, skipped: 2 }, '100%'],
    [{ passed: 41, not_executed: 2 }, '100%'],
    [{ passed: 8, failed: 1, error: 1, skipped: 2 }, '80%'],
    [{ skipped: 2, not_executed: 3 }, '—'],
    [{}, '—'],
    [{ failed: 1, error: 1 }, '0%'],
  ] as const)('formats pass rate for %j', (byExecutionStatus, expected) => {
    expect(formatNotificationPassRate({ total: 43, executed: 43, byExecutionStatus })).toBe(expected);
  });

  it('omits zero result counts', () => {
    expect(formatNotificationResults({
      total: 4,
      executed: 2,
      byExecutionStatus: { passed: 1, failed: 1, skipped: 2 },
    })).toBe('Passed 1 · Failed 1');
  });

  it('uses the persisted attempt number rather than ingest count for failed-only retries', () => {
    expect(formatNotificationBuild({
      projectId: 1, testRunId: 1, testRunName: 'Local dev', executionId: 100, executionIndex: 5,
      executionStatus: 'completed', branch: 'master', githubWorkflowUrl: null,
      summary: { total: 50, executed: 50, byExecutionStatus: { passed: 50 } },
      unmatchedTitleCount: 0, rerunNumber: 2, durationMs: 1000,
      attempt: { number: 1, selectedCount: 20, passedCount: 20 },
    })).toBe('#5 · Rerun #1');
  });

  it('keeps only the test-run name and branch in the subtitle', () => {
    expect(buildNotificationSubtitle({
      projectId: 1,
      testRunId: 1,
      testRunName: 'Local dev',
      executionId: 100,
      executionIndex: 5,
      executionStatus: 'failed',
      branch: 'master',
      githubWorkflowUrl: null,
      summary: { total: 1, executed: 1, byExecutionStatus: { failed: 1 } },
      unmatchedTitleCount: 0,
      rerunNumber: 2,
      durationMs: 1000,
    })).toBe('Local dev · master');
  });
});

describe('GoogleChatNotificationService', () => {
  let service: GoogleChatNotificationService;
  const fetchMock = vi.fn();

  beforeEach(async () => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GoogleChatNotificationService,
        {
          provide: ConfigService,
          useValue: { get: vi.fn().mockReturnValue('https://testsaurus.example') },
        },
      ],
    }).compile();

    service = module.get(GoogleChatNotificationService);
  });

  const baseContext: GoogleChatIngestNotificationContext = {
    projectId: 10, testRunId: 55, testRunName: 'Local dev', executionId: 100, executionIndex: 14,
    executionStatus: 'completed', branch: 'master', githubWorkflowUrl: null,
    summary: { total: 43, executed: 43, byExecutionStatus: { passed: 41, skipped: 2 } },
    unmatchedTitleCount: 0, rerunNumber: 1, durationMs: 170000,
  };

  it.each([
    [{ passed: 41, skipped: 2 }, '100%', '2 test cases', '✅ Test run passed'],
    [{ passed: 41, not_executed: 2 }, '100%', '2 test cases', '✅ Test run passed'],
    [{ skipped: 2, not_executed: 3 }, '—', '5 test cases', 'ℹ️ Test run completed'],
    [{ passed: 43 }, '100%', null, '✅ Test run passed'],
    [{}, '—', null, 'ℹ️ Test run completed'],
  ] as const)('presents outcomes %j without changing their statuses', async (byExecutionStatus, passRate, skippedText, title) => {
    fetchMock.mockResolvedValue({ ok: true });
    const context = { ...baseContext, summary: { ...baseContext.summary, byExecutionStatus } };
    const before = structuredClone(context);
    await service.sendIngestNotification('https://chat.googleapis.com/v1/spaces/example/messages', context);
    const card = JSON.parse(fetchMock.mock.calls[0][1].body).cardsV2[0].card;
    const metrics = card.sections[0].widgets.map((widget: { decoratedText: { topLabel: string; text: string } }) => widget.decoratedText);
    expect(card.header.title).toBe(title);
    expect(card.header.subtitle).toBe('Local dev · master');
    expect(metrics[0]).toEqual({ topLabel: 'Pass rate', text: passRate });
    expect(metrics[2]).toEqual({ topLabel: 'Build', text: '#14' });
    expect(metrics[3].topLabel).toBe('Results');
    expect(metrics[3].text).not.toMatch(/Skipped|Not run/);
    expect(metrics.find((metric: { topLabel: string }) => metric.topLabel === 'Skipped / Not run'))
      .toEqual(skippedText ? { topLabel: 'Skipped / Not run', text: skippedText } : undefined);
    expect(context).toEqual(before);
  });

  it.each([0, 2])('uses persisted rerun number %i and retains the attempt explanation', async (number) => {
    fetchMock.mockResolvedValue({ ok: true });
    await service.sendIngestNotification('https://chat.googleapis.com/v1/spaces/example/messages', {
      ...baseContext, branch: null, rerunNumber: 9,
      attempt: { number, selectedCount: 2, passedCount: 2 },
    });
    const card = JSON.parse(fetchMock.mock.calls[0][1].body).cardsV2[0].card;
    expect(card.header.subtitle).toBe('Local dev');
    const metrics = card.sections[0].widgets.map((widget: { decoratedText: { topLabel: string; text: string } }) => widget.decoratedText);
    expect(metrics[2]).toEqual({ topLabel: 'Build', text: number ? '#14 · Rerun #2' : '#14' });
    expect(metrics).toContainEqual(expect.objectContaining({
      topLabel: 'This attempt',
      text: '2 passed / 2 selected. Build totals above include retained results.',
    }));
  });

  it('explains failed report drift separately from selected-item counts', async () => {
    fetchMock.mockResolvedValue({ok: true});
    await service.sendIngestNotification('https://chat.googleapis.com/v1/spaces/example/messages?key=fake&token=fake', {
      projectId: 1, testRunId: 1, testRunName: 'Drift', executionId: 100, executionIndex: 1,
      executionStatus: 'failed', branch: null, githubWorkflowUrl: null,
      summary: {total: 1, executed: 0, byExecutionStatus: {not_executed: 1}},
      unmatchedTitleCount: 2, rerunNumber: 1, durationMs: 100,
      ingestDiagnostics: {driftedRefs: ['REF#0: index_mismatch'], unattributedResults: [
        {tcRefId: 'REF#0', title: null, status: 'failed', reason: 'index_mismatch'},
      ]},
    });
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    const widgets = payload.cardsV2[0].card.sections[0].widgets;
    expect(widgets).toContainEqual({decoratedText: expect.objectContaining({
      topLabel: 'Automation report drift', text: expect.stringContaining('1 unattributed result(s), including 1 failed/error'),
    })});
    expect(payload.cardsV2[0].card.header.title).toContain('failed');
  });

  it('posts a slim cardsV2 payload with pass rate, duration, and rerun context', async () => {
    fetchMock.mockResolvedValue({ ok: true });

    await service.sendIngestNotification('https://chat.googleapis.com/v1/spaces/x/messages?key=a&token=b', {
      projectId: 10,
      testRunId: 55,
      testRunName: 'Local dev',
      executionId: 100,
      executionIndex: 5,
      executionStatus: 'failed',
      branch: 'master',
      githubWorkflowUrl: 'https://github.example/run/1',
      summary: {
        total: 2000,
        executed: 1989,
        byExecutionStatus: { passed: 1964, failed: 23, error: 2, skipped: 11 },
      },
      unmatchedTitleCount: 0,
      rerunNumber: 2,
      durationMs: 47 * 60 * 1000 + 12 * 1000,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    const payload = JSON.parse(init.body);
    const card = payload.cardsV2[0].card;

    expect(card.header.title).toBe('❌ Test run failed — 25 failed');
    expect(card.header.subtitle).toBe('Local dev · master');
    const metrics = card.sections[0].widgets.map((widget: { decoratedText: { topLabel: string; text: string } }) => widget.decoratedText);
    expect(metrics[0]).toEqual({ topLabel: 'Pass rate', text: '98.7%' });
    expect(metrics[1]).toEqual({ topLabel: 'Duration', text: '47m 12s' });
    expect(metrics[2]).toEqual({ topLabel: 'Build', text: '#5 · Rerun #2' });
    expect(metrics[3].topLabel).toBe('Results');
    expect(metrics[3].text).toBe('Passed 1964 · Failed 23 · Errors 2');
    expect(metrics[4]).toEqual({ topLabel: 'Skipped / Not run', text: '11 test cases' });
    expect(card.sections[1].widgets[0].buttonList.buttons[0].text).toBe('View in Testsaurus');
  });
});
