import type { TestRunIngestDiagnostics } from '@testsaurus/shared';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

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
  branch: string | null;
  githubWorkflowUrl: string | null;
  summary: GoogleChatExecutionSummary;
  unmatchedTitleCount: number;
  ingestDiagnostics?: TestRunIngestDiagnostics;
  attempt?: { number: number; selectedCount: number; passedCount: number; githubWorkflowUrl?: string | null };
  rerunNumber: number;
  durationMs: number | null;
};

export function formatNotificationDuration(durationMs: number | null): string {
  if (durationMs == null || durationMs < 0) {
    return '—';
  }

  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

export function formatNotificationPassRate(summary: GoogleChatExecutionSummary): string {
  const passed = summary.byExecutionStatus.passed ?? 0;
  const conclusive = passed + (summary.byExecutionStatus.failed ?? 0) + (summary.byExecutionStatus.error ?? 0);
  if (conclusive <= 0) {
    return '—';
  }

  const pct = (passed / conclusive) * 100;
  return `${Number(pct.toFixed(1))}%`;
}

export function formatNotificationResults(summary: GoogleChatExecutionSummary): string {
  const passed = summary.byExecutionStatus.passed ?? 0;
  const failed = summary.byExecutionStatus.failed ?? 0;
  const errors = summary.byExecutionStatus.error ?? 0;

  const parts: string[] = [];
  if (passed > 0) parts.push(`Passed ${passed}`);
  if (failed > 0) parts.push(`Failed ${failed}`);
  if (errors > 0) parts.push(`Errors ${errors}`);

  return parts.length > 0 ? parts.join(' · ') : 'No results';
}

export function buildNotificationSubtitle(context: GoogleChatIngestNotificationContext): string {
  return [context.testRunName, context.branch].filter(Boolean).join(' · ');
}

export function formatNotificationBuild(context: GoogleChatIngestNotificationContext): string {
  const parts = [`#${context.executionIndex}`];
  if (context.attempt) {
    if (context.attempt.number > 0) parts.push(`Rerun #${context.attempt.number}`);
  } else if (context.rerunNumber > 1) {
    parts.push(`Rerun #${context.rerunNumber}`);
  }
  return parts.join(' · ');
}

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
    const failed = context.summary.byExecutionStatus.failed ?? 0;
    const errors = context.summary.byExecutionStatus.error ?? 0;
    const failureCount = failed + errors;
    const hasPassed = (context.summary.byExecutionStatus.passed ?? 0) > 0;
    const statusTitle = context.executionStatus === 'failed'
      ? 'Test run failed'
      : hasPassed ? 'Test run passed' : 'Test run completed';
    const statusEmoji = context.executionStatus === 'failed' ? '❌' : hasPassed ? '✅' : 'ℹ️';
    const headerTitle = failureCount > 0
      ? `${statusEmoji} ${statusTitle} — ${failureCount} failed`
      : `${statusEmoji} ${statusTitle}`;
    const testsaurusUrl = this.buildTestsaurusRunUrl(context.projectId, context.testRunId);

    const widgets: Record<string, unknown>[] = [
      {
        decoratedText: {
          topLabel: 'Pass rate',
          text: formatNotificationPassRate(context.summary),
        },
      },
      {
        decoratedText: {
          topLabel: 'Duration',
          text: formatNotificationDuration(context.durationMs),
        },
      },
      {
        decoratedText: {
          topLabel: 'Build',
          text: formatNotificationBuild(context),
        },
      },
      {
        decoratedText: {
          topLabel: 'Results',
          text: formatNotificationResults(context.summary),
          wrapText: true,
        },
      },
    ];

    const skippedOrNotRun = (context.summary.byExecutionStatus.skipped ?? 0)
      + (context.summary.byExecutionStatus.not_executed ?? 0);
    if (skippedOrNotRun > 0) {
      widgets.push({
        decoratedText: {
          topLabel: 'Skipped / Not run',
          text: `${skippedOrNotRun} test cases`,
        },
      });
    }

    if (context.attempt) {
      widgets.push({ decoratedText: { topLabel: 'This attempt', text: `${context.attempt.passedCount} passed / ${context.attempt.selectedCount} selected. Build totals above include retained results.`, wrapText: true } });
    }
    if (context.unmatchedTitleCount > 0) {
      widgets.push({
        decoratedText: {
          topLabel: 'Unmatched titles',
          text: `${context.unmatchedTitleCount} result title(s) could not be matched to configured test cases.`,
          wrapText: true,
        },
      });
    }

    const diagnostics = context.ingestDiagnostics;
    if (diagnostics?.driftedRefs.length || diagnostics?.unattributedResults.length) {
      const unattributed = diagnostics.unattributedResults;
      widgets.push({
        decoratedText: {
          topLabel: 'Automation report drift',
          text: `${diagnostics.driftedRefs.length} reference warning(s). ${unattributed.length} unattributed result(s), including ${unattributed.filter((result) => result.status === 'failed' || result.status === 'error').length} failed/error result(s). Compare automation tags with the selected test case references in Testsaurus.`,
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
          cardId: `testsaurus-run-${context.testRunId}-execution-${context.executionId}-rerun-${context.rerunNumber}`,
          card: {
            header: {
              title: headerTitle,
              subtitle: buildNotificationSubtitle(context),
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
