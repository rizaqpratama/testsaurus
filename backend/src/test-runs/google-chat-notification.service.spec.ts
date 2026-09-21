import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { GoogleChatNotificationService } from './google-chat-notification.service';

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

  it('posts a cardsV2 payload to the webhook', async () => {
    fetchMock.mockResolvedValue({ ok: true });

    await service.sendIngestNotification('https://chat.googleapis.com/v1/spaces/x/messages?key=a&token=b', {
      projectId: 10,
      testRunId: 55,
      testRunName: 'Nightly',
      executionId: 100,
      executionIndex: 2,
      executionStatus: 'failed',
      trigger: 'scheduled',
      branch: 'main',
      repoOwner: 'ninja-van',
      repoName: 'qa-cs---py',
      workflowName: 'Run tests',
      githubWorkflowUrl: 'https://github.example/run/1',
      summary: {
        total: 2,
        executed: 2,
        byExecutionStatus: { passed: 1, failed: 1 },
      },
      unmatchedTitleCount: 0,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    const payload = JSON.parse(init.body);
    expect(payload.cardsV2[0].card.header.title).toContain('failed');
    expect(payload.cardsV2[0].card.sections[1].widgets[0].buttonList.buttons[0].text).toBe('View in Testsaurus');
  });
});
