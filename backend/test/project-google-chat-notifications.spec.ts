import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { GoogleChatCredentialsFacade } from '../src/identity/public/google-chat-credentials.facade';
import { ExecutionCatalogFacade } from '../src/test-management/public/execution-catalog.facade';
import { GoogleChatNotificationService } from '../src/test-runs/google-chat-notification.service';
import { ProjectGoogleChatNotificationSettings } from '../src/test-execution/domain/project-google-chat-notification-settings.entity';
import { ProjectGoogleChatNotifications } from '../src/test-execution/domain/project-google-chat-notifications';
import { ReplaceProjectGoogleChatTestRunsUseCase } from '../src/test-execution/features/replace-project-google-chat-test-runs/replace-project-google-chat-test-runs.use-case';
import { SendProjectGoogleChatTestMessageUseCase } from '../src/test-execution/features/send-project-google-chat-test-message/send-project-google-chat-test-message.use-case';
import { UpsertProjectGoogleChatWebhookUseCase } from '../src/test-execution/features/upsert-project-google-chat-webhook/upsert-project-google-chat-webhook.use-case';
import { TestRunNotificationConfig } from '../src/test-execution/domain/test-run-notification-config.entity';
import { TestRun } from '../src/test-execution/domain/test-run.entity';

const VALID_WEBHOOK =
  'https://chat.googleapis.com/v1/spaces/AAAAIGq4m5c/messages?key=abc123&token=xyz789';

describe('Project Google Chat notification settings', () => {
  let upsertWebhook: UpsertProjectGoogleChatWebhookUseCase;
  let sendTest: SendProjectGoogleChatTestMessageUseCase;
  let replaceTestRuns: ReplaceProjectGoogleChatTestRunsUseCase;
  let settingsQb: {
    where: ReturnType<typeof vi.fn>;
    addSelect: ReturnType<typeof vi.fn>;
    getOne: ReturnType<typeof vi.fn>;
  };
  let settingsRepo: {
    createQueryBuilder: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let runRepo: {
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let runQb: {
    innerJoin: ReturnType<typeof vi.fn>;
    where: ReturnType<typeof vi.fn>;
    andWhere: ReturnType<typeof vi.fn>;
    orderBy: ReturnType<typeof vi.fn>;
    getMany: ReturnType<typeof vi.fn>;
  };
  let projectRepo: { findOne: ReturnType<typeof vi.fn> };
  let integrationCrypto: {
    assertReady: ReturnType<typeof vi.fn>;
    encrypt: ReturnType<typeof vi.fn>;
    decrypt: ReturnType<typeof vi.fn>;
  };
  let googleChat: { sendTestNotification: ReturnType<typeof vi.fn> };
  let transaction: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    settingsQb = {
      where: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      getOne: vi.fn(),
    };
    settingsRepo = {
      createQueryBuilder: vi.fn(() => settingsQb),
      create: vi.fn((value) => value),
      save: vi.fn(async (value) => value),
    };
    runQb = {
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      getMany: vi.fn().mockResolvedValue([]),
    };
    runRepo = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(() => runQb),
    };
    projectRepo = { findOne: vi.fn().mockResolvedValue({ id: 10, name: 'QA Project' }) };
    integrationCrypto = {
      assertReady: vi.fn(),
      encrypt: vi.fn(() => 'v1:encrypted'),
      decrypt: vi.fn(() => VALID_WEBHOOK),
    };
    googleChat = { sendTestNotification: vi.fn().mockResolvedValue(undefined) };
    transaction = vi.fn(async (callback) => callback({
      getRepository: (entity: unknown) => {
        if (entity === TestRun) {
          return {
            find: vi.fn().mockResolvedValue([{ id: 1, projectId: 10, executionMode: 'automated' }]),
          };
        }
        if (entity === TestRunNotificationConfig) {
          return {
            findOne: vi.fn().mockResolvedValue(null),
            save: vi.fn(async (value) => value),
            create: vi.fn((value) => value),
          };
        }
        throw new Error('Unexpected repository');
      },
    }));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectGoogleChatNotifications,
        UpsertProjectGoogleChatWebhookUseCase,
        SendProjectGoogleChatTestMessageUseCase,
        ReplaceProjectGoogleChatTestRunsUseCase,
        { provide: getRepositoryToken(ProjectGoogleChatNotificationSettings), useValue: settingsRepo },
        { provide: getRepositoryToken(TestRunNotificationConfig), useValue: { createQueryBuilder: vi.fn() } },
        { provide: getRepositoryToken(TestRun), useValue: runRepo },
        { provide: ExecutionCatalogFacade, useValue: { projectLabel: (id: number) => (projectRepo.findOne as any)({ where: { id } }) } },
        { provide: DataSource, useValue: { transaction } },
        { provide: GoogleChatCredentialsFacade, useValue: new GoogleChatCredentialsFacade(integrationCrypto as any) },
        { provide: GoogleChatNotificationService, useValue: googleChat },
      ],
    }).compile();

    upsertWebhook = module.get(UpsertProjectGoogleChatWebhookUseCase);
    sendTest = module.get(SendProjectGoogleChatTestMessageUseCase);
    replaceTestRuns = module.get(ReplaceProjectGoogleChatTestRunsUseCase);
  });

  it('saves a webhook and never returns the raw URL', async () => {
    settingsQb.getOne.mockResolvedValue(null);
    runQb.getMany.mockResolvedValue([]);

    const result = await upsertWebhook.execute({ projectId: 10, webhookUrl: VALID_WEBHOOK });

    expect(integrationCrypto.encrypt).toHaveBeenCalledWith('google_chat', VALID_WEBHOOK);
    expect(result.webhookConfigured).toBe(true);
    expect(result.webhookSpaceHint).toBe('spaces/AAAAIGq4m5c');
    expect(result.enabledTestRunIds).toEqual([]);
  });

  it('rejects invalid webhook URLs', async () => {
    await expect(upsertWebhook.execute({ projectId: 10, webhookUrl: 'https://example.com/not-chat' }))
      .rejects.toThrow('Google Chat');
  });

  it('requires a configured webhook before sending a test message', async () => {
    settingsQb.getOne.mockResolvedValue(null);
    await expect(sendTest.execute({ projectId: 10 })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects selecting runs from another project', async () => {
    transaction.mockImplementation(async (callback) => callback({
      getRepository: (entity: unknown) => {
        if (entity === TestRun) {
          return {
            find: vi.fn().mockResolvedValue([{ id: 1, projectId: 99, executionMode: 'automated' }]),
          };
        }
        return {};
      },
    }));

    await expect(replaceTestRuns.execute({ projectId: 10, testRunIds: [1] })).rejects.toBeInstanceOf(BadRequestException);
  });
});
