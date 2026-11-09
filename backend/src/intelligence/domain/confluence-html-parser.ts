import * as TurndownService from 'turndown';
// turndown-plugin-gfm has no @types package
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { gfm } = require('turndown-plugin-gfm') as { gfm: (td: TurndownService) => void };

export class ConfluenceHtmlParser {
  private readonly td: import('turndown');

  constructor() {
    this.td = new TurndownService({
      headingStyle: 'atx',
      bulletListMarker: '-',
      codeBlockStyle: 'fenced',
      linkStyle: 'inlined',
    });

    this.td.use(gfm);

    // Images: emit [Image: alt] when alt is present, otherwise nothing
    this.td.addRule('confluenceImage', {
      filter: 'img',
      replacement: (_content: string, node: any) => {
        const alt = node.getAttribute?.('alt')?.trim();
        return alt ? `[Image: ${alt}]` : '';
      },
    });
  }

  convert(html: string): string {
    const preprocessed = this.preprocess(html);
    const markdown = this.td.turndown(preprocessed);
    return this.postprocess(markdown);
  }

  // ── Pre-processing: Confluence Storage Format → standard HTML ────────────

  private preprocess(html: string): string {
    let s = html;

    // Strip XML declaration
    s = s.replace(/<\?xml[^?]*\?>/gi, '');

    // Strip <colgroup> (with its <col> children) — its presence before <tbody>
    // breaks turndown-plugin-gfm's isFirstTbody check, causing tables to pass through as raw HTML
    s = s.replace(/<colgroup[^>]*>[\s\S]*?<\/colgroup>/gi, '');

    // Strip ac:* and data-* attributes from standard HTML elements
    // (e.g. <table ac:local-id="..." data-layout="default">) — colons in attribute
    // names confuse turndown's internal DOM parser and cause the element to be skipped
    s = s.replace(/\s+ac:[a-z][a-z0-9-]*=(?:"[^"]*"|'[^']*')/gi, '');
    s = s.replace(/\s+data-[a-z][a-z0-9-]*=(?:"[^"]*"|'[^']*')/gi, '');

    // ── ac:structured-macro blocks ──────────────────────────────────────────

    // Code macro: extract CDATA content + optional language
    s = s.replace(
      /<ac:structured-macro[^>]*ac:name="code"[^>]*>([\s\S]*?)<\/ac:structured-macro>/gi,
      (_match, body: string) => {
        const langMatch = body.match(/<ac:parameter[^>]*ac:name="language"[^>]*>([\s\S]*?)<\/ac:parameter>/i);
        const lang = langMatch ? langMatch[1].trim() : '';
        const cdataMatch = body.match(/<ac:plain-text-body><!\[CDATA\[([\s\S]*?)\]\]><\/ac:plain-text-body>/i);
        const code = cdataMatch
          ? cdataMatch[1].replace(/</g, '&lt;').replace(/>/g, '&gt;')
          : '';
        return `<pre><code${lang ? ` class="language-${lang}"` : ''}>${code}</code></pre>`;
      },
    );

    // Info / note / warning / tip panels
    s = s.replace(
      /<ac:structured-macro[^>]*ac:name="(info|note|warning|tip)"[^>]*>([\s\S]*?)<\/ac:structured-macro>/gi,
      (_match, name: string, body: string) => {
        const label = name.charAt(0).toUpperCase() + name.slice(1);
        const inner = this.extractRichTextBody(body);
        return `<blockquote><strong>${label}:</strong> ${inner}</blockquote>`;
      },
    );

    // Expand (collapsible section)
    s = s.replace(
      /<ac:structured-macro[^>]*ac:name="expand"[^>]*>([\s\S]*?)<\/ac:structured-macro>/gi,
      (_match, body: string) => {
        const titleMatch = body.match(/<ac:parameter[^>]*ac:name="title"[^>]*>([\s\S]*?)<\/ac:parameter>/i);
        const title = titleMatch ? titleMatch[1].trim() : '';
        const inner = this.extractRichTextBody(body);
        return title
          ? `<blockquote><strong>${title}:</strong> ${inner}</blockquote>`
          : `<blockquote>${inner}</blockquote>`;
      },
    );

    // Status macro → [Status: TITLE]
    s = s.replace(
      /<ac:structured-macro[^>]*ac:name="status"[^>]*>([\s\S]*?)<\/ac:structured-macro>/gi,
      (_match, body: string) => {
        const titleMatch = body.match(/<ac:parameter[^>]*ac:name="title"[^>]*>([\s\S]*?)<\/ac:parameter>/i);
        const title = titleMatch ? titleMatch[1].trim() : '';
        return title ? `<span>[Status: ${title}]</span>` : '';
      },
    );

    // Drop toc, emoticon, and other no-value macros
    s = s.replace(
      /<ac:structured-macro[^>]*ac:name="(toc|emoticon|pagetree|recently-updated|children)"[^>]*>([\s\S]*?)<\/ac:structured-macro>/gi,
      '',
    );

    // Fallback for remaining macros: extract rich-text or plain-text body
    s = s.replace(
      /<ac:structured-macro[^>]*>([\s\S]*?)<\/ac:structured-macro>/gi,
      (_match, body: string) => {
        return this.extractRichTextBody(body) || this.extractPlainTextBody(body) || '';
      },
    );

    // ── ac:link → standard anchor or plain text ─────────────────────────────

    // Internal page link
    s = s.replace(
      /<ac:link[^>]*>\s*<ri:page[^>]*ri:content-title="([^"]*)"[^>]*\/?>[\s\S]*?<\/ac:link>/gi,
      (_match, title: string) => `<a href="#">${title}</a>`,
    );

    // Attachment link
    s = s.replace(
      /<ac:link[^>]*>\s*<ri:attachment[^>]*ri:filename="([^"]*)"[^>]*\/?>[\s\S]*?<\/ac:link>/gi,
      (_match, filename: string) => `[Attachment: ${filename}]`,
    );

    // Generic ac:link fallback: keep any link-body text
    s = s.replace(/<ac:link[^>]*>([\s\S]*?)<\/ac:link>/gi, (_match, body: string) => {
      // Try to extract display text from <ac:plain-text-link-body>
      const textMatch = body.match(/<ac:plain-text-link-body>([\s\S]*?)<\/ac:plain-text-link-body>/i);
      return textMatch ? textMatch[1].trim() : '';
    });

    // ── Flatten lists inside table cells (Markdown tables can't be multiline) ─
    s = this.flattenTableCellLists(s);

    // ── Strip remaining ac:* and ri:* tags (keep inner content) ────────────

    // Self-closing ri:* tags
    s = s.replace(/<ri:[^>]*\/>/gi, '');
    // Paired ri:* tags
    s = s.replace(/<ri:[^>]*>([\s\S]*?)<\/ri:[^>]*>/gi, '$1');
    // Self-closing ac:* tags
    s = s.replace(/<ac:[^>]*\/>/gi, '');
    // Paired ac:* tags (opening + closing)
    s = s.replace(/<ac:[^>]*>([\s\S]*?)<\/ac:[^>]*>/gi, '$1');
    // Bare ac:* opening/closing tags with no content
    s = s.replace(/<\/?ac:[^>]*>/gi, '');

    return s;
  }

  private flattenTableCellLists(s: string): string {
    return s.replace(/<(td|th)(\b[^>]*)>([\s\S]*?)<\/\1>/gi, (_match, tag, attrs, content) => {
      let flat = content;

      // Strip <p> wrappers — paragraph newlines inside cells break Markdown table rows
      flat = flat.replace(/<\/?p[^>]*>/gi, ' ');

      // Replace ul/ol with inline · separated items
      flat = flat.replace(/<[uo]l[^>]*>([\s\S]*?)<\/[uo]l>/gi, (_m: string, items: string) => {
        const parts = [...items.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) =>
          m[1].replace(/<\/?p[^>]*>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(),
        );
        return parts.join(' · ');
      });

      flat = flat.replace(/\s+/g, ' ').trim();
      return `<${tag}${attrs}>${flat}</${tag}>`;
    });
  }

  private extractRichTextBody(body: string): string {
    const m = body.match(/<ac:rich-text-body>([\s\S]*?)<\/ac:rich-text-body>/i);
    return m ? m[1].trim() : '';
  }

  private extractPlainTextBody(body: string): string {
    const m = body.match(/<ac:plain-text-body><!\[CDATA\[([\s\S]*?)\]\]><\/ac:plain-text-body>/i);
    return m ? m[1].trim() : '';
  }

  // ── Post-processing ────────────────────────────────────────────────────────

  private postprocess(md: string): string {
    return md
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]+\n/g, '\n')   // trailing spaces on lines
      .replace(/\u00a0/g, ' ')       // non-breaking spaces
      .replace(/\u200b/g, '')        // zero-width spaces
      .trim();
  }
}
