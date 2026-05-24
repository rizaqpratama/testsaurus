import { Injectable } from '@nestjs/common';
import { WorkflowType, RiskLevel } from './types/workflow.types';
import { z } from 'zod';

export interface WorkflowDefinition {
  workflowType: WorkflowType;
  riskLevel: RiskLevel;
  entrypoints: string[];
  defaultPromptBlocks: string[];
  nodePromptBindings: Record<string, string>;
  inputSchema: z.ZodType<Record<string, unknown>>;
  outputSchema: z.ZodType<Record<string, unknown>>;
}

@Injectable()
export class WorkflowRegistryService {
  private readonly definitions: Record<WorkflowType, WorkflowDefinition> = {
    test_case_generation: {
      workflowType: 'test_case_generation',
      riskLevel: 'safe',
      entrypoints: ['chat', 'page:ai_generate'],
      defaultPromptBlocks: ['core', 'generation', 'knowledge', 'editing'],
      nodePromptBindings: {
        generate: 'generation',
        refine: 'editing',
      },
      inputSchema: z.object({
        acText: z.string().min(1),
        ticketRef: z.string().optional(),
        profileId: z.number().int().optional(),
        folderId: z.number().int().optional(),
        modelCardId: z.number().int().optional(),
      }),
      outputSchema: z.object({
        proposals: z.array(
          z.object({
            title: z.string(),
            content: z.string(),
            priority: z.enum(['low', 'medium', 'high', 'critical']),
            similarExisting: z.array(
              z.object({
                id: z.number().int(),
                refId: z.string(),
                title: z.string(),
                similarity: z.number(),
              }),
            ),
          }),
        ),
        suggestedBackground: z.string().nullable(),
      }),
    },
    jira_generation: {
      workflowType: 'jira_generation',
      riskLevel: 'safe',
      entrypoints: ['chat', 'page:jira_generation'],
      defaultPromptBlocks: ['core', 'generation', 'knowledge'],
      nodePromptBindings: { generate: 'generation' },
      inputSchema: z.object({
        ticketId: z.string().min(1),
        profileId: z.number().int().optional(),
        modelCardId: z.number().int().optional(),
        jiraCreds: z.object({
          token: z.string().min(1),
          baseUrl: z.string().min(1),
          userEmail: z.string().optional(),
        }).optional(),
      }),
      outputSchema: z.object({
        ticket: z.object({
          id: z.string(),
          summary: z.string(),
          acceptanceCriteria: z.string().nullable(),
          url: z.string(),
        }),
        proposals: z.array(
          z.object({
            title: z.string(),
            content: z.string(),
            priority: z.enum(['low', 'medium', 'high', 'critical']),
            similarExisting: z.array(
              z.object({
                id: z.number().int(),
                refId: z.string(),
                title: z.string(),
                similarity: z.number(),
              }),
            ),
          }),
        ),
        suggestedBackground: z.string().nullable(),
      }),
    },
    coverage_analysis: {
      workflowType: 'coverage_analysis',
      riskLevel: 'safe',
      entrypoints: ['chat', 'page:coverage_analysis'],
      defaultPromptBlocks: ['core', 'knowledge'],
      nodePromptBindings: { analyze: 'knowledge' },
      inputSchema: z.object({}).passthrough(),
      outputSchema: z.object({}).passthrough(),
    },
    automation_task: {
      workflowType: 'automation_task',
      riskLevel: 'side_effect',
      entrypoints: ['chat', 'page:automation_task'],
      defaultPromptBlocks: ['core'],
      nodePromptBindings: { run: 'core' },
      inputSchema: z.object({}).passthrough(),
      outputSchema: z.object({}).passthrough(),
    },
  };

  getDefinition(type: WorkflowType): WorkflowDefinition {
    return this.definitions[type];
  }

  listDefinitions(): WorkflowDefinition[] {
    return Object.values(this.definitions);
  }
}
