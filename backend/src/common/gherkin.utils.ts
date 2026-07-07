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

export interface ExamplesTable {
  headers: string[];
  rows: string[][];
}

/**
 * If `content` contains a `Scenario Outline:` followed by an `Examples:` block,
 * returns the parsed header row and data rows of that first Examples table.
 * Returns null when the content is not a Scenario Outline or has no usable
 * Examples table (e.g. fewer than 1 header + 1 data row).
 */
export function parseExamplesTable(content: string): ExamplesTable | null {
  if (!content) return null;
  const lines = content.split('\n');

  const outlineIdx = lines.findIndex((l) => /^\s*Scenario Outline\s*:/i.test(l));
  if (outlineIdx === -1) return null;

  const examplesIdx = lines.findIndex(
    (l, i) => i > outlineIdx && /^\s*Examples\s*:/i.test(l),
  );
  if (examplesIdx === -1) return null;

  const parseRow = (line: string) =>
    line.split('|').slice(1, -1).map((cell) => cell.trim());

  const tableLines: string[] = [];
  for (let i = examplesIdx + 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('|')) {
      tableLines.push(lines[i]);
      continue;
    }
    if (trimmed === '') continue;
    break;
  }

  if (tableLines.length < 2) return null;

  const headers = parseRow(tableLines[0]);
  const rows = tableLines.slice(1).map(parseRow);
  return { headers, rows };
}

/**
 * Returns the effective number of scenarios represented by `content`.
 * A regular Scenario contributes 1; a Scenario Outline with an Examples
 * table contributes 1 per data row. Outlines without a usable Examples
 * table fall back to 1.
 */
export function countExpandedScenarios(content: string): number {
  const table = parseExamplesTable(content);
  if (table && table.rows.length > 0) return table.rows.length;
  return 1;
}
