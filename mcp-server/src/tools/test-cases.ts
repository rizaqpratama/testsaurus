import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BackendClient } from '../client';
import { ok, err } from '../utils';

export function registerTestCaseTools(server: McpServer, client: BackendClient): void {
  server.tool(
    'list_test_cases',
    'List test cases in a project with optional filtering by folder, tcRef, status, priority, and tags. Supports pagination.',
    {
      projectId: z.number().int().positive().describe('The numeric project ID'),
      folderId: z.number().int().positive().optional().describe('Filter to a specific folder ID'),
      tcRef: z
        .string()
        .optional()
        .describe('Filter by exact test case reference ID (e.g. MM-47)'),
      status: z
        .enum(['draft', 'active', 'deprecated'])
        .optional()
        .describe('Filter by status'),
      priority: z
        .enum(['low', 'medium', 'high', 'critical'])
        .optional()
        .describe('Filter by priority'),
      tags: z.array(z.string()).optional().describe('Filter by tag names'),
      page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .describe('Items per page (default 20, max 100)'),
    },
    async ({ projectId, folderId, tcRef, status, priority, tags, page, limit }) => {
      try {
        const params = new URLSearchParams();
        params.set('page', String(page ?? 1));
        params.set('limit', String(limit ?? 20));
        if (tcRef) params.set('tcRef', tcRef);
        if (status) params.set('status', status);
        if (priority) params.set('priority', priority);
        if (tags?.length) tags.forEach((t) => params.append('tags', t));

        const basePath = folderId
          ? `/folders/${folderId}/test-cases`
          : `/projects/${projectId}/test-cases`;

        const result = await client.get(`${basePath}?${params.toString()}`);
        return ok(result);
      } catch (e) {
        return err(e);
      }
    },
  );

  server.tool(
    'get_test_case',
    'Get full detail for a single test case, including its Gherkin content, tags, metadata, and folder.',
    {
      testCaseId: z.number().int().positive().describe('The numeric test case ID'),
    },
    async ({ testCaseId }) => {
      try {
        const testCase = await client.get(`/test-cases/${testCaseId}`);
        return ok(testCase);
      } catch (e) {
        return err(e);
      }
    },
  );

  server.tool(
    'search_test_cases',
    'AI-powered semantic similarity search for test cases in a project. Use this to find test cases related to a feature or scenario description.',
    {
      projectId: z.number().int().positive().describe('The numeric project ID to search in'),
      query: z.string().min(1).describe('Natural language search query'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe('Maximum results to return (default 20)'),
      tags: z
        .array(z.string())
        .optional()
        .describe('Narrow results to these tag names'),
      status: z
        .enum(['draft', 'active', 'deprecated'])
        .optional()
        .describe('Narrow results by status'),
      priority: z
        .enum(['low', 'medium', 'high', 'critical'])
        .optional()
        .describe('Narrow results by priority'),
    },
    async ({ projectId, query, limit, tags, status, priority }) => {
      try {
        const body: Record<string, unknown> = { query, limit: limit ?? 20 };
        if (tags?.length) body.tags = tags;
        if (status) body.status = status;
        if (priority) body.priority = priority;

        const results = await client.post(
          `/projects/${projectId}/test-cases/search-semantic`,
          body,
        );
        return ok(results);
      } catch (e) {
        return err(e);
      }
    },
  );

  server.tool(
    'create_test_case',
    'Create a new test case inside a folder. Provide Gherkin content in the content field.',
    {
      folderId: z.number().int().positive().describe('The folder to create the test case in'),
      title: z.string().min(1).describe('Title of the test case'),
      content: z.string().optional().describe('Gherkin scenario content'),
      status: z
        .enum(['draft', 'active', 'deprecated'])
        .optional()
        .describe('Status (default: draft)'),
      priority: z
        .enum(['low', 'medium', 'high', 'critical'])
        .optional()
        .describe('Priority (default: medium)'),
      tagIds: z.array(z.number().int().positive()).optional().describe('Tag IDs to attach'),
      metadata: z
        .array(z.object({ key: z.string(), value: z.string() }))
        .optional()
        .describe('Key-value metadata pairs'),
    },
    async ({ folderId, title, content, status, priority, tagIds, metadata }) => {
      try {
        const body: Record<string, unknown> = { title };
        if (content !== undefined) body.content = content;
        if (status !== undefined) body.status = status;
        if (priority !== undefined) body.priority = priority;
        if (tagIds?.length) body.tagIds = tagIds;
        if (metadata?.length) body.metadata = metadata;

        const testCase = await client.post(`/folders/${folderId}/test-cases`, body);
        return ok(testCase);
      } catch (e) {
        return err(e);
      }
    },
  );

  server.tool(
    'update_test_case',
    'Update an existing test case. All fields are optional — only provided fields are changed.',
    {
      testCaseId: z.number().int().positive().describe('The numeric test case ID'),
      title: z.string().optional().describe('New title'),
      content: z.string().optional().describe('New Gherkin content'),
      status: z.enum(['draft', 'active', 'deprecated']).optional().describe('New status'),
      priority: z
        .enum(['low', 'medium', 'high', 'critical'])
        .optional()
        .describe('New priority'),
      folderId: z
        .number()
        .int()
        .positive()
        .optional()
        .describe('Move to a different folder by ID'),
    },
    async ({ testCaseId, title, content, status, priority, folderId }) => {
      try {
        const body: Record<string, unknown> = {};
        if (title !== undefined) body.title = title;
        if (content !== undefined) body.content = content;
        if (status !== undefined) body.status = status;
        if (priority !== undefined) body.priority = priority;
        if (folderId !== undefined) body.folderId = folderId;

        const testCase = await client.patch(`/test-cases/${testCaseId}`, body);
        return ok(testCase);
      } catch (e) {
        return err(e);
      }
    },
  );
}
