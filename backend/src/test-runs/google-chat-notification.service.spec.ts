import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  buildNotificationSubtitle,
  formatNotificationDuration,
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

  it('formats pass rate from executed cases', () => {
    expect(formatNotificationPassRate({
      total: 2000,
      executed: 1989,
      byExecutionStatus: { passed: 1964, failed: 23, error: 2 },
    })).toBe('98.7%');
  });

  it('omits zero result counts', () => {
    expect(formatNotificationResults({
      total: 4,
      executed: 2,
      byExecutionStatus: { passed: 1, failed: 1, skipped: 2 },
    })).toBe('Passed 1 · Failed 1 · Skipped 2');
  });

  it('uses the persisted attempt number rather than ingest count for failed-only retries', () => {
    expect(buildNotificationSubtitle({
      projectId: 1, testRunId: 1, testRunName: 'Local dev', executionId: 100, executionIndex: 5,
      executionStatus: 'completed', branch: 'master', githubWorkflowUrl: null,
      summary: { total: 50, executed: 50, byExecutionStatus: { passed: 50 } },
      unmatchedTitleCount: 0, rerunNumber: 2, durationMs: 1000,
      attempt: { number: 1, selectedCount: 20, passedCount: 20 },
    })).toBe('Local dev · Execution #5 · Rerun #1 · master');
  });

  it('builds subtitle with execution and rerun labels', () => {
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
    })).toBe('Local dev · Execution #5 · Rerun #2 · master');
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
    expect(card.header.subtitle).toBe('Local dev · Execution #5 · Rerun #2 · master');
    const metrics = card.sections[0].widgets.map((widget: { decoratedText: { topLabel: string; text: string } }) => widget.decoratedText);
    expect(metrics[0]).toEqual({ topLabel: 'Pass rate', text: '98.7%' });
    expect(metrics[1]).toEqual({ topLabel: 'Duration', text: '47m 12s' });
    expect(metrics[2].topLabel).toBe('Results');
    expect(metrics[2].text).toBe('Passed 1964 · Failed 23 · Errors 2 · Skipped 11');
    expect(card.sections[1].widgets[0].buttonList.buttons[0].text).toBe('View in Testsaurus');
  });
});
