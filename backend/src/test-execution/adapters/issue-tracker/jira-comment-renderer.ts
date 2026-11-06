import { Injectable } from '@nestjs/common';
import { parseStepStatuses } from '@testsaurus/shared';
import type { TestRunItem } from '../../../test-runs/test-run-item.entity';

interface StepWithTable {
  text: string;
  table?: string[][];
  docString?: {
    delimiter: '"""' | '```';
    content: string;
    mediaType?: string;
  };
}

export interface JiraCommentAttachment {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  stepIndex: number | null;
  thumbnailUrl?: string | null;
}

/** Formats an executed run item as the Jira comment body Execution posts. */
@Injectable()
export class JiraCommentRenderer {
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

    const stepStatuses = parseStepStatuses(item.stepStatuses);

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
    const stepStatuses = parseStepStatuses(item.stepStatuses);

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
        const stepStatus = stepStatuses.find((s) => s.index === i);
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
