import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BackendClient } from '../client';
import { ok, err } from '../utils';

export function registerFolderTools(server: McpServer, client: BackendClient): void {
  server.tool(
    'get_folder_tree',
    'Get the hierarchical folder tree for a project. Returns nested folders with children arrays.',
    {
      projectId: z.number().int().positive().describe('The numeric ID of the project'),
    },
    async ({ projectId }) => {
      try {
        const tree = await client.get(`/projects/${projectId}/folders`);
        return ok(tree);
      } catch (e) {
        return err(e);
      }
    },
  );
}
