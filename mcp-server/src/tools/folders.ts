import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BackendClient } from '../client';
import { ok, err } from '../utils';

export function registerFolderTools(server: McpServer, client: BackendClient): void {
  server.tool(
    'get_folder_tree',
    'Get the hierarchical folder tree for a project. Returns nested folders with children arrays. When testSuiteId is set, the tree is scoped to that test suite (matches backend query `testSuiteId`).',
    {
      projectId: z.number().int().positive().describe('The numeric ID of the project'),
      testSuiteId: z
        .number()
        .int()
        .positive()
        .optional()
        .describe('Optional test suite ID to scope the folder tree'),
    },
    async ({ projectId, testSuiteId }) => {
      try {
        const qs =
          testSuiteId !== undefined
            ? `?testSuiteId=${encodeURIComponent(String(testSuiteId))}`
            : '';
        const tree = await client.get(`/projects/${projectId}/folders${qs}`);
        return ok(tree);
      } catch (e) {
        return err(e);
      }
    },
  );
}
