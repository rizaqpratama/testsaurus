import type { SnapshotStep } from '@testsaurus/shared';
import { humanizeGherkinValidationMessage, findMisplacedTagAfterExamplesLine, formatMisplacedTagAfterExamplesMessage } from '@testsaurus/shared';
import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';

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

export interface ExpandedOutlineRow {
  outlineIdx: number;
  sourcePosition: number;
  exampleValues: Record<string, string>;
  title: string;
  rawContent: string;
  steps: SnapshotStep[];
}

export interface ExpandedScenarioOutline {
  sourceTitle: string;
  rows: ExpandedOutlineRow[];
}

export class ScenarioOutlineExpansionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScenarioOutlineExpansionError';
  }
}

export interface UnclosedDocStringLocation {
  /** 1-based line number of the opening delimiter line */
  line: number;
  delimiter: '"""' | '```';
}

/** Line indexes (0-based) that sit inside a step Doc String body (not delimiter lines). */
export function docStringBodyLineIndexes(content: string): Set<number> {
  const lines = content.split('\n');
  const inside = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*(Given|When|Then|And|But)\s+/i.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && /^\s*\|/.test(lines[j])) j++;
    const docStart = lines[j]?.match(/^\s*("""|```)\s*(.*)$/);
    if (!docStart) continue;
    const delimiter = docStart[1] as '"""' | '```';
    const endPattern = new RegExp(`^\\s*${escapeRegex(delimiter)}\\s*$`);
    j += 1;
    while (j < lines.length && !endPattern.test(lines[j])) {
      inside.add(j);
      j += 1;
    }
    if (j < lines.length && endPattern.test(lines[j])) {
      i = j;
    } else {
      for (let k = j; k < lines.length; k++) inside.add(k);
      i = lines.length;
    }
  }
  return inside;
}

export function findUnclosedDocString(content: string): UnclosedDocStringLocation | null {
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*(Given|When|Then|And|But)\s+/i.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && /^\s*\|/.test(lines[j])) j++;
    const docStart = lines[j]?.match(/^\s*("""|```)\s*(.*)$/);
    if (!docStart) continue;
    const delimiter = docStart[1] as '"""' | '```';
    const endPattern = new RegExp(`^\\s*${escapeRegex(delimiter)}\\s*$`);
    const openLine = j;
    j += 1;
    let closed = false;
    while (j < lines.length) {
      if (endPattern.test(lines[j])) {
        closed = true;
        break;
      }
      j += 1;
    }
    if (!closed) {
      return { line: openLine + 1, delimiter };
    }
    if (j > i) i = j;
  }
  return null;
}

function collectAnglePlaceholders(text: string): Set<string> {
  const names = new Set<string>();
  for (const match of text.matchAll(/<([^>]+)>/g)) {
    names.add(match[1]);
  }
  return names;
}

function scenarioOutlineHasPlaceholders(scenario: any): boolean {
  const chunks: string[] = [scenario.name ?? ''];
  for (const step of scenario.steps ?? []) {
    chunks.push(step.text ?? '');
    if (step.docString?.content) chunks.push(step.docString.content);
    if (step.argument?.rows) {
      for (const row of step.argument.rows) {
        for (const cell of row.cells ?? []) chunks.push(cell.value ?? '');
      }
    }
  }
  return collectAnglePlaceholders(chunks.join('\n')).size > 0;
}

function assertParsableGherkinScenario(content: string): void {
  try {
    const parser = new Parser(
      new AstBuilder(IdGenerator.uuid()),
      new GherkinClassicTokenMatcher(),
    );
    parser.parse(`Feature: Test case validation\n${content}`);
  } catch (error: any) {
    throw new ScenarioOutlineExpansionError(
      humanizeGherkinValidationMessage(`Invalid Gherkin: ${error?.message ?? error}`),
    );
  }
}

/**
 * Validates stored test-case Gherkin before save or run expansion.
 * Throws {@link ScenarioOutlineExpansionError} with an actionable message.
 */
