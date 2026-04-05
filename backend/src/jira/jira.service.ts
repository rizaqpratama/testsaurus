import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TestRunItem } from '../test-runs/test-run-item.entity';

export interface JiraTicket {
  id: string;
  summary: string;
  acceptanceCriteria: string | null;
  url: string;
}

export interface JiraCommentAttachment {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  stepIndex: number | null;
  thumbnailUrl?: string | null;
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

  private apiVersion(baseUrl: string): '2' | '3' {
    return baseUrl.includes('.atlassian.net') ? '3' : '2';
  }

  async getTicket(
    ticketId: string,
    creds?: { token: string; baseUrl: string; userEmail?: string },
  ): Promise<JiraTicket> {
    // Prefer caller-supplied credentials; fall back to env-var credentials
    const baseUrl = creds?.baseUrl ? creds.baseUrl.replace(/\/$/, '') : this.baseUrl;
    const authHeader = creds
      ? (creds.baseUrl.includes('.atlassian.net') && creds.userEmail
          ? `Basic ${Buffer.from(`${creds.userEmail}:${creds.token}`).toString('base64')}`
          : `Bearer ${creds.token}`)
      : this.authHeader;

    if (!baseUrl || !authHeader) {
      throw new ServiceUnavailableException('Jira integration not configured');
    }

    const v = this.apiVersion(baseUrl);
    const url = `${baseUrl}/rest/api/${v}/issue/${encodeURIComponent(ticketId)}?fields=summary,description,customfield_10016,customfield_10014`;

    let body: any;
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: authHeader,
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
      url: `${baseUrl}/browse/${ticketId}`,
    };
  }

  // ── Post comment ─────────────────────────────────────────────────────────────

  async postComment(
    ticketId: string,
    adfBody: object | string,
    creds: { token: string; baseUrl: string; userEmail?: string },
  ): Promise<{ commentId: string }> {
    const base = creds.baseUrl.replace(/\/$/, '');
    const isCloud = base.includes('.atlassian.net');
    const v = this.apiVersion(base);
    const url = `${base}/rest/api/${v}/issue/${encodeURIComponent(ticketId)}/comment`;
    const authHeader = isCloud && creds.userEmail
      ? `Basic ${Buffer.from(`${creds.userEmail}:${creds.token}`).toString('base64')}`
      : `Bearer ${creds.token}`;

    // API v2 (Data Center) expects a plain text/wiki string; v3 (Cloud) uses ADF object
    const commentBody = v === '2'
      ? { body: typeof adfBody === 'string' ? adfBody : this.adfToText(adfBody) }
      : { body: adfBody };

    let body: any;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(commentBody),
      });

      if (res.status === 404) throw new NotFoundException(`Jira ticket ${ticketId} not found`);
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Jira API returned ${res.status}: ${text.slice(0, 300)}`);
      }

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

  async uploadAttachment(
    ticketId: string,
    filename: string,
    buffer: Buffer,
    mimeType: string,
    creds: { token: string; baseUrl: string; userEmail?: string },
  ): Promise<{ id: string; filename: string; url: string; thumbnailUrl?: string | null }> {
    const base = creds.baseUrl.replace(/\/$/, '');
    const isCloud = base.includes('.atlassian.net');
    const authHeader = isCloud && creds.userEmail
      ? `Basic ${Buffer.from(`${creds.userEmail}:${creds.token}`).toString('base64')}`
      : `Bearer ${creds.token}`;

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);

    const url = `${base}/rest/api/2/issue/${encodeURIComponent(ticketId)}/attachments`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'X-Atlassian-Token': 'no-check',
      },
      body: form,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Failed to upload attachment "${filename}": Jira returned ${res.status}: ${text.slice(0, 200)}`);
    }

    const data = await res.json();
    const att = Array.isArray(data) ? data[0] : data;
    return { id: att.id, filename: att.filename, url: att.content, thumbnailUrl: att.thumbnail ?? null };
  }

  // ── Build ADF comment ─────────────────────────────────────────────────────────

  buildTextComment(item: TestRunItem, jiraAttachments: JiraCommentAttachment[] = [], override?: string): string {
    if (override) return override;

    const tc = (item as any).testCase;
    const refId: string = tc?.refId ?? '';
    const title: string = tc?.title ?? '';
    const status = item.executionStatus;

    const statusIconMap: Record<string, string> = {
      passed: '✓', failed: '✗', skipped: '→', error: '✗', other: '?', not_executed: '○',
    };

    const stepLines: string[] = tc?.content
      ? tc.content.split('\n').map((l: string) => l.trim()).filter((l: string) => /^(Given|When|Then|And|But|\*)\s/i.test(l))
      : [];

    let stepStatuses: Array<{ index: number; status: string }> = [];
    if (item.stepStatuses) {
      try { stepStatuses = JSON.parse(item.stepStatuses); } catch { /* ignore */ }
    }

    const lines: string[] = [];
    lines.push(`*${refId} — ${title}*`);
    lines.push(`Status: *${status.toUpperCase()}*`);

    if (stepLines.length > 0) {
      lines.push('');
      lines.push('*Steps*');
      stepLines.forEach((line, i) => {
        const st = stepStatuses.find((s) => s.index === i)?.status ?? 'not_executed';
        lines.push(`${statusIconMap[st] ?? '○'} ${line}`);
        this.getAttachmentsForStep(jiraAttachments, i).forEach((attachment) => {
          lines.push(this.formatTextAttachment(attachment));
        });
      });
    }

    if (item.notes) {
      lines.push('');
      lines.push('*Notes*');
      lines.push(item.notes);
    }

    const generalAttachments = this.getGeneralAttachments(jiraAttachments);
    if (generalAttachments.length > 0) {
      lines.push('');
      lines.push('*Attachments*');
      generalAttachments.forEach((attachment) => lines.push(this.formatTextAttachment(attachment)));
    }

    lines.push('');
    lines.push('----');
    lines.push(`_Posted from Testsaurus · ${new Date().toISOString()}_`);
    return lines.join('\n');
  }

  buildAdfComment(item: TestRunItem, jiraAttachments: JiraCommentAttachment[] = [], override?: string): object {
    if (override) {
      return { version: 1, type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: override }] }] };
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

      stepLines.forEach((line, i) => {
        const stepStatus = stepStatuses.find((s) => s.index === i && s.outlineRow === undefined);
        const stepSt = stepStatus?.status ?? 'not_executed';
        const icon = statusIconMap[stepSt] ?? '○';
        const color = statusColorMap[stepSt] ?? '#6b778c';

        content.push({
          type: 'paragraph',
          content: [
            { type: 'text', text: `${icon} `, marks: [{ type: 'textColor', attrs: { color } }] },
            { type: 'text', text: line },
          ],
        });

        this.getAttachmentsForStep(jiraAttachments, i).forEach((attachment) => {
          content.push(...this.buildAdfAttachmentNodes(attachment));
        });
      });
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
    const generalAttachments = this.getGeneralAttachments(jiraAttachments);
    if (generalAttachments.length > 0) {
      content.push({
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Attachments' }],
      });
      generalAttachments.forEach((attachment) => {
        content.push(...this.buildAdfAttachmentNodes(attachment));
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

  private getAttachmentsForStep(jiraAttachments: JiraCommentAttachment[], stepIndex: number): JiraCommentAttachment[] {
    return jiraAttachments.filter((attachment) => attachment.stepIndex === stepIndex);
  }

  private getGeneralAttachments(jiraAttachments: JiraCommentAttachment[]): JiraCommentAttachment[] {
    return jiraAttachments.filter((attachment) => attachment.stepIndex === null || attachment.stepIndex === undefined);
  }

  private isImageAttachment(attachment: JiraCommentAttachment): boolean {
    return attachment.mimeType.toLowerCase().startsWith('image/');
  }

  private formatTextAttachment(attachment: JiraCommentAttachment): string {
    if (this.isImageAttachment(attachment)) {
      return `!${attachment.filename}|thumbnail!`;
    }

    return `[${attachment.filename}|${attachment.url}]`;
  }

  private buildAdfAttachmentNodes(attachment: JiraCommentAttachment): object[] {
    const nodes: object[] = [
      {
        type: 'paragraph',
        content: [{
          type: 'text',
          text: attachment.filename,
          marks: [{ type: 'link', attrs: { href: attachment.url } }],
        }],
      },
    ];

    if (!this.isImageAttachment(attachment)) {
      return nodes;
    }

    const mediaUrl = attachment.thumbnailUrl || attachment.url;
    nodes.push({
      type: 'mediaSingle',
      attrs: { layout: 'center' },
      content: [{
        type: 'media',
        attrs: {
          type: 'link',
          id: mediaUrl,
          collection: '',
          alt: attachment.filename,
          width: 240,
          height: 180,
        },
        marks: [{ type: 'link', attrs: { href: attachment.url } }],
      }],
    });

    return nodes;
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
