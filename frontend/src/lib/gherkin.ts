import type { Tag } from '@/types';

const STEP_KEYWORD_COLORS: Record<string, string> = {
  given: 'text-blue-600 dark:text-blue-400',
  when: 'text-amber-600 dark:text-amber-400',
  then: 'text-green-600 dark:text-green-400',
  and: 'text-purple-500 dark:text-purple-400',
  but: 'text-red-500 dark:text-red-400',
};

export function colorizeStep(step: string) {
  const match = step.match(/^(\s*)(Given|When|Then|And|But)(\s+)(.*)$/i);
  if (!match) return { keyword: null, colorClass: '', rest: step, indent: '' };
  const [, indent, keyword, , rest] = match;
  const colorClass = STEP_KEYWORD_COLORS[keyword.toLowerCase()] ?? 'text-gray-700 dark:text-gray-300';
  return { keyword, colorClass, rest, indent };
}

/** Extracts step lines from Gherkin content (Given/When/Then/And/But). */
export function parseSteps(content: string): string[] {
  return content
    .split('\n')
    .filter((line) => /^\s*(Given|When|Then|And|But)\s+/i.test(line));
}

export interface CompiledScenario {
  title: string;
  steps: string[];
  rowData: Record<string, string>;
}

/**
 * If `content` contains a Scenario Outline + Examples table, returns one
 * CompiledScenario per data row with all <placeholder>s replaced.
 * Returns null when the content is not a Scenario Outline.
 */
export function compileScenarioOutline(content: string): CompiledScenario[] | null {
  const lines = content.split('\n');

  const outlineIdx = lines.findIndex((l) => /^\s*Scenario Outline\s*:/i.test(l));
  if (outlineIdx === -1) return null;

  const outlineTitleMatch = lines[outlineIdx].match(/^\s*Scenario Outline\s*:\s*(.+)/i);
  const outlineTitle = outlineTitleMatch ? outlineTitleMatch[1].trim() : 'Scenario';

  const examplesIdx = lines.findIndex((l, i) => i > outlineIdx && /^\s*Examples\s*:/i.test(l));
  if (examplesIdx === -1) return null;

  // Step lines between outline declaration and Examples:
  const stepLines = lines
    .slice(outlineIdx + 1, examplesIdx)
    .filter((l) => l.trim().length > 0);

  // Parse pipe-delimited rows from the Examples table
  const parseRow = (line: string) =>
    line.split('|').slice(1, -1).map((cell) => cell.trim());

  const tableLines = lines
    .slice(examplesIdx + 1)
    .filter((l) => l.trim().startsWith('|'));

  if (tableLines.length < 2) return null;

  const headers = parseRow(tableLines[0]);
  const rows = tableLines.slice(1).map(parseRow);

  return rows.map((row) => {
    const rowData: Record<string, string> = {};
    headers.forEach((h, i) => { rowData[h] = row[i] ?? ''; });

    const replace = (text: string) =>
      headers.reduce((t, h) => t.replaceAll(`<${h}>`, rowData[h]), text);

    return {
      title: replace(outlineTitle),
      steps: stepLines.map(replace),
      rowData,
    };
  });
}

/**
 * Injects `@tag1 @tag2 ...` on the line immediately before the first
 * Scenario / Scenario Outline keyword in the content.
 * If there are no tags or no Scenario line, the content is returned as-is.
 */
export function injectTagsIntoContent(content: string, tags: Tag[]): string {
  if (!tags || tags.length === 0) return content;

  const tagLine = tags.map((t) => `@${t.name}`).join(' ');
  const lines = content.split('\n');
  const scenarioIdx = lines.findIndex((l) => /^\s*(Scenario Outline|Scenario)\s*:/i.test(l));

  if (scenarioIdx === -1) return content;

  lines.splice(scenarioIdx, 0, tagLine);
  return lines.join('\n');
}