export function validateTestCaseGherkinContent(content: string): void {
  if (!content?.trim()) return;

  const misplacedTagLine = findMisplacedTagAfterExamplesLine(content);
  if (misplacedTagLine) {
    throw new ScenarioOutlineExpansionError(formatMisplacedTagAfterExamplesMessage(content, misplacedTagLine));
  }

  const unclosed = findUnclosedDocString(content);
  if (unclosed) {
    const closing = unclosed.delimiter === '"""' ? 'triple quotes' : 'triple backticks';
    throw new ScenarioOutlineExpansionError(
      `Unclosed Doc String: add closing ${closing} before Examples or end of scenario (opened on line ${unclosed.line}).`,
    );
  }

  const isOutline = /^\s*Scenario Outline\s*:/im.test(content);
  if (!isOutline) {
    assertParsableGherkinScenario(content);
    return;
  }

  let document: any;
  try {
    document = parseScenarioDocument(content);
  } catch (error: any) {
    throw new ScenarioOutlineExpansionError(`Invalid Scenario Outline: ${error?.message ?? error}`);
  }
  const scenarios = (document.feature?.children ?? [])
    .map((child: any) => child.scenario)
    .filter(Boolean);
  if (scenarios.length !== 1 || scenarios[0].keyword !== 'Scenario Outline') {
    throw new ScenarioOutlineExpansionError('A test case snapshot must contain exactly one Scenario Outline');
  }
  const scenario = scenarios[0];
  const examples = scenario.examples ?? [];
  const rowCount = examples.reduce((sum: number, block: any) => sum + (block.tableBody?.length ?? 0), 0);
  const hasPlaceholders = scenarioOutlineHasPlaceholders(scenario);
  if (hasPlaceholders && rowCount === 0) {
    const sample = [...collectAnglePlaceholders(scenario.name ?? '')][0]
      ?? [...collectAnglePlaceholders((scenario.steps ?? []).map((s: any) => s.text).join('\n'))][0]
      ?? 'placeholder';
    throw new ScenarioOutlineExpansionError(
      `Cannot save: placeholder <${sample}> requires a matching Examples column and at least one Examples row.`,
    );
  }
  if (rowCount > 0 || hasPlaceholders) {
    expandScenarioOutline(content);
  }
}

/** Returns a validation message for invalid content, or null when valid or empty. */
export function getTestCaseGherkinValidationMessage(content: string): string | null {
  try {
    validateTestCaseGherkinContent(content ?? '');
    return null;
  } catch (error) {
    if (error instanceof ScenarioOutlineExpansionError) {
      return humanizeGherkinValidationMessage(error.message, content ?? '');
    }
    throw error;
  }
}

function parseScenarioDocument(content: string): any {
  // Some legacy imports left tags for the next scenario at the end of the
  // stored snapshot. They are not valid without a following scenario and are
  // already preserved separately in snapshotTags, so exclude that suffix
  // from AST parsing without mutating the immutable raw snapshot.
  const parseLines = content.split('\n');
  let last = parseLines.length - 1;
  while (last >= 0 && parseLines[last].trim() === '') last -= 1;
  let removedDanglingTags = false;
  while (last >= 0 && /^\s*@/.test(parseLines[last])) {
    parseLines.splice(last, 1);
    removedDanglingTags = true;
    last -= 1;
    while (last >= 0 && parseLines[last].trim() === '') last -= 1;
  }
  if (removedDanglingTags) parseLines.splice(last + 1);
  const parser = new Parser(
    new AstBuilder(IdGenerator.uuid()),
    new GherkinClassicTokenMatcher(),
  );
  return parser.parse(`Feature: Test run snapshot\n${parseLines.join('\n')}`);
}

function normalizedPlaceholderName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function substitutePlaceholders(
  value: string,
  values: Map<string, string>,
  legacyPlaceholderAliases: boolean,
): string {
  const resolved = value.replace(/<([^>]+)>/g, (placeholder, name: string) =>
    values.has(name)
      ? values.get(name)!
      : legacyPlaceholderAliases
        ? [...values.entries()].find(([header]) => normalizedPlaceholderName(header) === normalizedPlaceholderName(name))?.[1] ?? placeholder
        : placeholder,
  );
  const unresolved = resolved.match(/<[^>]+>/);
  if (unresolved) {
    throw new ScenarioOutlineExpansionError(`No Examples value was supplied for placeholder ${unresolved[0]}`);
  }
  return resolved;
}

