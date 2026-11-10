import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class JiraCommentClient {
  private readonly logger = new Logger(JiraCommentClient.name);
  private readonly baseUrl: string | null;

  constructor(config: ConfigService) {
    const base = config.get<string>('JIRA_BASE_URL');
    this.baseUrl = base ? base.replace(/\/$/, '') : null;
  }

  private apiVersion(baseUrl: string): '2' | '3' {
    return baseUrl.includes('.atlassian.net') ? '3' : '2';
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

}
