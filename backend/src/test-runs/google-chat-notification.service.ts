import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TestRunExecutionTrigger } from '@testsaurus/shared';

export type GoogleChatExecutionSummary = {
  total: number;
  executed: number;
  byExecutionStatus: Record<string, number>;
};

export type GoogleChatIngestNotificationContext = {
  projectId: number;
  testRunId: number;
  testRunName: string;
  executionId: number;
  executionIndex: number;
  executionStatus: 'completed' | 'failed';
  trigger: TestRunExecutionTrigger;
  branch: string | null;
  repoOwner: string | null;
  repoName: string | null;
  workflowName: string | null;
  githubWorkflowUrl: string | null;
  summary: GoogleChatExecutionSummary;
  unmatchedTitleCount: number;
};

@Injectable()
export class GoogleChatNotificationService {
  constructor(private readonly config: ConfigService) {}

  async sendIngestNotification(webhookUrl: string, context: GoogleChatIngestNotificationContext): Promise<void> {
    const payload = this.buildIngestCard(context);
    await this.postWebhook(webhookUrl, payload);
  }

  async sendTestNotification(webhookUrl: string, testRunName: string): Promise<void> {
    const payload = {
      cardsV2: [
        {
          cardId: 'testsaurus-test',
          card: {
            header: {
              title: 'Testsaurus notification test',
              subtitle: `Test message for "${testRunName}"`,
            },
            sections: [
              {
                widgets: [
                  {
                    decoratedText: {
                      topLabel: 'Status',
                      text: 'If you see this card, the Google Chat webhook is configured correctly.',
                      wrapText: true,
                    },
                  },
                ],
              },
            ],
          },
        },
      ],
    };
    await this.postWebhook(webhookUrl, payload);
  }

  private buildIngestCard(context: GoogleChatIngestNotificationContext): Record<string, unknown> {
    const passed = context.summary.byExecutionStatus.passed ?? 0;
    const failed = context.summary.byExecutionStatus.failed ?? 0;
    const errors = context.summary.byExecutionStatus.error ?? 0;
    const skipped = context.summary.byExecutionStatus.skipped ?? 0;
    const statusTitle = context.executionStatus === 'failed' ? 'Test run failed' : 'Test run passed';
    const statusEmoji = context.executionStatus === 'failed' ? '❌' : '✅';
    const triggerLabel = context.trigger === 'scheduled' ? 'Scheduled CI' : 'GitHub CI';
    const repoLabel = context.repoOwner && context.repoName
      ? `${context.repoOwner}/${context.repoName}`
      : '—';
    const workflowLabel = context.workflowName ?? '—';
    const branchLabel = context.branch ?? '—';
    const testsaurusUrl = this.buildTestsaurusRunUrl(context.projectId, context.testRunId);

    const widgets: Record<string, unknown>[] = [
      {
        decoratedText: {
          topLabel: 'Run',
          text: `${context.testRunName} · Execution #${context.executionIndex}`,
          wrapText: true,
        },
      },
      {
        decoratedText: {
          topLabel: 'Results',
          text: `Passed ${passed} · Failed ${failed} · Errors ${errors} · Skipped ${skipped}`,
          wrapText: true,
        },
      },
      {
        decoratedText: {
          topLabel: 'Trigger',
          text: triggerLabel,
        },
      },
      {
        decoratedText: {
          topLabel: 'Repository',
          text: repoLabel,
        },
      },
      {
        decoratedText: {
          topLabel: 'Workflow',
          text: workflowLabel,
        },
      },
      {
        decoratedText: {
          topLabel: 'Branch',
          text: branchLabel,
        },
      },
    ];

    if (context.unmatchedTitleCount > 0) {
      widgets.push({
        decoratedText: {
          topLabel: 'Unmatched titles',
          text: `${context.unmatchedTitleCount} result title(s) could not be matched to configured test cases.`,
          wrapText: true,
        },
      });
    }

    const buttons: Record<string, unknown>[] = [
      {
        text: 'View in Testsaurus',
        onClick: {
          openLink: {
            url: testsaurusUrl,
          },
        },
      },
    ];

    if (context.githubWorkflowUrl) {
      buttons.push({
        text: 'View GitHub workflow',
        onClick: {
          openLink: {
            url: context.githubWorkflowUrl,
          },
        },
      });
    }

    return {
      cardsV2: [
        {
          cardId: `testsaurus-run-${context.testRunId}-execution-${context.executionId}`,
          card: {
            header: {
              title: `${statusEmoji} ${statusTitle}`,
              subtitle: `${context.testRunName} · Execution #${context.executionIndex}`,
            },
            sections: [
              { widgets },
              { widgets: [{ buttonList: { buttons } }] },
            ],
          },
        },
      ],
    };
  }

  private buildTestsaurusRunUrl(projectId: number, testRunId: number): string {
    const base = (this.config.get<string>('FRONTEND_URL') || 'http://localhost:3000').replace(/\/$/, '');
    return `${base}/projects/${projectId}/test-runs/${testRunId}`;
  }

  private async postWebhook(webhookUrl: string, payload: Record<string, unknown>): Promise<void> {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Google Chat webhook returned ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`);
    }
  }
}