/**
 * Expands the single Scenario Outline stored by a test case into immutable,
 * regular Scenario snapshots. Examples rows are traversed across all blocks
 * in source order. Row identity is always the global zero-based position.
 */
export function expandScenarioOutline(
  content: string,
  options: { legacyPlaceholderAliases?: boolean } = {},
): ExpandedScenarioOutline | null {
  if (!content || !/^\s*Scenario Outline\s*:/im.test(content)) return null;

  let document: any;
  try {
    document = parseScenarioDocument(content);
  } catch (error: any) {
    throw new ScenarioOutlineExpansionError(`Invalid Scenario Outline: ${error?.message ?? error}`);
  }
  const scenarios = (document.feature?.children ?? [])
    .map((child: any) => child.scenario)
    .filter(Boolean);
  if (scenarios.length !== 1 || scenarios[0].keyword !== 'Scenario Outline') {
    throw new ScenarioOutlineExpansionError('A test case snapshot must contain exactly one Scenario Outline');
  }
  const scenario = scenarios[0];
  const examples = scenario.examples ?? [];
  if (examples.some((block: any) => block.tableHeader?.cells?.some((cell: any) => cell.value === '_idx'))) {
    throw new ScenarioOutlineExpansionError('Examples _idx overrides are no longer supported. Remove _idx and use positional rows, or flatten rows into Scenario blocks tagged @REF#IDX.');
  }
  const rowCount = examples.reduce((sum: number, block: any) => sum + (block.tableBody?.length ?? 0), 0);
  if (rowCount === 0) return { sourceTitle: scenario.name, rows: [] };

  const sourceLines = content.split('\n');
  const examplesStartLines = new Set<number>();
  for (const block of examples) {
    const taggedStart = block.tags?.length
      ? Math.min(...block.tags.map((tag: any) => tag.location.line - 2))
      : block.location.line - 2;
    examplesStartLines.add(taggedStart);
  }
  const firstExamplesLine = Math.min(...examplesStartLines);
  const scenarioLines = sourceLines.slice(0, firstExamplesLine);
  const headingIndex = scenarioLines.findIndex((line) => /^\s*Scenario Outline\s*:/i.test(line));
  if (headingIndex < 0) throw new ScenarioOutlineExpansionError('Scenario Outline heading was not found');

  const rows: ExpandedOutlineRow[] = [];
  let sourcePosition = 0;
  for (const block of examples) {
    const headers = (block.tableHeader?.cells ?? []).map((cell: any) => cell.value as string);
    if (!headers.length) throw new ScenarioOutlineExpansionError('Every Examples block must have a header row');
    if (new Set(headers).size !== headers.length) {
      throw new ScenarioOutlineExpansionError('Examples headers must be unique within a block');
    }
    for (const tableRow of block.tableBody ?? []) {
      const cells = tableRow.cells ?? [];
      if (cells.length !== headers.length) {
        throw new ScenarioOutlineExpansionError('Every Examples row must have the same number of cells as its header');
      }
      const values = new Map<string, string>();
      headers.forEach((header: string, index: number) => values.set(header, cells[index].value));
      const outlineIdx = sourcePosition;

      const resolvedLines = scenarioLines.map((line, index) => {
        const regularScenario = index === headingIndex
          ? line.replace(/Scenario Outline\s*:/i, 'Scenario:')
          : line;
        return substitutePlaceholders(regularScenario, values, options.legacyPlaceholderAliases === true);
      });
      const rawContent = resolvedLines.join('\n').trimEnd();
      const heading = resolvedLines[headingIndex].match(/^\s*Scenario\s*:\s*(.*)$/i);
      rows.push({
        outlineIdx,
        sourcePosition,
        exampleValues: Object.fromEntries(values),
        title: heading?.[1]?.trim() ?? substitutePlaceholders(scenario.name, values, options.legacyPlaceholderAliases === true),
        rawContent,
        steps: parseStepsWithTables(rawContent),
      });
      sourcePosition += 1;
    }
  }
  return { sourceTitle: scenario.name, rows };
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

  const docBodyLines = docStringBodyLineIndexes(content);
  const examplesIdx = lines.findIndex(
    (l, i) => i > outlineIdx && /^\s*Examples\s*:/i.test(l) && !docBodyLines.has(i),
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
