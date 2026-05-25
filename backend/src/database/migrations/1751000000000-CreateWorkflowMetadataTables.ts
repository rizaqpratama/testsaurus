import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWorkflowMetadataTables1751000000000 implements MigrationInterface {
  name = 'CreateWorkflowMetadataTables1751000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workflow_definitions" (
        "id" SERIAL PRIMARY KEY,
        "workflowType" varchar(64) NOT NULL UNIQUE,
        "riskLevel" varchar(16) NOT NULL DEFAULT 'safe',
        "entrypoints" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "defaultPromptBlocks" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workflow_nodes" (
        "id" SERIAL PRIMARY KEY,
        "workflowDefinitionId" integer NOT NULL,
        "nodeKey" varchar(128) NOT NULL,
        "nodeType" varchar(32) NOT NULL,
        "inputContract" jsonb,
        "outputContract" jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "FK_workflow_nodes_definition" FOREIGN KEY ("workflowDefinitionId")
          REFERENCES "workflow_definitions"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workflow_edges" (
        "id" SERIAL PRIMARY KEY,
        "workflowDefinitionId" integer NOT NULL,
        "fromNodeKey" varchar(128) NOT NULL,
        "toNodeKey" varchar(128) NOT NULL,
        "condition" varchar(64),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "FK_workflow_edges_definition" FOREIGN KEY ("workflowDefinitionId")
          REFERENCES "workflow_definitions"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "workflow_node_prompt_bindings" (
        "id" SERIAL PRIMARY KEY,
        "workflowDefinitionId" integer NOT NULL,
        "nodeKey" varchar(128) NOT NULL,
        "promptTemplateKey" varchar(128) NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "FK_workflow_bindings_definition" FOREIGN KEY ("workflowDefinitionId")
          REFERENCES "workflow_definitions"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query('CREATE INDEX IF NOT EXISTS "IDX_workflow_definitions_type" ON "workflow_definitions" ("workflowType")');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "IDX_workflow_nodes_definition_node" ON "workflow_nodes" ("workflowDefinitionId", "nodeKey")');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "IDX_workflow_edges_definition" ON "workflow_edges" ("workflowDefinitionId")');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "IDX_workflow_bindings_definition_node" ON "workflow_node_prompt_bindings" ("workflowDefinitionId", "nodeKey")');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "IDX_workflow_bindings_template" ON "workflow_node_prompt_bindings" ("promptTemplateKey")');

    await queryRunner.query(`
      INSERT INTO "workflow_definitions" ("workflowType", "riskLevel", "entrypoints", "defaultPromptBlocks")
      VALUES
        ('test_case_generation', 'safe', '["chat","page:ai_generate"]'::jsonb, '["core","generation","knowledge","editing"]'::jsonb),
        ('jira_generation', 'safe', '["chat","page:jira_generation"]'::jsonb, '["core","generation","knowledge"]'::jsonb),
        ('coverage_analysis', 'safe', '["chat","page:coverage_analysis"]'::jsonb, '["core","knowledge"]'::jsonb),
        ('automation_task', 'side_effect', '["chat","page:automation_task"]'::jsonb, '["core"]'::jsonb)
      ON CONFLICT ("workflowType") DO NOTHING
    `);

    await queryRunner.query(`
      INSERT INTO "workflow_nodes" ("workflowDefinitionId", "nodeKey", "nodeType")
      SELECT d."id", v."nodeKey", v."nodeType"
      FROM "workflow_definitions" d
      JOIN (
        VALUES
          ('test_case_generation', 'generate', 'llm'),
          ('test_case_generation', 'refine', 'llm'),
          ('jira_generation', 'generate', 'llm'),
          ('coverage_analysis', 'analyze', 'tool'),
          ('automation_task', 'run', 'guard')
      ) AS v("workflowType","nodeKey","nodeType")
        ON d."workflowType" = v."workflowType"
      WHERE NOT EXISTS (
        SELECT 1 FROM "workflow_nodes" n
        WHERE n."workflowDefinitionId" = d."id" AND n."nodeKey" = v."nodeKey"
      )
    `);

    await queryRunner.query(`
      INSERT INTO "workflow_node_prompt_bindings" ("workflowDefinitionId", "nodeKey", "promptTemplateKey")
      SELECT d."id", v."nodeKey", v."promptTemplateKey"
      FROM "workflow_definitions" d
      JOIN (
        VALUES
          ('test_case_generation', 'generate', 'generation'),
          ('test_case_generation', 'refine', 'editing'),
          ('jira_generation', 'generate', 'generation'),
          ('coverage_analysis', 'analyze', 'knowledge'),
          ('automation_task', 'run', 'core')
      ) AS v("workflowType","nodeKey","promptTemplateKey")
        ON d."workflowType" = v."workflowType"
      WHERE NOT EXISTS (
        SELECT 1 FROM "workflow_node_prompt_bindings" b
        WHERE b."workflowDefinitionId" = d."id" AND b."nodeKey" = v."nodeKey"
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_workflow_bindings_template"');
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_workflow_bindings_definition_node"');
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_workflow_edges_definition"');
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_workflow_nodes_definition_node"');
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_workflow_definitions_type"');
    await queryRunner.query('DROP TABLE IF EXISTS "workflow_node_prompt_bindings"');
    await queryRunner.query('DROP TABLE IF EXISTS "workflow_edges"');
    await queryRunner.query('DROP TABLE IF EXISTS "workflow_nodes"');
    await queryRunner.query('DROP TABLE IF EXISTS "workflow_definitions"');
  }
}
