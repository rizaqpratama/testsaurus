import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BackendClient } from '../client';
import { ok, err } from '../utils';

export function registerKnowledgeTools(server: McpServer, client: BackendClient): void {
  server.tool(
    'list_knowledge_documents',
    'List all product knowledge documents (from Confluence, uploaded files, or manual entries) for a project. Returns metadata only — use get_knowledge_content to fetch the full text.',
    {
      projectId: z.number().int().positive().describe('The numeric project ID'),
    },
    async ({ projectId }) => {
      try {
        const docs = await client.get(`/projects/${projectId}/knowledge`);
        return ok(docs);
      } catch (e) {
        return err(e);
      }
    },
  );

  server.tool(
    'get_knowledge_content',
    'Retrieve the full text content of a product knowledge document.',
    {
      documentId: z.number().int().positive().describe('The numeric knowledge document ID'),
    },
    async ({ documentId }) => {
      try {
        const result = await client.get(`/knowledge/${documentId}/content`);
        return ok(result);
      } catch (e) {
        return err(e);
      }
    },
  );
}
