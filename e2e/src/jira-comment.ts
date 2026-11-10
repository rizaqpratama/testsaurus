export type CommentStep = { text: string; status: 'passed' | 'failed' | 'skipped' | 'not_executed'; table?: string[][] };

const ICON = { passed: '✓', failed: '✗', skipped: '→', not_executed: '○' } as const;
const FOOTER = /^_Posted from Testsaurus · \d{4}-\d{2}-\d{2}T[\d:.]+Z_$/;

/**
 * The Jira wiki comment a tester should get for a run item, written from what the UI
 * shows (ref, title, verdict, per-step results, notes) rather than from the backend's
 * renderer, so a renderer change cannot silently agree with itself.
 */
export function expectedJiraComment(item: { refId: string; title: string; verdict: string; steps: CommentStep[]; notes?: string }) {
  const lines = [`*${item.refId} — ${item.title}*`, `Status: *${item.verdict.toUpperCase()}*`];
  if (item.steps.length) {
    lines.push('', '*Steps*');
    for (const step of item.steps) {
      lines.push(`${ICON[step.status]} ${step.text}`);
      if (step.table) lines.push('{code}', ...step.table.map(row => `| ${row.join(' | ')} |`), '{code}');
    }
  }
  if (item.notes) lines.push('', '*Notes*', ...item.notes.split('\n'));
  lines.push('', '----');
  return lines;
}

/** The plain-text draft the Post-to-Jira modal pre-fills, before the tester edits it. */
export function expectedJiraPreview(item: Parameters<typeof expectedJiraComment>[0]) {
  const lines = [`${item.refId} — ${item.title}`, `Status: ${item.verdict.toUpperCase()}`];
  if (item.steps.length) {
    lines.push('', 'Steps:');
    for (const step of item.steps) {
      lines.push(`  [${ICON[step.status]}] ${step.text}`);
      if (step.table) lines.push(...step.table.map(row => `    | ${row.join(' | ')} |`));
    }
  }
  if (item.notes) lines.push('', 'Notes:', ...item.notes.split('\n'));
  return lines;
}

/** Split a posted body into its stable lines and its timestamped footer. */
export function splitPostedComment(body: string) {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const footer = lines.pop() ?? '';
  return { lines, footer, footerIsValid: FOOTER.test(footer) };
}
