import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TestRun } from '../test-execution/domain/test-run.entity';
import { TestRunExecution } from '../test-execution/domain/test-run-execution.entity';
import { TestRunIngest } from '../test-execution/domain/test-run-ingest.entity';
import { TestRunNotificationConfig } from '../test-execution/domain/test-run-notification-config.entity';
import { GoogleChatNotificationService } from './google-chat-notification.service';
import { ProjectGoogleChatNotifications } from '../test-execution/domain/project-google-chat-notifications';
import { TestRunNotificationService } from './test-run-notification.service';

const VALID_WEBHOOK =
  'https://chat.googleapis.com/v1/spaces/AAAAIGq4m5c/messages?key=abc123&token=xyz789';

describe('TestRunNotificationService', () => {
  let service: TestRunNotificationService;
  let configRepo: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let runRepo: { findOne: ReturnType<typeof vi.fn> };
  let executionRepo: { findOne: ReturnType<typeof vi.fn> };
  let ingestRepo: { count: ReturnType<typeof vi.fn> };
  let projectNotifications: {
    getWebhookContext: ReturnType<typeof vi.fn>;
  };
  let googleChat: {
    sendIngestNotification: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    configRepo = {
      findOne: vi.fn(),
      save: vi.fn(async (value) => value),
    };
    runRepo = { findOne: vi.fn() };
    executionRepo = { findOne: vi.fn() };
    ingestRepo = { count: vi.fn().mockResolvedValue(1) };
    projectNotifications = {
      getWebhookContext: vi.fn().mockResolvedValue({
        webhookConfigured: true,
        webhookSpaceHint: 'spaces/AAAAIGq4m5c',
        webhookUrl: VALID_WEBHOOK,
      }),
    };
    googleChat = {
      sendIngestNotification: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestRunNotificationService,
        { provide: getRepositoryToken(TestRunNotificationConfig), useValue: configRepo },
        { provide: getRepositoryToken(TestRun), useValue: runRepo },
        { provide: getRepositoryToken(TestRunExecution), useValue: executionRepo },
        { provide: getRepositoryToken(TestRunIngest), useValue: ingestRepo },
        { provide: ProjectGoogleChatNotifications, useValue: projectNotifications },
        { provide: GoogleChatNotificationService, useValue: googleChat },
      ],
    }).compile();

    service = module.get(TestRunNotificationService);
  });

  it('sends ingest notifications when the run is enabled and the project webhook exists', async () => {
    const config = {
      testRunId: 1,
      enabled: true,
      lastNotifiedAt: null,
      lastNotifiedExecutionId: null,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    configRepo.findOne.mockResolvedValue(config);
    runRepo.findOne.mockResolvedValue({ id: 1, projectId: 10, name: 'Nightly' });
    executionRepo.findOne.mockResolvedValue({
      id: 100,
      testRunId: 1,
      executionIndex: 2,
      status: 'failed',
      branch: 'main',
      githubWorkflowUrl: 'https://github.example/run/1',
      startedAt: new Date('2026-01-01T10:00:00Z'),
      finishedAt: new Date('2026-01-01T10:12:34Z'),
    });
    ingestRepo.count.mockResolvedValue(2);

    await service.notifyAfterIngest(1, 100, {
      total: 2,
      executed: 2,
      byExecutionStatus: { passed: 1, failed: 1 },
    }, 1, 754_000);

    expect(googleChat.sendIngestNotification).toHaveBeenCalledWith(
      VALID_WEBHOOK,
      expect.objectContaining({
        testRunName: 'Nightly',
        executionIndex: 2,
        rerunNumber: 2,
        durationMs: 754_000,
        unmatchedTitleCount: 1,
      }),
    );
    expect(configRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      lastNotifiedExecutionId: 100,
      lastError: null,
    }));
  });

  it('sends the supplied attempt duration when the execution span is much longer', async () => {
    configRepo.findOne.mockResolvedValue({
      testRunId: 1,
      enabled: true,
      lastNotifiedAt: null,
      lastNotifiedExecutionId: null,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    runRepo.findOne.mockResolvedValue({ id: 1, projectId: 10, name: 'Nightly' });
    executionRepo.findOne.mockResolvedValue({
      id: 100,
      testRunId: 1,
      executionIndex: 2,
      status: 'completed',
      branch: 'main',
      githubWorkflowUrl: null,
      startedAt: new Date('2026-01-01T10:00:00Z'),
      finishedAt: new Date('2026-01-02T10:05:00Z'),
    });

    await service.notifyAfterIngest(1, 100, {
      total: 1,
      executed: 1,
      byExecutionStatus: { passed: 1 },
    }, 0, 15 * 60 * 1000);

    expect(googleChat.sendIngestNotification).toHaveBeenCalledWith(
      VALID_WEBHOOK,
      expect.objectContaining({ durationMs: 15 * 60 * 1000 }),
    );
  });

  it('skips ingest notifications when the run is disabled', async () => {
    configRepo.findOne.mockResolvedValue({
      testRunId: 1,
      enabled: false,
      lastNotifiedAt: null,
      lastNotifiedExecutionId: null,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.notifyAfterIngest(1, 100, {
      total: 1,
      executed: 1,
      byExecutionStatus: { passed: 1 },
    }, 0, null);

    expect(googleChat.sendIngestNotification).not.toHaveBeenCalled();
  });

  it('records lastError but does not throw when Chat POST fails', async () => {
    const config = {
      testRunId: 1,
      enabled: true,
      lastNotifiedAt: null,
      lastNotifiedExecutionId: null,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    configRepo.findOne.mockResolvedValue(config);
    runRepo.findOne.mockResolvedValue({ id: 1, projectId: 10, name: 'Nightly' });
    executionRepo.findOne.mockResolvedValue({
      id: 100,
      testRunId: 1,
      executionIndex: 2,
      status: 'completed',
      branch: 'main',
      githubWorkflowUrl: null,
      startedAt: null,
      finishedAt: null,
    });
    googleChat.sendIngestNotification.mockRejectedValue(new Error('webhook failed'));

    await expect(service.notifyAfterIngest(1, 100, {
      total: 1,
      executed: 1,
      byExecutionStatus: { passed: 1 },
    }, 0, null)).resolves.toBeUndefined();

    expect(configRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      lastError: 'webhook failed',
    }));
  });
});
