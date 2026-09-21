import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';
import { TestRun } from './test-run.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunNotificationConfig } from './test-run-notification-config.entity';
import { GoogleChatNotificationService } from './google-chat-notification.service';
import { TestRunNotificationService } from './test-run-notification.service';

const VALID_WEBHOOK =
  'https://chat.googleapis.com/v1/spaces/AAAAIGq4m5c/messages?key=abc123&token=xyz789';

describe('TestRunNotificationService', () => {
  let service: TestRunNotificationService;
  let configQb: {
    where: ReturnType<typeof vi.fn>;
    addSelect: ReturnType<typeof vi.fn>;
    getOne: ReturnType<typeof vi.fn>;
  };
  let configRepo: {
    createQueryBuilder: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let runRepo: { findOne: ReturnType<typeof vi.fn> };
  let executionRepo: { findOne: ReturnType<typeof vi.fn> };
  let integrationCrypto: {
    assertReady: ReturnType<typeof vi.fn>;
    encrypt: ReturnType<typeof vi.fn>;
    decrypt: ReturnType<typeof vi.fn>;
  };
  let googleChat: {
    sendTestNotification: ReturnType<typeof vi.fn>;
    sendIngestNotification: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    configQb = {
      where: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      getOne: vi.fn(),
    };
    configRepo = {
      createQueryBuilder: vi.fn(() => configQb),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => value),
      delete: vi.fn(),
    };
    runRepo = { findOne: vi.fn() };
    executionRepo = { findOne: vi.fn() };
    integrationCrypto = {
      assertReady: vi.fn(),
      encrypt: vi.fn(() => 'v1:encrypted'),
      decrypt: vi.fn(() => VALID_WEBHOOK),
    };
    googleChat = {
      sendTestNotification: vi.fn().mockResolvedValue(undefined),
      sendIngestNotification: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestRunNotificationService,
        { provide: getRepositoryToken(TestRunNotificationConfig), useValue: configRepo },
        { provide: getRepositoryToken(TestRun), useValue: runRepo },
        { provide: getRepositoryToken(TestRunExecution), useValue: executionRepo },
        { provide: IntegrationCredentialsCryptoService, useValue: integrationCrypto },
        { provide: GoogleChatNotificationService, useValue: googleChat },
      ],
    }).compile();

    service = module.get(TestRunNotificationService);
  });

  it('upserts a notification config and never returns the webhook URL', async () => {
    runRepo.findOne.mockResolvedValue({ id: 1, name: 'Nightly', executionMode: 'automated' });
    configQb.getOne.mockResolvedValue(null);

    const result = await service.upsert(1, { enabled: true, webhookUrl: VALID_WEBHOOK });

    expect(integrationCrypto.encrypt).toHaveBeenCalledWith('google_chat', VALID_WEBHOOK);
    expect(result.webhookConfigured).toBe(true);
    expect(result.webhookSpaceHint).toBe('spaces/AAAAIGq4m5c');
    expect(result).not.toHaveProperty('webhookUrl');
  });

  it('rejects enabling notifications without a webhook', async () => {
    runRepo.findOne.mockResolvedValue({ id: 1, name: 'Nightly', executionMode: 'automated' });
    configQb.getOne.mockResolvedValue(null);

    await expect(service.upsert(1, { enabled: true })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns 400 with a clear message for an invalid webhook URL', async () => {
    runRepo.findOne.mockResolvedValue({ id: 1, name: 'Nightly', executionMode: 'automated' });
    configQb.getOne.mockResolvedValue(null);

    await expect(
      service.upsert(1, { enabled: true, webhookUrl: 'https://example.com/not-chat' }),
    ).rejects.toThrow('Use a Google Chat Incoming Webhook URL');
  });

  it('throws NotFound when no config exists', async () => {
    configQb.getOne.mockResolvedValue(null);
    await expect(service.get(1)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sends ingest notifications when enabled', async () => {
    const config = {
      testRunId: 1,
      channel: 'google_chat',
      enabled: true,
      webhookUrl: 'v1:encrypted',
      lastNotifiedAt: null,
      lastNotifiedExecutionId: null,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    configQb.getOne.mockResolvedValue(config);
    runRepo.findOne.mockResolvedValue({ id: 1, projectId: 10, name: 'Nightly' });
    executionRepo.findOne.mockResolvedValue({
      id: 100,
      testRunId: 1,
      executionIndex: 2,
      status: 'failed',
      trigger: 'scheduled',
      branch: 'main',
      githubRepoOwner: 'ninja-van',
      githubRepoName: 'qa-cs---py',
      workflowName: 'Run tests',
      githubWorkflowUrl: 'https://github.example/run/1',
    });

    await service.notifyAfterIngest(1, 100, {
      total: 2,
      executed: 2,
      byExecutionStatus: { passed: 1, failed: 1 },
    }, 1);

    expect(googleChat.sendIngestNotification).toHaveBeenCalledWith(
      VALID_WEBHOOK,
      expect.objectContaining({
        testRunName: 'Nightly',
        executionIndex: 2,
        unmatchedTitleCount: 1,
      }),
    );
    expect(configRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      lastNotifiedExecutionId: 100,
      lastError: null,
    }));
  });

  it('skips ingest notifications when the execution was already notified', async () => {
    configQb.getOne.mockResolvedValue({
      testRunId: 1,
      channel: 'google_chat',
      enabled: true,
      webhookUrl: 'v1:encrypted',
      lastNotifiedAt: new Date(),
      lastNotifiedExecutionId: 100,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.notifyAfterIngest(1, 100, {
      total: 1,
      executed: 1,
      byExecutionStatus: { passed: 1 },
    }, 0);

    expect(googleChat.sendIngestNotification).not.toHaveBeenCalled();
    expect(configRepo.save).not.toHaveBeenCalled();
  });

  it('records lastError but does not throw when Chat POST fails', async () => {
    const config = {
      testRunId: 1,
      channel: 'google_chat',
      enabled: true,
      webhookUrl: 'v1:encrypted',
      lastNotifiedAt: null,
      lastNotifiedExecutionId: null,
      lastError: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    configQb.getOne.mockResolvedValue(config);
    runRepo.findOne.mockResolvedValue({ id: 1, projectId: 10, name: 'Nightly' });
    executionRepo.findOne.mockResolvedValue({
      id: 100,
      testRunId: 1,
      executionIndex: 2,
      status: 'completed',
      trigger: 'github',
      branch: 'main',
      githubRepoOwner: 'ninja-van',
      githubRepoName: 'qa-cs---py',
      workflowName: 'Run tests',
      githubWorkflowUrl: null,
    });
    googleChat.sendIngestNotification.mockRejectedValue(new Error('webhook failed'));

    await expect(service.notifyAfterIngest(1, 100, {
      total: 1,
      executed: 1,
      byExecutionStatus: { passed: 1 },
    }, 0)).resolves.toBeUndefined();

    expect(configRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      lastError: 'webhook failed',
    }));
  });
});
