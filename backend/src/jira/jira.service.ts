import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SystemIntegrationCredentialsFacade } from '../identity/public/system-integration-credentials.facade';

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

  constructor(private readonly config: ConfigService, private readonly credentials: SystemIntegrationCredentialsFacade) {
    const base = config.get<string>('JIRA_BASE_URL');
    const { email, token } = this.credentials.atlassianBot();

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
}
