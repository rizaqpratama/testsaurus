import type { SnapshotStep } from '@testsaurus/shared';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parses Gherkin content into a list of structured steps with attached
 * datatables and doc strings. Returns SnapshotStep[] with sequential index.
 */
export function parseStepsWithTables(content: string): SnapshotStep[] {
  const lines = content.split('\n');
  const results: SnapshotStep[] = [];
  let index = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/^\s*(Given|When|Then|And|But)\s+/i.test(line)) continue;

    const step: SnapshotStep = { index: index++, text: line.trim() };
    const tableRows: string[][] = [];
    let j = i + 1;
    while (j < lines.length && /^\s*\|/.test(lines[j])) {
      const row = lines[j].split('|').slice(1, -1).map((cell) => cell.trim());
      tableRows.push(row);
      j++;
    }
    if (tableRows.length > 0) {
      step.table = tableRows;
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
        j += 1;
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

/**
 * Extracts raw Gherkin content from a snapshotSteps value.
 * Handles both string and { rawContent: string } shapes.
 */
export function extractRawContent(snapshotSteps: unknown): string {
  if (!snapshotSteps) return '';
  if (typeof snapshotSteps === 'string') return snapshotSteps;
  if (typeof snapshotSteps === 'object') {
    const candidate = snapshotSteps as { rawContent?: unknown };
    if (typeof candidate.rawContent === 'string') return candidate.rawContent;
  }
  return '';
}
