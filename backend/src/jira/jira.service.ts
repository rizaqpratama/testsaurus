import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TestRunItem } from '../test-runs/test-run-item.entity';

export interface JiraTicket {
  id: string;
  summary: string;
  acceptanceCriteria: string | null;
  url: string;
}

@Injectable()
export class JiraService {
  private readonly logger = new Logger(JiraService.name);
  private readonly baseUrl: string | null;
  private readonly authHeader: string | null;

  constructor(private readonly config: ConfigService) {
    const base = config.get<string>('JIRA_BASE_URL');
    const email = config.get<string>('JIRA_USER_EMAIL');
    const token = config.get<string>('JIRA_API_TOKEN');

    if (base && email && token) {
      this.baseUrl = base.replace(/\/$/, '');
      this.authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;
    } else {
      this.baseUrl = null;
      this.authHeader = null;
      if (base || email || token) {
        this.logger.warn('Jira partially configured — JIRA_BASE_URL, JIRA_USER_EMAIL, JIRA_API_TOKEN all required');
      }
    }
  }

  get isEnabled(): boolean {
    return this.baseUrl !== null;
  }

  async getTicket(ticketId: string): Promise<JiraTicket> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('Jira integration not configured');
    }

    const url = `${this.baseUrl}/rest/api/3/issue/${encodeURIComponent(ticketId)}?fields=summary,description,customfield_10016,customfield_10014`;

    let body: any;
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: this.authHeader!,
          Accept: 'application/json',
        },
      });

      if (res.status === 404) throw new NotFoundException(`Jira ticket ${ticketId} not found`);
      if (!res.ok) throw new Error(`Jira API returned ${res.status}`);

      body = await res.json();
    } catch (err: any) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Jira fetch failed for ${ticketId}: ${err.message}`);
      throw new ServiceUnavailableException(`Failed to reach Jira: ${err.message}`);
    }

    const fields = body.fields ?? {};
    const ac =
      this.adfToText(fields.customfield_10016) ||
      this.adfToText(fields.customfield_10014) ||
      null;

    return {
      id: ticketId,
      summary: fields.summary ?? ticketId,
      acceptanceCriteria: ac,
      url: `${this.baseUrl}/browse/${ticketId}`,
    };
  }

  // ── Post comment ─────────────────────────────────────────────────────────────

  async postComment(
    ticketId: string,
    adfBody: object,
    creds: { token: string; baseUrl: string },
  ): Promise<{ commentId: string }> {
    const url = `${creds.baseUrl.replace(/\/$/, '')}/rest/api/3/issue/${encodeURIComponent(ticketId)}/comment`;

    let body: any;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ body: adfBody }),
      });

      if (res.status === 404) throw new NotFoundException(`Jira ticket ${ticketId} not found`);
      if (!res.ok) throw new Error(`Jira API returned ${res.status}`);

      body = await res.json();
    } catch (err: any) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Jira comment post failed for ${ticketId}: ${err.message}`);
      throw new ServiceUnavailableException(`Failed to post Jira comment: ${err.message}`);
    }

    return { commentId: body.id };
  }

  get systemBaseUrl(): string | null {
    return this.baseUrl;
  }

  // ── Build ADF comment ─────────────────────────────────────────────────────────

  buildAdfComment(item: TestRunItem, override?: string): object {
    if (override) {
      return {
        version: 1,
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: override }] }],
      };
    }

    const tc = (item as any).testCase;
    const refId: string = tc?.refId ?? '';
    const title: string = tc?.title ?? '';
    const status = item.executionStatus;

    const statusColorMap: Record<string, string> = {
      passed: '#00875a',
      failed: '#de350b',
      error: '#de350b',
      skipped: '#ff991f',
      other: '#6554c0',
      not_executed: '#6b778c',
    };
    const statusIconMap: Record<string, string> = {
      passed: '✓',
      failed: '✗',
      skipped: '→',
      error: '✗',
      other: '?',
      not_executed: '○',
    };

    const statusColor = statusColorMap[status] ?? '#6b778c';

    // Parse step lines from Gherkin content
    const stepLines: string[] = tc?.content
      ? tc.content
          .split('\n')
          .map((l: string) => l.trim())
          .filter((l: string) => /^(Given|When|Then|And|But|\*)\s/i.test(l))
      : [];

    // Parse stored stepStatuses JSON
    let stepStatuses: Array<{ index: number; status: string; outlineRow?: number }> = [];
    if (item.stepStatuses) {
      try { stepStatuses = JSON.parse(item.stepStatuses); } catch { /* ignore */ }
    }

    const content: object[] = [];

    // Heading
    content.push({
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: `${refId} — ${title}` }],
    });

    // Status paragraph
    content.push({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Status: ', marks: [{ type: 'strong' }] },
        { type: 'text', text: status.toUpperCase(), marks: [{ type: 'textColor', attrs: { color: statusColor } }] },
      ],
    });

    // Steps
    if (stepLines.length > 0) {
      content.push({
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Steps' }],
      });

      const listItems = stepLines.map((line, i) => {
        const stepStatus = stepStatuses.find((s) => s.index === i && s.outlineRow === undefined);
        const stepSt = stepStatus?.status ?? 'not_executed';
        const icon = statusIconMap[stepSt] ?? '○';
        const color = statusColorMap[stepSt] ?? '#6b778c';
        return {
          type: 'listItem',
          content: [{
            type: 'paragraph',
            content: [
              { type: 'text', text: `${icon} `, marks: [{ type: 'textColor', attrs: { color } }] },
              { type: 'text', text: line },
            ],
          }],
        };
      });

      content.push({ type: 'bulletList', content: listItems });
    }

    // Notes
    if (item.notes) {
      content.push({
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Notes' }],
      });
      content.push({
        type: 'paragraph',
        content: [{ type: 'text', text: item.notes }],
      });
    }

    // Attachments
    const artifacts: any[] = (item as any).artifacts ?? [];
    if (artifacts.length > 0) {
      content.push({
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Attachments' }],
      });
      content.push({
        type: 'bulletList',
        content: artifacts.map((a) => ({
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: a.originalName }] }],
        })),
      });
    }

    // Footer
    content.push({ type: 'rule' });
    content.push({
      type: 'paragraph',
      content: [{
        type: 'text',
        text: `Posted from Testsaurus · ${new Date().toISOString()}`,
        marks: [{ type: 'em' }],
      }],
    });

    return { version: 1, type: 'doc', content };
  }

  // ── ADF → plain text ───────────────────────────────────────────────────────

  private adfToText(node: any): string {
    if (!node) return '';
    if (typeof node === 'string') return node;

    // ADF document node
    if (node.type === 'doc' || node.type === 'blockquote' || node.type === 'bulletList' || node.type === 'orderedList') {
      return (node.content ?? []).map((c: any) => this.adfToText(c)).join('\n');
    }
    if (node.type === 'paragraph' || node.type === 'heading') {
      return (node.content ?? []).map((c: any) => this.adfToText(c)).join('') + '\n';
    }
    if (node.type === 'listItem') {
      return '- ' + (node.content ?? []).map((c: any) => this.adfToText(c)).join('').trim() + '\n';
    }
    if (node.type === 'text') {
      return node.text ?? '';
    }
    if (node.type === 'hardBreak') return '\n';

    // fallback: recurse into content
    if (Array.isArray(node.content)) {
      return node.content.map((c: any) => this.adfToText(c)).join('');
    }
    return '';
  }
}
