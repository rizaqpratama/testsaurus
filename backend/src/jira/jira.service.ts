import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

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
