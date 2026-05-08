import { DataSource } from 'typeorm';
import { Project } from '../projects/project.entity';
import { Folder } from '../folders/folder.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestCaseMetadata } from '../test-cases/test-case-metadata.entity';
import { Tag } from '../tags/tag.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRunArtifact } from '../test-runs/test-run-artifact.entity';
import { TestRunSnapshot } from '../test-runs/test-run-snapshot.entity';
import { User } from '../users/user.entity';
import { ProjectMember } from '../users/project-member.entity';
import { Role } from '../roles/role.entity';
import { GenerationProfile } from '../generation-profiles/generation-profile.entity';
import { KnowledgeDocument } from '../product-knowledge/knowledge-document.entity';
import { AiChatSession } from '../ai-chat/ai-chat-session.entity';
import { AiChatMessage } from '../ai-chat/ai-chat-message.entity';
import { AiChatFeedback } from '../ai-chat/ai-chat-feedback.entity';
import { AuditLog } from '../audit-log/audit-log.entity';
import { CucumberMigrationSkip } from '../cucumber-import/cucumber-migration-skip.entity';
import { PromptVersion } from '../prompt-templates/prompt-version.entity';
import { PromptBlock } from '../prompt-templates/prompt-block.entity';
import { ApiKey } from '../users/api-key.entity';
import { TestSuite } from '../test-suites/test-suite.entity';

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  username: process.env.DB_USERNAME ?? 'testsaurus_dev',
  password: process.env.DB_PASSWORD ?? 'testsaurus_dev',
  database: process.env.DB_NAME ?? 'testsaurus',
  entities: [
    Project,
    Folder,
    TestCase,
    TestCaseMetadata,
    Tag,
    TestRun,
    TestRunItem,
    TestRunArtifact,
    TestRunSnapshot,
    User,
    ProjectMember,
    Role,
    GenerationProfile,
    KnowledgeDocument,
    AiChatSession,
    AiChatMessage,
    AiChatFeedback,
    AuditLog,
    CucumberMigrationSkip,
    PromptVersion,
    PromptBlock,
    ApiKey,
    TestSuite,
  ],
  migrations: ['src/database/migrations/*.ts'],
  synchronize: false,
  migrationsRun: true,
  logging: false,
});
