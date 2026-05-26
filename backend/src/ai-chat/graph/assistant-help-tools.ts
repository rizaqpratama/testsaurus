import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { WorkflowRegistryService } from '../../workflows/workflow-registry.service';
import { WorkflowMetadataService } from '../../workflows/workflow-metadata.service';
import { PromptTemplatesService } from '../../prompt-templates/prompt-templates.service';
import { AppManualService } from '../app-manual.service';

export interface AssistantHelpToolConfigurable {
  projectId: number;
  pathname?: string;
  userMessage?: string;
}

export const ASSISTANT_HELP_ALLOWED_TOOLS = [
  'get_workflow_catalog',
  'get_workflow_graph',
  'get_prompt_template_catalog',
  'get_project_summary',
  'get_current_page_context',
] as const;

interface AssistantHelpToolServices {
  workflowRegistry: WorkflowRegistryService;
  workflowMetadata: WorkflowMetadataService;
  promptTemplates: PromptTemplatesService;
  appManual: AppManualService;
}

function toToolResult(output: string, details?: Record<string, unknown>): string {
  return JSON.stringify({
    output,
    modelOutput: output,
    publicOutput: '',
    ...(details ? { details } : {}),
  });
}

export function makeAssistantHelpTools(services: AssistantHelpToolServices) {
  const getWorkflowCatalog = tool(
    async () => {
      const defs = services.workflowRegistry.listDefinitions();
      const summary = defs
        .map((d) => `- ${d.workflowType}: risk=${d.riskLevel}, entrypoints=${d.entrypoints.join(', ')}`)
        .join('\n');
      return toToolResult(
        `Workflow catalog:\n${summary}`,
        {
          workflows: defs.map((d) => ({
            workflowType: d.workflowType,
            riskLevel: d.riskLevel,
            entrypoints: d.entrypoints,
          })),
        },
      );
    },
    {
      name: 'get_workflow_catalog',
      description: 'Read-only workflow catalog for explanation/help purposes.',
      schema: z.object({}),
    },
  );

  const getWorkflowGraph = tool(
    async ({ workflowType }) => {
      const graph = await services.workflowMetadata.getWorkflowGraph(workflowType);
      if (!graph) return toToolResult(`No graph metadata found for workflow "${workflowType}".`);
      const nodeCount = graph.nodes?.length ?? 0;
      const edgeCount = graph.edges?.length ?? 0;
      return toToolResult(
        `Workflow ${workflowType} has ${nodeCount} nodes and ${edgeCount} edges.`,
        {
          workflowType,
          nodes: graph.nodes,
          edges: graph.edges,
          bindings: graph.bindings,
        },
      );
    },
    {
      name: 'get_workflow_graph',
      description: 'Read-only workflow graph metadata by workflow type.',
      schema: z.object({
        workflowType: z.enum(['test_case_generation', 'jira_generation', 'coverage_analysis', 'automation_task']),
      }),
    },
  );

  const getPromptTemplateCatalog = tool(
    async () => {
      const active = await services.promptTemplates.getActiveBlocks();
      const keys = Object.keys(active ?? {}).sort();
      return toToolResult(
        `Active prompt template blocks: ${keys.join(', ') || 'none'}.`,
        { blocks: keys },
      );
    },
    {
      name: 'get_prompt_template_catalog',
      description: 'Read-only list of active prompt template blocks.',
      schema: z.object({}),
    },
  );

  const getProjectSummary = tool(
    async (_args, config) => {
      const cfg = config?.configurable as AssistantHelpToolConfigurable | undefined;
      return toToolResult(
        `Project context available for project ${cfg?.projectId ?? 'unknown'}.`,
        { projectId: cfg?.projectId ?? null },
      );
    },
    {
      name: 'get_project_summary',
      description: 'Read-only high-level project summary metadata.',
      schema: z.object({}),
    },
  );

  const getCurrentPageContext = tool(
    async (_args, config) => {
      const cfg = config?.configurable as AssistantHelpToolConfigurable | undefined;
      const hint = services.appManual.getContextForPrompt(cfg?.userMessage ?? '', cfg?.pathname);
      const stats = services.appManual.getDebugStats();
      const pathname = cfg?.pathname ?? 'unknown';
      const summary = hint
        ? `Current page is "${pathname}". Context hint available.`
        : `Current page is "${pathname}". No specific manual hint found.`;
      const modelOutput = hint
        ? `${summary}\n\n${hint}`
        : summary;
      return JSON.stringify({
        output: summary,
        modelOutput,
        publicOutput: '',
        details: { pathname, hint: hint ?? null, appManual: stats },
      });
    },
    {
      name: 'get_current_page_context',
      description: 'Read-only current page context and usage hint for assistant help.',
      schema: z.object({}),
    },
  );

  return [
    getWorkflowCatalog,
    getWorkflowGraph,
    getPromptTemplateCatalog,
    getProjectSummary,
    getCurrentPageContext,
  ];
}
