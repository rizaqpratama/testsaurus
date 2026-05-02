import { MigrationInterface, QueryRunner } from "typeorm";

export class InitialSchema1775836812777 implements MigrationInterface {
    name = 'InitialSchema1775836812777'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "test_case_metadata" ("id" SERIAL NOT NULL, "testCaseId" integer NOT NULL, "key" character varying NOT NULL, "value" text NOT NULL, CONSTRAINT "UQ_c42a69fbd0e84c81fcf8675b835" UNIQUE ("testCaseId", "key"), CONSTRAINT "PK_8ba65701c6a18bfe8bcad921391" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "tags" ("id" SERIAL NOT NULL, "name" character varying NOT NULL, "projectId" integer NOT NULL, "color" character varying NOT NULL DEFAULT '#94a3b8', CONSTRAINT "PK_e7dc17249a1148a1970748eda99" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "test_cases" ("id" SERIAL NOT NULL, "refId" character varying, "title" character varying NOT NULL, "content" text NOT NULL DEFAULT '', "folderId" integer, "projectId" integer NOT NULL, "status" character varying NOT NULL DEFAULT 'draft', "priority" character varying NOT NULL DEFAULT 'medium', "isEmbedded" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_6e440f45843b37fa15a8e809667" UNIQUE ("refId"), CONSTRAINT "PK_39eb2dc90c54d7a036b015f05c4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "folders" ("id" SERIAL NOT NULL, "name" character varying NOT NULL, "description" text, "background" text, "projectId" integer NOT NULL, "parentId" integer, "position" integer NOT NULL DEFAULT '0', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_8578bd31b0e7f6d6c2480dbbca8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "projects" ("id" SERIAL NOT NULL, "name" character varying NOT NULL, "slug" character varying NOT NULL, "description" text, "color" character varying NOT NULL DEFAULT '#6366f1', "tcPrefix" character varying(10), "nextRefNumber" integer NOT NULL DEFAULT '0', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_2187088ab5ef2a918473cb99007" UNIQUE ("name"), CONSTRAINT "UQ_96e045ab8b0271e5f5a91eae1ee" UNIQUE ("slug"), CONSTRAINT "UQ_6d283de931d814a51aebcd21a2b" UNIQUE ("tcPrefix"), CONSTRAINT "PK_6271df0a7aed1d6c0691ce6ac50" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "test_run_artifacts" ("id" SERIAL NOT NULL, "testRunItemId" integer NOT NULL, "originalName" character varying NOT NULL, "storedName" character varying NOT NULL, "mimeType" character varying NOT NULL, "size" integer NOT NULL, "stepIndex" integer, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_440105b32135069a7c7dad83c17" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "test_run_items" ("id" SERIAL NOT NULL, "testRunId" integer NOT NULL, "testCaseId" integer NOT NULL, "executionStatus" character varying NOT NULL DEFAULT 'not_executed', "assignedTo" character varying, "notes" text, "stepStatuses" text, "jiraTicketId" character varying, "jiraCommentId" character varying, "jiraPostedAt" TIMESTAMP, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_5d2a24d659fcb6f67cbe1cb6c96" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "test_runs" ("id" SERIAL NOT NULL, "name" character varying NOT NULL, "description" text, "status" character varying NOT NULL DEFAULT 'not_started', "projectId" integer NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ec4eca50c7ddfbd0dcf89b46dc6" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "roles" ("id" SERIAL NOT NULL, "name" character varying NOT NULL, "description" character varying, "scopes" text, "isSystem" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_648e3f5447f725579d7d4ffdfb7" UNIQUE ("name"), CONSTRAINT "PK_c1433d71a4838793a49dcad46ab" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "project_members" ("id" SERIAL NOT NULL, "projectId" integer NOT NULL, "userId" integer NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_326b2a901eb18ac24eabc9b0581" UNIQUE ("projectId", "userId"), CONSTRAINT "PK_0b2f46f804be4aea9234c78bcc9" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "users" ("id" SERIAL NOT NULL, "auth0Sub" character varying NOT NULL, "email" character varying NOT NULL, "name" character varying NOT NULL, "picture" character varying, "isSuperAdmin" boolean NOT NULL DEFAULT false, "jiraToken" text, "jiraBaseUrl" character varying, "confluenceToken" text, "confluenceBaseUrl" character varying, "confluenceEmail" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_59cd043c4d4736d4038f8423985" UNIQUE ("auth0Sub"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "generation_profiles" ("id" SERIAL NOT NULL, "projectId" integer NOT NULL, "name" character varying NOT NULL, "description" text, "content" text NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_1dd029449c4d4fe72d9bfe9d3d6" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "knowledge_documents" ("id" SERIAL NOT NULL, "projectId" integer NOT NULL, "name" character varying NOT NULL, "description" text, "sourceType" character varying(20) NOT NULL, "sourceUrl" text, "storedFileKey" text, "contentLength" integer NOT NULL DEFAULT '0', "chunkCount" integer NOT NULL DEFAULT '0', "indexedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_402a3c43fb263aa5289670e4e21" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "ai_chat_messages" ("id" SERIAL NOT NULL, "sessionId" integer NOT NULL, "role" character varying(20) NOT NULL, "content" text NOT NULL, "references" jsonb, "knowledgeReferences" jsonb, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_68e330d1b2a3c5368bf6d2f67cb" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "ai_chat_sessions" ("id" SERIAL NOT NULL, "projectId" integer NOT NULL, "userId" integer NOT NULL, "title" character varying(200), "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_b4f4844c31ab277de498502d1cd" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "ai_chat_feedback" ("id" SERIAL NOT NULL, "messageId" integer, "sessionId" integer NOT NULL, "projectId" integer NOT NULL, "userId" integer NOT NULL, "rating" character varying(20) NOT NULL, "payload" jsonb, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_e8afb8c10098b5ef21474fead8a" UNIQUE ("messageId"), CONSTRAINT "PK_22d87c38427b45f51c2511e3998" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "audit_logs" ("id" SERIAL NOT NULL, "entityType" character varying NOT NULL, "entityId" integer NOT NULL, "projectId" integer NOT NULL, "action" character varying NOT NULL, "actorId" integer, "actorSub" character varying(512), "diff" jsonb NOT NULL DEFAULT '{}', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "cucumber_migration_skips" ("id" SERIAL NOT NULL, "projectId" integer NOT NULL, "cucumberProjectId" character varying(255) NOT NULL, "entityType" character varying(32) NOT NULL, "entityId" character varying(255) NOT NULL, "reason" text, "actorId" integer, "actorSub" character varying(512), "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_27f2475ae24e81c92702cbaffd4" UNIQUE ("projectId", "cucumberProjectId", "entityType", "entityId"), CONSTRAINT "PK_fe06fd516a6b0ed976dccf8568d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "test_case_tags" ("testCaseId" integer NOT NULL, "tagId" integer NOT NULL, CONSTRAINT "PK_1bf6d4b9e7973cdea814323426d" PRIMARY KEY ("testCaseId", "tagId"))`);
        await queryRunner.query(`CREATE INDEX "IDX_4b6db3d6084b125c0ddc3501bc" ON "test_case_tags" ("testCaseId") `);
        await queryRunner.query(`CREATE INDEX "IDX_a534a3f76799bb258688546cd8" ON "test_case_tags" ("tagId") `);
        await queryRunner.query(`CREATE TABLE "project_member_roles" ("projectMemberId" integer NOT NULL, "roleId" integer NOT NULL, CONSTRAINT "PK_59a6ca95a8893eb72ff9c710c51" PRIMARY KEY ("projectMemberId", "roleId"))`);
        await queryRunner.query(`CREATE INDEX "IDX_b4742c03c3990426ad95e6b512" ON "project_member_roles" ("projectMemberId") `);
        await queryRunner.query(`CREATE INDEX "IDX_86b75b76bfb61b7e689d6b075c" ON "project_member_roles" ("roleId") `);
        await queryRunner.query(`ALTER TABLE "test_case_metadata" ADD CONSTRAINT "FK_0809a423e2a215d3f2d5761d9b8" FOREIGN KEY ("testCaseId") REFERENCES "test_cases"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "tags" ADD CONSTRAINT "FK_e37a525db372a3ba78cea0f6dd6" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "test_cases" ADD CONSTRAINT "FK_58fddb03c2e6af72f7e2762d272" FOREIGN KEY ("folderId") REFERENCES "folders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "test_cases" ADD CONSTRAINT "FK_2448fcc690598b20d52fb7180f6" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "folders" ADD CONSTRAINT "FK_a688a25f764b042e4a044a2ae70" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "folders" ADD CONSTRAINT "FK_1be2fce400dcc657602d336f23f" FOREIGN KEY ("parentId") REFERENCES "folders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "test_run_artifacts" ADD CONSTRAINT "FK_682f00dabd5cc8235a43ebefbfd" FOREIGN KEY ("testRunItemId") REFERENCES "test_run_items"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "test_run_items" ADD CONSTRAINT "FK_6e9307356248f73651a36d02026" FOREIGN KEY ("testRunId") REFERENCES "test_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "test_run_items" ADD CONSTRAINT "FK_d92457593ea839f49851fbc0ce1" FOREIGN KEY ("testCaseId") REFERENCES "test_cases"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "test_runs" ADD CONSTRAINT "FK_5e2fd0deadf511c890ab9b5ed5b" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_members" ADD CONSTRAINT "FK_08d1346ff91abba68e5a637cfdb" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "generation_profiles" ADD CONSTRAINT "FK_69249cb501ea178cf04f538b755" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "knowledge_documents" ADD CONSTRAINT "FK_10fd20e35c51fb8c9d398d0bba8" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "ai_chat_messages" ADD CONSTRAINT "FK_c21b53eccf0eb35723bb10f549e" FOREIGN KEY ("sessionId") REFERENCES "ai_chat_sessions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "ai_chat_sessions" ADD CONSTRAINT "FK_09d420f04a4d7a8a1f4cc982aa5" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "ai_chat_sessions" ADD CONSTRAINT "FK_2d02a651fbefaa506d31dba328f" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "ai_chat_feedback" ADD CONSTRAINT "FK_e8afb8c10098b5ef21474fead8a" FOREIGN KEY ("messageId") REFERENCES "ai_chat_messages"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_2dc33f7f3c22e2e7badafca1d12" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "cucumber_migration_skips" ADD CONSTRAINT "FK_e0bbd27a50df2ac76065c79d134" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "cucumber_migration_skips" ADD CONSTRAINT "FK_a6503157524a524b8b7087fd417" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "test_case_tags" ADD CONSTRAINT "FK_4b6db3d6084b125c0ddc3501bc7" FOREIGN KEY ("testCaseId") REFERENCES "test_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE`);
        await queryRunner.query(`ALTER TABLE "test_case_tags" ADD CONSTRAINT "FK_a534a3f76799bb258688546cd85" FOREIGN KEY ("tagId") REFERENCES "tags"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "project_member_roles" ADD CONSTRAINT "FK_b4742c03c3990426ad95e6b5122" FOREIGN KEY ("projectMemberId") REFERENCES "project_members"("id") ON DELETE CASCADE ON UPDATE CASCADE`);
        await queryRunner.query(`ALTER TABLE "project_member_roles" ADD CONSTRAINT "FK_86b75b76bfb61b7e689d6b075cb" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "project_member_roles" DROP CONSTRAINT "FK_86b75b76bfb61b7e689d6b075cb"`);
        await queryRunner.query(`ALTER TABLE "project_member_roles" DROP CONSTRAINT "FK_b4742c03c3990426ad95e6b5122"`);
        await queryRunner.query(`ALTER TABLE "test_case_tags" DROP CONSTRAINT "FK_a534a3f76799bb258688546cd85"`);
        await queryRunner.query(`ALTER TABLE "test_case_tags" DROP CONSTRAINT "FK_4b6db3d6084b125c0ddc3501bc7"`);
        await queryRunner.query(`ALTER TABLE "cucumber_migration_skips" DROP CONSTRAINT "FK_a6503157524a524b8b7087fd417"`);
        await queryRunner.query(`ALTER TABLE "cucumber_migration_skips" DROP CONSTRAINT "FK_e0bbd27a50df2ac76065c79d134"`);
        await queryRunner.query(`ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_2dc33f7f3c22e2e7badafca1d12"`);
        await queryRunner.query(`ALTER TABLE "ai_chat_feedback" DROP CONSTRAINT "FK_e8afb8c10098b5ef21474fead8a"`);
        await queryRunner.query(`ALTER TABLE "ai_chat_sessions" DROP CONSTRAINT "FK_2d02a651fbefaa506d31dba328f"`);
        await queryRunner.query(`ALTER TABLE "ai_chat_sessions" DROP CONSTRAINT "FK_09d420f04a4d7a8a1f4cc982aa5"`);
        await queryRunner.query(`ALTER TABLE "ai_chat_messages" DROP CONSTRAINT "FK_c21b53eccf0eb35723bb10f549e"`);
        await queryRunner.query(`ALTER TABLE "knowledge_documents" DROP CONSTRAINT "FK_10fd20e35c51fb8c9d398d0bba8"`);
        await queryRunner.query(`ALTER TABLE "generation_profiles" DROP CONSTRAINT "FK_69249cb501ea178cf04f538b755"`);
        await queryRunner.query(`ALTER TABLE "project_members" DROP CONSTRAINT "FK_08d1346ff91abba68e5a637cfdb"`);
        await queryRunner.query(`ALTER TABLE "test_runs" DROP CONSTRAINT "FK_5e2fd0deadf511c890ab9b5ed5b"`);
        await queryRunner.query(`ALTER TABLE "test_run_items" DROP CONSTRAINT "FK_d92457593ea839f49851fbc0ce1"`);
        await queryRunner.query(`ALTER TABLE "test_run_items" DROP CONSTRAINT "FK_6e9307356248f73651a36d02026"`);
        await queryRunner.query(`ALTER TABLE "test_run_artifacts" DROP CONSTRAINT "FK_682f00dabd5cc8235a43ebefbfd"`);
        await queryRunner.query(`ALTER TABLE "folders" DROP CONSTRAINT "FK_1be2fce400dcc657602d336f23f"`);
        await queryRunner.query(`ALTER TABLE "folders" DROP CONSTRAINT "FK_a688a25f764b042e4a044a2ae70"`);
        await queryRunner.query(`ALTER TABLE "test_cases" DROP CONSTRAINT "FK_2448fcc690598b20d52fb7180f6"`);
        await queryRunner.query(`ALTER TABLE "test_cases" DROP CONSTRAINT "FK_58fddb03c2e6af72f7e2762d272"`);
        await queryRunner.query(`ALTER TABLE "tags" DROP CONSTRAINT "FK_e37a525db372a3ba78cea0f6dd6"`);
        await queryRunner.query(`ALTER TABLE "test_case_metadata" DROP CONSTRAINT "FK_0809a423e2a215d3f2d5761d9b8"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_86b75b76bfb61b7e689d6b075c"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_b4742c03c3990426ad95e6b512"`);
        await queryRunner.query(`DROP TABLE "project_member_roles"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_a534a3f76799bb258688546cd8"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_4b6db3d6084b125c0ddc3501bc"`);
        await queryRunner.query(`DROP TABLE "test_case_tags"`);
        await queryRunner.query(`DROP TABLE "cucumber_migration_skips"`);
        await queryRunner.query(`DROP TABLE "audit_logs"`);
        await queryRunner.query(`DROP TABLE "ai_chat_feedback"`);
        await queryRunner.query(`DROP TABLE "ai_chat_sessions"`);
        await queryRunner.query(`DROP TABLE "ai_chat_messages"`);
        await queryRunner.query(`DROP TABLE "knowledge_documents"`);
        await queryRunner.query(`DROP TABLE "generation_profiles"`);
        await queryRunner.query(`DROP TABLE "users"`);
        await queryRunner.query(`DROP TABLE "project_members"`);
        await queryRunner.query(`DROP TABLE "roles"`);
        await queryRunner.query(`DROP TABLE "test_runs"`);
        await queryRunner.query(`DROP TABLE "test_run_items"`);
        await queryRunner.query(`DROP TABLE "test_run_artifacts"`);
        await queryRunner.query(`DROP TABLE "projects"`);
        await queryRunner.query(`DROP TABLE "folders"`);
        await queryRunner.query(`DROP TABLE "test_cases"`);
        await queryRunner.query(`DROP TABLE "tags"`);
        await queryRunner.query(`DROP TABLE "test_case_metadata"`);
    }

}
