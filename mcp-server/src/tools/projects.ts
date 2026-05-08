import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BackendClient } from '../client';
import { ok, err } from '../utils';

export function registerProjectTools(server: McpServer, client: BackendClient): void {
  server.tool(
    'list_projects',
    'List all Testsaurus projects the authenticated user has access to.',
    {},
    async () => {
      try {
        const projects = await client.get('/projects');
        return ok(projects);
      } catch (e) {
        return err(e);
      }
    },
  );
}
