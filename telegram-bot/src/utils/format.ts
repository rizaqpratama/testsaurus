import { TestCase, TestRun, TestRunItem } from '../types';

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function runStatusEmoji(status: string): string {
  switch (status) {
    case 'completed': return '✅';
    case 'failed':
    case 'timed_out': return '❌';
    case 'in_progress':
    case 'running':
    case 'ingesting': return '🔄';
    case 'partial': return '⚠️';
    case 'not_started':
    case 'created':
    case 'pending': return '⏳';
    default: return '❓';
  }
}

export function execStatusEmoji(status: string): string {
  switch (status) {
    case 'passed': return '✅';
    case 'failed':
    case 'error': return '❌';
    case 'skipped': return '⏭';
    case 'not_executed': return '⬜';
    default: return '❓';
  }
}

export function formatDate(date: string | null | undefined): string {
  if (!date) return '—';
  return new Date(date).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTestCase(tc: TestCase): string {
  const ref = tc.refId ?? `#${tc.id}`;
  const tags = tc.tags.length > 0 ? tc.tags.map(t => `#${escapeHtml(t.name)}`).join(' ') : '—';
  const content = tc.content.length > 3000
    ? tc.content.slice(0, 3000) + '\n… (truncated)'
    : tc.content;

  return [
    `<b>${escapeHtml(ref)} — ${escapeHtml(tc.title)}</b>`,
    '',
    `<b>Status:</b> ${escapeHtml(tc.status)}  <b>Priority:</b> ${escapeHtml(tc.priority)}`,
    `<b>Automation:</b> ${escapeHtml(tc.automationTestCoverage)}`,
    `<b>Tags:</b> ${tags}`,
    '',
    `<pre>${escapeHtml(content)}</pre>`,
  ].join('\n');
}

function countItems(items: TestRunItem[], status: string): number {
  return items.filter(i => i.executionStatus === status).length;
}

export function formatRunDetail(run: TestRun): string {
  const passed = countItems(run.items, 'passed');
  const failed = run.items.filter(i => ['failed', 'error'].includes(i.executionStatus)).length;
  const skipped = countItems(run.items, 'skipped');
  const pending = countItems(run.items, 'not_executed');

  const lines: string[] = [
    `${runStatusEmoji(run.status)} <b>${escapeHtml(run.name)}</b>`,
    '',
    `<b>Status:</b> ${escapeHtml(run.status)}`,
    `<b>Mode:</b> ${escapeHtml(run.executionMode ?? 'manual')}`,
    `<b>Total items:</b> ${run.items.length}`,
    `✅ ${passed} passed  ❌ ${failed} failed  ⏭ ${skipped} skipped  ⬜ ${pending} pending`,
  ];

  if (run.branch) lines.push(`<b>Branch:</b> <code>${escapeHtml(run.branch)}</code>`);
  if (run.commit) lines.push(`<b>Commit:</b> <code>${escapeHtml(run.commit.slice(0, 8))}</code>`);
  if (run.startedAt) lines.push(`<b>Started:</b> ${formatDate(run.startedAt)}`);
  if (run.finishedAt) lines.push(`<b>Finished:</b> ${formatDate(run.finishedAt)}`);

  const failedItems = run.items
    .filter(i => ['failed', 'error'].includes(i.executionStatus))
    .slice(0, 5);

  if (failedItems.length > 0) {
    lines.push('', '<b>Failed items:</b>');
    for (const item of failedItems) {
      const title = item.snapshotTitle ?? item.testCase?.title ?? `Test #${item.testCaseId}`;
      lines.push(`• ${escapeHtml(title)}`);
      if (item.notes) {
        lines.push(`  <i>${escapeHtml(item.notes.slice(0, 120))}</i>`);
      }
    }
  }

  return lines.join('\n');
}

export function formatRunListItem(run: TestRun): string {
  const passed = countItems(run.items, 'passed');
  const failed = run.items.filter(i => ['failed', 'error'].includes(i.executionStatus)).length;
  const date = formatDate(run.createdAt);

  return (
    `${runStatusEmoji(run.status)} <b>#${run.id}</b> ${escapeHtml(run.name)}\n` +
    `   ${escapeHtml(run.status)} · ${escapeHtml(run.executionMode ?? 'manual')} · ✅${passed} ❌${failed} · ${date}`
  );
}
