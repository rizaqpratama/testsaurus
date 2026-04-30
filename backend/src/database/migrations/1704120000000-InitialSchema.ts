import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1704120000000 implements MigrationInterface {
  name = 'InitialSchema1704120000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Projects
    await queryRunner.query(`
      CREATE TABLE "projects" (
        "id" SERIAL PRIMARY KEY,
        "name" character varying NOT NULL,
        "description" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    // Folders
    await queryRunner.query(`
      CREATE TABLE "folders" (
        "id" SERIAL PRIMARY KEY,
        "name" character varying NOT NULL,
        "description" text,
        "background" text,
        "projectId" integer NOT NULL,
        "parentId" integer,
        "position" integer NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_folders_projectId" ON "folders" ("projectId")`);
    await queryRunner.query(`CREATE INDEX "IDX_folders_parentId" ON "folders" ("parentId")`);

    // Tags
    await queryRunner.query(`
      CREATE TABLE "tags" (
        "id" SERIAL PRIMARY KEY,
        "name" character varying NOT NULL,
        "projectId" integer NOT NULL,
        "color" character varying DEFAULT '#6b7280',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_tags_projectId" ON "tags" ("projectId")`);

    // Test Cases
    await queryRunner.query(`
      CREATE TABLE "test_cases" (
        "id" SERIAL PRIMARY KEY,
        "refId" character varying,
        "title" character varying NOT NULL,
        "content" text,
        "status" character varying NOT NULL DEFAULT 'draft',
        "priority" character varying NOT NULL DEFAULT 'medium',
        "isEmbedded" boolean NOT NULL DEFAULT false,
        "folderId" integer,
        "projectId" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_test_cases_projectId" ON "test_cases" ("projectId")`);
    await queryRunner.query(`CREATE INDEX "IDX_test_cases_folderId" ON "test_cases" ("folderId")`);

    // Test Case Metadata
    await queryRunner.query(`
      CREATE TABLE "test_case_metadata" (
        "id" SERIAL PRIMARY KEY,
        "testCaseId" integer NOT NULL,
        "key" character varying NOT NULL,
        "value" text,
        UNIQUE ("testCaseId", "key")
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_test_case_metadata_testCaseId" ON "test_case_metadata" ("testCaseId")`);

    // Test Runs
    await queryRunner.query(`
      CREATE TABLE "test_runs" (
        "id" SERIAL PRIMARY KEY,
        "name" character varying NOT NULL,
        "description" text,
        "status" character varying NOT NULL DEFAULT 'not_started',
        "projectId" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_test_runs_projectId" ON "test_runs" ("projectId")`);

    // Test Run Items
    await queryRunner.query(`
      CREATE TABLE "test_run_items" (
        "id" SERIAL PRIMARY KEY,
        "testRunId" integer NOT NULL,
        "testCaseId" integer NOT NULL,
        "executionStatus" character varying,
        "assignedTo" character varying,
        "notes" text,
        "stepStatuses" jsonb,
        "jiraTicketId" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_test_run_items_testRunId" ON "test_run_items" ("testRunId")`);
    await queryRunner.query(`CREATE INDEX "IDX_test_run_items_testCaseId" ON "test_run_items" ("testCaseId")`);

    // Test Run Artifacts
    await queryRunner.query(`
      CREATE TABLE "test_run_artifacts" (
        "id" SERIAL PRIMARY KEY,
        "testRunItemId" integer NOT NULL,
        "fileName" character varying NOT NULL,
        "fileUrl" character varying NOT NULL,
        "fileSize" bigint,
        "mimeType" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_test_run_artifacts_testRunItemId" ON "test_run_artifacts" ("testRunItemId")`);

    // Users
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" SERIAL PRIMARY KEY,
        "auth0Sub" character varying NOT NULL UNIQUE,
        "email" character varying NOT NULL,
        "name" character varying NOT NULL,
        "picture" character varying,
        "isSuperAdmin" boolean NOT NULL DEFAULT false,
        "jiraToken" text,
        "jiraBaseUrl" character varying,
        "confluenceToken" text,
        "confluenceBaseUrl" character varying,
        "confluenceEmail" character varying,
        "cucumberAccessToken" text,
        "cucumberClientId" character varying,
        "cucumberUid" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    // Project Members
    await queryRunner.query(`
      CREATE TABLE "project_members" (
        "id" SERIAL PRIMARY KEY,
        "projectId" integer NOT NULL,
        "userId" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_project_members_projectId" ON "project_members" ("projectId")`);
    await queryRunner.query(`CREATE INDEX "IDX_project_members_userId" ON "project_members" ("userId")`);

    // Roles
    await queryRunner.query(`
      CREATE TABLE "roles" (
        "id" SERIAL PRIMARY KEY,
        "name" character varying NOT NULL,
        "description" text,
        "scopes" text NOT NULL DEFAULT '{}',
        "isSystem" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    // Project Member Roles (join table)
    await queryRunner.query(`
      CREATE TABLE "project_member_roles" (
        "projectMemberId" integer NOT NULL,
        "roleId" integer NOT NULL,
        PRIMARY KEY ("projectMemberId", "roleId")
      )
    `);

    // Generation Profiles
    await queryRunner.query(`
      CREATE TABLE "generation_profiles" (
        "id" SERIAL PRIMARY KEY,
        "name" character varying NOT NULL,
        "model" character varying NOT NULL DEFAULT 'gemini-3-flash-preview',
        "temperature" double precision NOT NULL DEFAULT 0.7,
        "maxTokens" integer NOT NULL DEFAULT 8192,
        "projectId" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_generation_profiles_projectId" ON "generation_profiles" ("projectId")`);

    // Knowledge Documents
    await queryRunner.query(`
      CREATE TABLE "knowledge_documents" (
        "id" SERIAL PRIMARY KEY,
        "title" character varying NOT NULL,
        "content" text,
        "sourceUrl" character varying,
        "projectId" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_knowledge_documents_projectId" ON "knowledge_documents" ("projectId")`);

    // AI Chat Sessions
    await queryRunner.query(`
      CREATE TABLE "ai_chat_sessions" (
        "id" SERIAL PRIMARY KEY,
        "projectId" integer NOT NULL,
        "userId" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_ai_chat_sessions_projectId" ON "ai_chat_sessions" ("projectId")`);
    await queryRunner.query(`CREATE INDEX "IDX_ai_chat_sessions_userId" ON "ai_chat_sessions" ("userId")`);

    // AI Chat Messages
    await queryRunner.query(`
      CREATE TABLE "ai_chat_messages" (
        "id" SERIAL PRIMARY KEY,
        "sessionId" integer NOT NULL,
        "role" character varying NOT NULL,
        "content" text NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_ai_chat_messages_sessionId" ON "ai_chat_messages" ("sessionId")`);

    // AI Chat Feedback
    await queryRunner.query(`
      CREATE TABLE "ai_chat_feedback" (
        "id" SERIAL PRIMARY KEY,
        "messageId" integer NOT NULL,
        "rating" character varying,
        "comment" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_ai_chat_feedback_messageId" ON "ai_chat_feedback" ("messageId")`);

    // Audit Log
    await queryRunner.query(`
      CREATE TABLE "audit_log" (
        "id" SERIAL PRIMARY KEY,
        "userId" integer,
        "action" character varying NOT NULL,
        "entityType" character varying NOT NULL,
        "entityId" integer,
        "changes" jsonb,
        "ipAddress" character varying,
        "userAgent" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_audit_log_userId" ON "audit_log" ("userId")`);
    await queryRunner.query(`CREATE INDEX "IDX_audit_log_entity" ON "audit_log" ("entityType", "entityId")`);

    // Cucumber Migration Skip
    await queryRunner.query(`
      CREATE TABLE "cucumber_migration_skip" (
        "id" SERIAL PRIMARY KEY,
        "projectId" integer NOT NULL,
        "cucumberProjectId" character varying NOT NULL,
        "entityType" character varying NOT NULL,
        "entityId" character varying NOT NULL,
        "reason" text,
        "actorId" integer,
        "actorSub" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_cucumber_migration_skip_projectId" ON "cucumber_migration_skip" ("projectId")`);

    // Prompt Versions
    await queryRunner.query(`
      CREATE TABLE "prompt_versions" (
        "id" SERIAL PRIMARY KEY,
        "label" character varying NOT NULL,
        "isActive" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    // Prompt Blocks
    await queryRunner.query(`
      CREATE TABLE "prompt_blocks" (
        "id" SERIAL PRIMARY KEY,
        "versionId" integer NOT NULL,
        "key" character varying NOT NULL,
        "content" text NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_prompt_blocks_versionId" ON "prompt_blocks" ("versionId")`);

    // API Keys
    await queryRunner.query(`
      CREATE TABLE "api_keys" (
        "id" SERIAL PRIMARY KEY,
        "userId" integer NOT NULL,
        "name" character varying NOT NULL,
        "keyPrefix" character varying NOT NULL,
        "keyHash" text NOT NULL,
        "scopes" text NOT NULL DEFAULT '{}',
        "projectIds" text,
        "expiresAt" TIMESTAMP,
        "lastUsedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_api_keys_userId" ON "api_keys" ("userId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "api_keys"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "prompt_blocks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "prompt_versions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "cucumber_migration_skip"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "audit_log"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_chat_feedback"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_chat_messages"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_chat_sessions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "knowledge_documents"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "generation_profiles"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "project_member_roles"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "roles"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "project_members"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_run_artifacts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_run_items"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_case_metadata"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "test_cases"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "tags"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "folders"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "projects"`);
  }
}
