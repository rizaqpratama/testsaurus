import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TestRunItem } from '../test-runs/test-run-item.entity';

interface StepWithTable {
  text: string;
  table?: string[][];
  docString?: {
    delimiter: '"""' | '```';
    content: string;
    mediaType?: string;
  };
}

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

    // baseUrl gates every outbound request, including per-user-token requests, so it must
    // be available whenever an admin configures it — independent of the system bot account
    // (email/token), which some deployments rely on users' own PATs instead of.
    this.baseUrl = base ? base.replace(/\/$/, '') : null;

    if (base && email && token) {
      this.authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;
    } else {
      this.authHeader = null;
      if (email || token) {
        this.logger.warn('Jira system account partially configured — JIRA_USER_EMAIL and JIRA_API_TOKEN both required');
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
    creds?: { token: string; userEmail?: string },
  ): Promise<JiraTicket> {
    // Base URL is always system-configured (JIRA_BASE_URL); only the token/email may be per-user.
    const baseUrl = this.baseUrl;
    const authHeader = creds
      ? (baseUrl?.includes('.atlassian.net') && creds.userEmail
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
    const ac = this.extractAcceptanceCriteria(fields);

    return {
      id: ticketId,
      summary: fields.summary ?? ticketId,
      acceptanceCriteria: ac,
      url: `${baseUrl}/browse/${ticketId}`,
    };
  }

  // ── Sub-task fetching ────────────────────────────────────────────────────────

  async getSubtasks(
    parentTicketId: string,
    creds?: { token: string; userEmail?: string },
  ): Promise<JiraTicket[]> {
    const baseUrl = this.baseUrl;
    const authHeader = creds
      ? (baseUrl?.includes('.atlassian.net') && creds.userEmail
          ? `Basic ${Buffer.from(`${creds.userEmail}:${creds.token}`).toString('base64')}`
          : `Bearer ${creds.token}`)
      : this.authHeader;

    if (!baseUrl || !authHeader) {
      throw new ServiceUnavailableException('Jira integration not configured');
    }

    const v = this.apiVersion(baseUrl);
    // Request subtasks in the initial call
    const url = `${baseUrl}/rest/api/${v}/issue/${encodeURIComponent(parentTicketId)}?fields=subtasks,summary,description,customfield_10016,customfield_10014`;

    let body: any;
    try {
      const res = await fetch(url, {
        headers: { Authorization: authHeader, Accept: 'application/json' },
      });

      if (res.status === 404) throw new NotFoundException(`Jira ticket ${parentTicketId} not found`);
      if (!res.ok) throw new Error(`Jira API returned ${res.status}`);
      body = await res.json();
    } catch (err: any) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`Jira subtask fetch failed for ${parentTicketId}: ${err.message}`);
      throw new ServiceUnavailableException(`Failed to reach Jira: ${err.message}`);
    }

    const rawSubtasks: any[] = body.fields?.subtasks ?? [];
    if (!rawSubtasks.length) return [];

    // Fetch each sub-task's full AC with a second call (handles pagination naturally)
    const subtaskResults = await Promise.all(
      rawSubtasks.map(async (st: { id: string; key: string }) => {
        try {
          const subUrl = `${baseUrl}/rest/api/${v}/issue/${encodeURIComponent(st.key)}?fields=summary,description,customfield_10016,customfield_10014`;
          const subRes = await fetch(subUrl, {
            headers: { Authorization: authHeader, Accept: 'application/json' },
          });
          if (!subRes.ok) return { id: st.key, summary: st.key, acceptanceCriteria: null, url: `${baseUrl}/browse/${st.key}` };
          const subBody: any = await subRes.json();
          const fields = subBody.fields ?? {};
          const ac = this.extractAcceptanceCriteria(fields);
          return {
            id: st.key,
            summary: fields.summary ?? st.key,
            acceptanceCriteria: ac,
            url: `${baseUrl}/browse/${st.key}`,
          };
        } catch {
          return { id: st.key, summary: st.key, acceptanceCriteria: null, url: `${baseUrl}/browse/${st.key}` };
        }
      }),
    );

    return subtaskResults;
  }

  async getTicketWithSubtasks(
    ticketId: string,
    creds?: { token: string; userEmail?: string },
  ): Promise<{ parent: JiraTicket; subTasks: JiraTicket[] }> {
    const [parent, subTasks] = await Promise.all([
      this.getTicket(ticketId, creds),
      this.getSubtasks(ticketId, creds),
    ]);
    return { parent, subTasks };
  }

  // ── Post comment ─────────────────────────────────────────────────────────────

  async postComment(
    ticketId: string,
    adfBody: object | string,
    creds: { token: string; userEmail?: string },
  ): Promise<{ commentId: string }> {
    const base = this.baseUrl;
    if (!base) {
      throw new ServiceUnavailableException('Jira integration not configured');
    }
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
    creds: { token: string; userEmail?: string },
  ): Promise<{ id: string; filename: string; url: string; thumbnailUrl: string | null }> {
    const base = this.baseUrl;
    if (!base) {
      throw new ServiceUnavailableException('Jira integration not configured');
    }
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
    return {
      id: att.id,
      filename: att.filename,
      url: att.content,
      thumbnailUrl: att.thumbnail ?? null,
    };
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

    const steps: StepWithTable[] = tc?.content ? this.parseStepsWithTables(tc.content) : [];

    let stepStatuses: Array<{ index: number; status: string }> = [];
    if (item.stepStatuses) {
      try { stepStatuses = JSON.parse(item.stepStatuses); } catch { /* ignore */ }
    }

    const lines: string[] = [];
    lines.push(`*${refId} — ${title}*`);
    lines.push(`Status: *${status.toUpperCase()}*`);

    if (steps.length > 0) {
      lines.push('');
      lines.push('*Steps*');
      steps.forEach((step, i) => {
        const st = stepStatuses.find((s) => s.index === i)?.status ?? 'not_executed';
        lines.push(`${statusIconMap[st] ?? '○'} ${step.text}`);

        if (step.table && step.table.length > 0) {
          lines.push('{code}');
          step.table.forEach((row) => {
            lines.push(`| ${row.join(' | ')} |`);
          });
          lines.push('{code}');
        }
        if (step.docString) {
          lines.push('{code}');
          step.docString.content.split('\n').forEach((line) => lines.push(line));
          lines.push('{code}');
        }

        const stepAttachments = jiraAttachments.filter((a) => a.stepIndex === i);
        if ((step.table && step.table.length > 0 || step.docString) && stepAttachments.length > 0) {
          // Break out of wiki table context before posting attachment markup.
          lines.push('');
        }
        stepAttachments.forEach((a) => {
          if ((a.mimeType ?? '').startsWith('image/')) {
            lines.push(`!${a.filename}|thumbnail!`);
          } else {
            lines.push(`[${a.filename}|${a.url}]`);
          }
        });
      });
    }

    if (item.notes) {
      lines.push('');
      lines.push('*Notes*');
      lines.push(item.notes);
    }

    const runLevelAttachments = jiraAttachments.filter((a) => a.stepIndex === null || a.stepIndex === undefined);
    if (runLevelAttachments.length > 0) {
      lines.push('');
      lines.push('*Attachments*');
      runLevelAttachments.forEach((a) => {
        if ((a.mimeType ?? '').startsWith('image/')) {
          lines.push(`!${a.filename}|thumbnail!`);
        } else {
          lines.push(`[${a.filename}|${a.url}]`);
        }
      });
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
    const steps: StepWithTable[] = tc?.content ? this.parseStepsWithTables(tc.content) : [];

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
    if (steps.length > 0) {
      content.push({
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Steps' }],
      });

      const listItems = steps.map((step, i) => {
        const stepStatus = stepStatuses.find((s) => s.index === i && s.outlineRow === undefined);
        const stepSt = stepStatus?.status ?? 'not_executed';
        const icon = statusIconMap[stepSt] ?? '○';
        const color = statusColorMap[stepSt] ?? '#6b778c';
        const stepAttachments = jiraAttachments.filter((a) => a.stepIndex === i);

        const listContent: any[] = [{
          type: 'paragraph',
          content: [
            { type: 'text', text: `${icon} `, marks: [{ type: 'textColor', attrs: { color } }] },
            { type: 'text', text: step.text },
          ],
        }];

        if (step.table && step.table.length > 0) {
          listContent.push(this.buildAdfTable(step.table));
        }
        if (step.docString) {
          if (step.docString.mediaType) {
            listContent.push({
              type: 'paragraph',
              content: [{
                type: 'text',
                text: step.docString.mediaType,
                marks: [{ type: 'em' }],
              }],
            });
          }
          listContent.push({
            type: 'codeBlock',
            attrs: step.docString.mediaType ? { language: step.docString.mediaType } : {},
            content: [{ type: 'text', text: step.docString.content || ' ' }],
          });
        }

        stepAttachments.forEach((a) => {
          if ((a.mimeType ?? '').startsWith('image/')) {
            const imageUrl = a.thumbnailUrl || a.url;
            if (imageUrl) {
              listContent.push({
                type: 'paragraph',
                content: [{ type: 'inlineCard', attrs: { url: imageUrl } }],
              });
            }
          } else {
            listContent.push({
              type: 'paragraph',
              content: [{
                type: 'text',
                text: a.filename,
                marks: [{ type: 'link', attrs: { href: a.url } }],
              }],
            });
          }
        });

        return {
          type: 'listItem',
          content: listContent,
        };
      });

      content.push({
        type: 'bulletList',
        content: listItems,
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
    const runLevelAttachments = jiraAttachments.filter((a) => a.stepIndex === null || a.stepIndex === undefined);
    if (runLevelAttachments.length > 0) {
      content.push({
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Attachments' }],
      });
      runLevelAttachments.forEach((a) => {
        if ((a.mimeType ?? '').startsWith('image/')) {
          const imageUrl = a.thumbnailUrl || a.url;
          if (imageUrl) {
            content.push({
              type: 'paragraph',
              content: [{ type: 'inlineCard', attrs: { url: imageUrl } }],
            });
          }
          return;
        }
        content.push({
          type: 'paragraph',
          content: [{
            type: 'text',
            text: a.filename,
            marks: [{ type: 'link', attrs: { href: a.url } }],
          }],
        });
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

  private extractAcceptanceCriteria(fields: Record<string, any>): string | null {
    const acFromCustomFields =
      this.adfToText(fields.customfield_10016) ||
      this.adfToText(fields.customfield_10014);

    const acFromDescription = this.adfToText(fields.description);
    const normalized = (acFromCustomFields || acFromDescription || '').trim();
    return normalized.length > 0 ? normalized : null;
  }

  private parseStepsWithTables(content: string): StepWithTable[] {
    const lines = content.split('\n');
    const results: StepWithTable[] = [];
    const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!/^(Given|When|Then|And|But|\*)\s+/i.test(raw)) continue;

      const step: StepWithTable = { text: raw };
      const table: string[][] = [];

      let j = i + 1;
      while (j < lines.length && /^\s*\|/.test(lines[j])) {
        const row = lines[j].split('|').slice(1, -1).map((cell) => cell.trim());
        table.push(row);
        j++;
      }

      if (table.length > 0) {
        step.table = table;
      }

      const docStart = lines[j]?.match(/^\s*("""|```)\s*(.*)$/);
      if (docStart) {
        const delimiter = docStart[1] as '"""' | '```';
        const mediaType = docStart[2]?.trim() || undefined;
        const endPattern = new RegExp(`^\\s*${escapeRegex(delimiter)}\\s*$`);
        const docLines: string[] = [];
        j += 1;

        while (j < lines.length && !endPattern.test(lines[j])) {
          docLines.push(lines[j]);
          j++;
        }
        if (j < lines.length && endPattern.test(lines[j])) {
          j += 1;
        }

        step.docString = {
          delimiter,
          content: docLines.join('\n'),
          mediaType,
        };
      }

      if (j > i + 1) {
        i = j - 1;
      }

      results.push(step);
    }

    return results;
  }

  private buildAdfTable(rows: string[][]): object {
    return {
      type: 'table',
      attrs: { isNumberColumnEnabled: false, layout: 'default' },
      content: rows.map((row, rowIndex) => ({
        type: 'tableRow',
        content: row.map((cell) => ({
          type: rowIndex === 0 ? 'tableHeader' : 'tableCell',
          content: [{
            type: 'paragraph',
            content: [{ type: 'text', text: cell || ' ' }],
          }],
        })),
      })),
    };
  }
}
