import { Injectable } from '@nestjs/common';
import { WorkflowType } from './types/workflow.types';
import { WorkflowHandler } from './workflow-handler.interface';
import { TestCaseGenerationWorkflowHandler } from './handlers/test-case-generation.workflow';
import { JiraGenerationWorkflowHandler } from './handlers/jira-generation.workflow';
import { CoverageAnalysisWorkflowHandler } from './handlers/coverage-analysis.workflow';
import { AutomationTaskWorkflowHandler } from './handlers/automation-task.workflow';

@Injectable()
export class WorkflowHandlerRegistryService {
  private readonly handlers: Map<WorkflowType, WorkflowHandler>;

  constructor(
    testCaseGeneration: TestCaseGenerationWorkflowHandler,
    jiraGeneration: JiraGenerationWorkflowHandler,
    coverageAnalysis: CoverageAnalysisWorkflowHandler,
    automationTask: AutomationTaskWorkflowHandler,
  ) {
    this.handlers = new Map<WorkflowType, WorkflowHandler>([
      [testCaseGeneration.type, testCaseGeneration],
      [jiraGeneration.type, jiraGeneration],
      [coverageAnalysis.type, coverageAnalysis],
      [automationTask.type, automationTask],
    ]);
  }

  get(type: WorkflowType): WorkflowHandler {
    const handler = this.handlers.get(type);
    if (!handler) {
      throw new Error(`No workflow handler registered for "${type}"`);
    }
    return handler;
  }
}

