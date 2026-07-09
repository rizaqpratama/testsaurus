#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { BackendClient } from './client';
import { registerProjectTools } from './tools/projects';
import { registerFolderTools } from './tools/folders';
import { registerTestCaseTools } from './tools/test-cases';
import { registerTestRunTools } from './tools/test-runs';
import { registerKnowledgeTools } from './tools/knowledge';
import { loadLocalEnv } from './utils';

loadLocalEnv();

const backendUrl = process.env.BACKEND_URL ?? 'http://localhost:3001';
const apiKey = process.env.BACKEND_API_KEY;
const token = process.env.BACKEND_TOKEN;

if (!apiKey && !token) {
  process.stderr.write('Error: BACKEND_API_KEY or BACKEND_TOKEN environment variable is required\n');
  process.exit(1);
}

const client = new BackendClient(backendUrl, { apiKey, token });

const server = new McpServer(
  { name: 'testsaurus-mcp-server', version: '1.0.0' },
  {
    capabilities: { tools: {} },
    instructions:
      'Testsaurus MCP server. Provides tools to read test cases, browse folder structures, read and update test runs, and read product knowledge documents. All operations require BACKEND_API_KEY (preferred) or BACKEND_TOKEN.',
  },
);

registerProjectTools(server, client);
registerFolderTools(server, client);
registerTestCaseTools(server, client);
registerTestRunTools(server, client);
registerKnowledgeTools(server, client);

const transport = new StdioServerTransport();
server.connect(transport).catch((err: unknown) => {
  process.stderr.write(`Failed to start MCP server: ${err}\n`);
  process.exit(1);
});
