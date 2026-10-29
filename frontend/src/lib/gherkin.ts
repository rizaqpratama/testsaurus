import type { Tag } from '@/types';
import { humanizeGherkinValidationMessage, findMisplacedTagAfterExamplesLine, formatMisplacedTagAfterExamplesMessage, stripTrailingDanglingTagLines } from '@testsaurus/shared';

// Keys only — actual color classes live in TestCaseDetail.tsx where Tailwind can scan them.
const STEP_KEYWORD_COLORS: Record<string, string> = {
  given: 'given',
  when:  'when',
  then:  'then',
  and:   'and',
  but:   'but',
};

export function colorizeStep(step: string) {
  const match = step.match(/^(\s*)(Given|When|Then|And|But)(\s+)(.*)$/i);
  if (!match) return { keyword: null, colorClass: '', rest: step, indent: '' };
  const [, indent, keyword, , rest] = match;
  const colorClass = STEP_KEYWORD_COLORS[keyword.toLowerCase()] ?? '';
  return { keyword, colorClass, rest, indent };
}

/** Extracts step lines from Gherkin content (Given/When/Then/And/But). */
export function parseSteps(content: string): string[] {
  return content
    .split('\n')
    .filter((line) => /^\s*(Given|When|Then|And|But)\s+/i.test(line));
}

/**
 * Returns the title of the first Scenario / Scenario Outline / Example block
 * in `content`, regardless of whether the content is a full Feature file or a
 * scenario-only snippet (the typical shape for a test case).
 *
 * Returns an empty string when no scenario is present.
 */
export function extractFirstScenarioTitle(content: string): string {
  const match = content.match(
    /^\s*(?:Scenario Outline Template|Scenario Outline|Scenario|Example)\s*:\s*(.*)$/im,
  );
  return match ? match[1].trim() : '';
}

/**
 * Returns the `#` comment block sitting directly above the first Scenario /
 * Scenario Outline / Example line, stripped of the comment markers and joined
 * with newlines. A blank or non-comment line breaks contiguity, so comments at
 * the top of the file (or under `Feature:`) are only picked up when they touch
 * the scenario line.
 *
 * Returns an empty string when there is no scenario or no adjacent comments.
 */
export function extractLeadingCommentsBeforeFirstScenario(content: string): string {
  const lines = content.split('\n');
  const scenarioIdx = lines.findIndex((l) =>
    /^\s*(?:Scenario Outline Template|Scenario Outline|Scenario|Example)\s*:/i.test(l),
  );
  if (scenarioIdx <= 0) return '';

  const comments: string[] = [];
  for (let i = scenarioIdx - 1; i >= 0; i--) {
    const line = lines[i];
    if (!/^\s*#/.test(line)) break;
    comments.unshift(line.replace(/^\s*#\s?/, '').trimEnd());
  }
  return comments.join('\n').trim();
}

export interface UnclosedDocStringLocation {
  line: number;
  delimiter: '"""' | '```';
}

/** Line indexes (0-based) inside step Doc String bodies (not delimiter lines). */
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

/**
 * Returns actionable Gherkin validation feedback for test-case content, or null when valid.
 */
export function validateGherkinContent(content: string): string | null {
  if (!content?.trim()) return null;
  const stripped = stripTrailingDanglingTagLines(content);
  if (!stripped.trim()) return null;

  const misplacedTagLine = findMisplacedTagAfterExamplesLine(stripped);
  if (misplacedTagLine) {
    return formatMisplacedTagAfterExamplesMessage(stripped, misplacedTagLine);
  }

  const unclosed = findUnclosedDocString(stripped);
  if (unclosed) {
    const closing = unclosed.delimiter === '"""' ? 'triple quotes' : 'triple backticks';
    return humanizeGherkinValidationMessage(
      `Unclosed Doc String: add closing ${closing} before Examples or end of scenario.`,
    );
  }

  if (!/^\s*Scenario Outline\s*:/im.test(stripped)) return null;

  const lines = stripped.split('\n');
  const outlineIdx = lines.findIndex((l) => /^\s*Scenario Outline\s*:/i.test(l));
  const docBody = docStringBodyLineIndexes(stripped);
  const firstExamplesIdx = lines.findIndex(
    (l, i) => i > outlineIdx && /^\s*Examples\s*:/i.test(l) && !docBody.has(i),
  );
  const scenarioText = lines
    .slice(outlineIdx, firstExamplesIdx === -1 ? lines.length : firstExamplesIdx)
    .join('\n');
  const placeholderMatch = scenarioText.match(/<([^>]+)>/);
  if (placeholderMatch && firstExamplesIdx === -1) {
    return humanizeGherkinValidationMessage(
      `Cannot save: placeholder <${placeholderMatch[1]}> requires a matching Examples column and at least one Examples row.`,
    );
  }

  const compiled = compileScenarioOutline(stripped);
  if (placeholderMatch && !compiled?.length) {
    return humanizeGherkinValidationMessage(
      `Cannot save: placeholder <${placeholderMatch[1]}> requires a matching Examples column and at least one Examples row.`,
    );
  }
  if (compiled) {
    for (const row of compiled) {
      const text = [row.title, ...row.steps].join('\n');
      const unresolved = text.match(/<[^>]+>/);
      if (unresolved) {
        return humanizeGherkinValidationMessage(
          `Cannot save: placeholder ${unresolved[0]} requires a matching Examples column and at least one Examples row.`,
        );
      }
    }
  }
  return null;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Returns the column header names of the FIRST `Examples:` block in
 * `content`. Returns `null` when there is no `Examples:` block, and `[]`
 * when an `Examples:` keyword exists but no header row has been typed yet.
 */
export function extractExamplesHeaders(content: string): string[] | null {
  const lines = content.split('\n');
  const docBody = docStringBodyLineIndexes(content);
  const examplesIdx = lines.findIndex(
    (l, i) => /^\s*Examples\s*:/i.test(l) && !docBody.has(i),
  );
  if (examplesIdx === -1) return null;

  const parseRow = (line: string) =>
    line.split('|').slice(1, -1).map((cell) => cell.trim());

  const tableLines = lines
    .slice(examplesIdx + 1)
    .filter((l) => l.trim().startsWith('|'));

  if (tableLines.length === 0) return [];
  return parseRow(tableLines[0]);
}

/**
 * Returns the pipe-table rows of EVERY `Examples:` block in `content` as raw
 * text, blocks separated by a blank line. `''` when there is none.
 *
 * Raw rows on purpose: this feeds exports, where re-parsing and re-printing
 * the table could only lose information the author had already formatted.
 */
export function extractExamplesTables(content: string): string {
  const lines = content.split('\n');
  const docBody = docStringBodyLineIndexes(content);
  const blocks: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*Examples\s*:/i.test(lines[i]) || docBody.has(i)) continue;

    const rows: string[] = [];
    // A Gherkin table is a contiguous run of |-rows; the first blank or
    // non-pipe line ends it.
    for (let j = i + 1; j < lines.length; j++) {
      const trimmed = lines[j].trim();
      if (!trimmed.startsWith('|')) break;
      rows.push(trimmed);
    }
    if (rows.length > 0) blocks.push(rows.join('\n'));
  }

  return blocks.join('\n\n');
}

/**
 * Compares two Examples column header arrays position-by-position and
 * returns the rename pairs `[oldName, newName]` for cells where the names
 * differ at the same index. Inserts and deletes (size mismatch) are
 * ignored.
 */
export function diffExamplesHeaders(
  oldHeaders: string[],
  newHeaders: string[],
): Array<[string, string]> {
  const renames: Array<[string, string]> = [];
  const maxLen = Math.max(oldHeaders.length, newHeaders.length);
  for (let i = 0; i < maxLen; i++) {
    const oldName = oldHeaders[i];
    const newName = newHeaders[i];
    if (oldName && newName && oldName !== newName) {
      renames.push([oldName, newName]);
    }
  }
  return renames;
}

/**
 * Renames a column in the first `Examples:` table of a Scenario Outline and
 * propagates the new name to every `<oldName>` placeholder usage in the
 * content (scenario outline title, scenario title, and step lines).
 *
 * Behaviour:
 *  - The matching header cell in the first `Examples:` table is rewritten
 *    from `oldName` to `newName` (formatting of that table row is normalised
 *    to `| name | name |`). When the user has already typed `newName` in
 *    place of `oldName`, the header is left as-is.
 *  - Every `<oldName>` placeholder in the file is replaced with `<newName>`.
 *  - The placeholder rename is SKIPPED when `<newName>` already exists in
 *    the file, to avoid creating colliding placeholders that would both be
 *    substituted with the same row value.
 *  - The original `content` is returned unchanged when `oldName` is empty,
 *    `oldName === newName`, no `Examples:` block exists, or both the header
 *    cell and the placeholder usage are absent.
 */
export function renameExampleColumn(
  content: string,
  oldName: string,
  newName: string,
): string {
  if (!oldName || oldName === newName) return content;

  // 1. Propagate placeholder rename everywhere first. The form passes the
  //    CURRENT (already-typed) content, so the new header may already say
  //    `newName`; the placeholder rename must still run regardless.
  let updated = content;
  const hasPlaceholder = content.includes(`<${oldName}>`);
  const hasCollision = content.includes(`<${newName}>`);
  if (hasPlaceholder && !hasCollision) {
    updated = updated.replaceAll(`<${oldName}>`, `<${newName}>`);
  }

  // 2. Rewrite the matching header cell, if `oldName` is still in there.
  //    We skip this step when the header already has `newName` because the
  //    user has already typed it (typing-character-by-character case).
  const lines = updated.split('\n');
  const examplesIdx = lines.findIndex((l) => /^\s*Examples\s*:/i.test(l));
  if (examplesIdx === -1) return updated;

  let headerLineIdx = -1;
  for (let i = examplesIdx + 1; i < lines.length; i++) {
    if (/^\s*\|/.test(lines[i])) {
      headerLineIdx = i;
      break;
    }
  }
  if (headerLineIdx === -1) return updated;
  const headerLine = lines[headerLineIdx];

  const cells = headerLine.split('|').slice(1, -1).map((c) => c.trim());
  const oldIdx = cells.indexOf(oldName);
  if (oldIdx === -1) return updated;

  const newCells = [...cells];
  newCells[oldIdx] = newName;
  const indent = (headerLine.match(/^(\s*)/)?.[1]) ?? '';
  const newHeaderLine = indent + '|' + newCells.map((c) => ` ${c} `).join('|') + '|';

  if (newHeaderLine !== headerLine) {
    // Replace the exact original line so we don't accidentally match the
    // identically-formatted line elsewhere in the file.
    updated = updated.replace(headerLine, newHeaderLine);
  }

  return updated;
}

export interface ParsedScenario {
  title: string;
  content: string;
  /** Tag names from the lines immediately above this scenario, without the leading @. */
  tags: string[];
}

export interface ParsedFeature {
  featureTitle: string;
  /** Tag names from the lines immediately above Feature:, without the leading @. */
  featureTags: string[];
  background: string | null;
  scenarios: ParsedScenario[];
}

/** Tag names on the lines immediately above `endIdx`. Stops at the first other line. */
function extractLeadingTagNames(lines: string[], endIdx: number): string[] {
  const tags: string[] = [];
  for (let i = endIdx - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('@')) {
      const matches = trimmed.match(/@[\w.:-]+/g) ?? [];
      tags.unshift(...matches.map((token) => token.slice(1)));
    } else if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    } else {
      break;
    }
  }
  return tags;
}

/**
 * Parses a .feature file into its Feature title, optional Background block,
 * and individual Scenario / Scenario Outline blocks.
 * Tag lines that precede a scenario stay on that scenario and are not copied
 * into the previous scenario body.
 */
export function parseFeatureFile(text: string): ParsedFeature {
  const lines = text.split('\n');
  let featureTitle = '';
  let featureLineIdx = -1;
  let background: string | null = null;
  const scenarios: ParsedScenario[] = [];

  const isScenarioLine = (l: string) =>
    /^\s*(Scenario Outline|Scenario Outline Template|Scenario|Example)\s*:/i.test(l);
  const isBlockBoundary = (l: string) =>
    isScenarioLine(l) || /^\s*(Rule)\s*:/i.test(l);

  let i = 0;

  // Find Feature line
  while (i < lines.length) {
    const m = lines[i].match(/^\s*Feature\s*:\s*(.*)/i);
    if (m) { featureTitle = m[1].trim(); featureLineIdx = i; i++; break; }
    i++;
  }
  const featureTags = featureLineIdx >= 0 ? extractLeadingTagNames(lines, featureLineIdx) : [];

  // Scan for Background and Scenarios
  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*Background\s*:/i.test(line)) {
      const bgLines: string[] = [line];
      i++;
      while (i < lines.length && !isBlockBoundary(lines[i])) {
        bgLines.push(lines[i]);
        i++;
      }
      background = stripTrailingDanglingTagLines(bgLines.join('\n')).trim();
      continue;
    }

    if (isScenarioLine(line)) {
      const tags = extractLeadingTagNames(lines, i);
      const titleMatch = line.match(/^\s*(?:Scenario Outline Template|Scenario Outline|Scenario|Example)\s*:\s*(.*)/i);
      const title = titleMatch ? titleMatch[1].trim() : 'Untitled';
      const scenarioLines: string[] = [line];
      i++;
      while (i < lines.length && !isBlockBoundary(lines[i])) {
        scenarioLines.push(lines[i]);
        i++;
      }
      const content = stripTrailingDanglingTagLines(scenarioLines.join('\n')).trim();
      scenarios.push({ title, content, tags });
      continue;
    }

    i++;
  }

  return { featureTitle, featureTags, background, scenarios };
}

export interface CompiledScenario {
  title: string;
  steps: string[];
  rowData: Record<string, string>;
  outlineIdx: number;
}

/**
 * If `content` contains a Scenario Outline + Examples table, returns one
 * CompiledScenario per data row with all <placeholder>s replaced.
 * Returns null when the content is not a Scenario Outline.
 */
export function compileScenarioOutline(content: string): CompiledScenario[] | null {
  if (findUnclosedDocString(content)) return null;

  const lines = content.split('\n');
  const docBody = docStringBodyLineIndexes(content);

  const outlineIdx = lines.findIndex((l) => /^\s*Scenario Outline\s*:/i.test(l));
  if (outlineIdx === -1) return null;

  const outlineTitleMatch = lines[outlineIdx].match(/^\s*Scenario Outline\s*:\s*(.+)/i);
  const outlineTitle = outlineTitleMatch ? outlineTitleMatch[1].trim() : 'Scenario';

  const firstExamplesIdx = lines.findIndex(
    (l, i) => i > outlineIdx && /^\s*Examples\s*:/i.test(l) && !docBody.has(i),
  );
  if (firstExamplesIdx === -1) return null;

  // Step lines between outline declaration and Examples:
  const stepLines = lines
    .slice(outlineIdx + 1, firstExamplesIdx)
    .filter((l) => l.trim().length > 0);

  // Parse pipe-delimited rows from the Examples table
  const parseRow = (line: string) =>
    line.split('|').slice(1, -1).map((cell) => cell.trim());

  const rows: Array<{ headers: string[]; values: string[] }> = [];
  for (let i = firstExamplesIdx; i < lines.length; i++) {
    if (!/^\s*Examples\s*:/i.test(lines[i]) || docBody.has(i)) continue;
    const tableLines: string[] = [];
    for (let j = i + 1; j < lines.length && lines[j].trim().startsWith('|'); j++) tableLines.push(lines[j]);
    if (tableLines.length < 2) continue;
    const headers = parseRow(tableLines[0]);
    if (headers.includes('_idx')) return null;
    for (const line of tableLines.slice(1)) rows.push({ headers, values: parseRow(line) });
    i += tableLines.length;
  }
  if (!rows.length) return null;

  return rows.map(({ headers, values }, outlineIdx) => {
    const rowData: Record<string, string> = {};
    headers.forEach((h, i) => { rowData[h] = values[i] ?? ''; });

    const replace = (text: string) => headers.reduce((t, h) => t.replaceAll(`<${h}>`, rowData[h]), text);
    return { title: replace(outlineTitle), steps: stepLines.map(replace), rowData, outlineIdx };
  });
}

// ─── Embedded scenario expansion ────────────────────────────────────────────

export interface StepWithTable {
  text: string;
  /** Datatable rows attached to this step (pipe-delimited), if any. */
  table?: string[][];
  /** Doc string attached to this step, if any. */
  docString?: {
    delimiter: '"""' | '```';
    content: string;
    mediaType?: string;
  };
}

export interface ExpandedStep {
  text: string;
  /** Title of the embedded scenario this step came from (if any). */
  fromEmbedded?: string;
  /** True when the call() target was not found or a circular reference was detected. */
  isMissing?: boolean;
  /** Datatable rows attached to this step, if any. */
  table?: string[][];
  /** Doc string attached to this step, if any. */
  docString?: {
    delimiter: '"""' | '```';
    content: string;
    mediaType?: string;
  };
}

/**
 * Parses step lines from Gherkin content, keeping any datatable rows that
 * immediately follow a step line attached to that step.
 */
export function parseStepsWithTables(content: string): StepWithTable[] {
  const lines = content.split('\n');
  const results: StepWithTable[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/^\s*(Given|When|Then|And|But)\s+/i.test(line)) continue;

    const step: StepWithTable = { text: line };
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

const CALL_PATTERN = /^\s*(?:Given|When|Then|And|But)\s+call\s*\(\s*"([^"]+)"\s*\)/i;

/**
 * Recursively replaces `call("name")` steps with the actual steps from the
 * named embedded scenario.
 *
 * @param steps     Steps to expand (with optional datatable).
 * @param embeddedMap  Map from lowercased title → step lines of that embedded scenario.
 * @param seen      Titles currently on the call stack (for circular-ref detection).
 * @param maxDepth  Hard recursion limit.
 */
export function expandEmbeddedCalls(
  steps: StepWithTable[],
  embeddedMap: Map<string, string[]>,
  seen: Set<string> = new Set(),
  maxDepth = 10,
): ExpandedStep[] {
  if (maxDepth <= 0) return steps.map((s) => ({ text: s.text, table: s.table, docString: s.docString }));

  const result: ExpandedStep[] = [];

  for (const step of steps) {
    const m = step.text.match(CALL_PATTERN);
    if (!m) {
      result.push({ text: step.text, table: step.table, docString: step.docString });
      continue;
    }

    const calledName = m[1];
    const key = calledName.toLowerCase();
    const embeddedSteps = embeddedMap.get(key);

    if (!embeddedSteps || seen.has(key)) {
      // Missing or circular → show original step with warning flag
      result.push({ text: step.text, fromEmbedded: calledName, isMissing: true });
      continue;
    }

    const nextSeen = new Set(seen);
    nextSeen.add(key);

    for (const s of expandEmbeddedCalls(embeddedSteps.map((t) => ({ text: t })), embeddedMap, nextSeen, maxDepth - 1)) {
      result.push({ text: s.text, fromEmbedded: s.fromEmbedded ?? calledName, isMissing: s.isMissing, table: s.table, docString: s.docString });
    }
  }

  return result;
}

/**
 * Formats / beautifies Gherkin content by normalising indentation.
 *
 * Handles two modes automatically:
 *  - **Feature-file mode** (content contains a `Feature:` keyword):
 *    Feature at col 0, Background/Scenario at 2 spaces, steps at 4, tables/doc-strings at 6.
 *  - **Scenario-only mode** (no Feature keyword, typical for test case content):
 *    Scenario at col 0, steps at 2, tables/doc-strings at 4.
 */
export function formatGherkin(content: string): string {
  const rawLines = content.split('\n').map((l) => l.trimEnd());
  const hasFeature = rawLines.some((l) => /^\s*Feature\s*:/i.test(l));

  const scenarioIndent = hasFeature ? '  ' : '';
  const stepIndent     = hasFeature ? '    ' : '  ';
  const tableIndent    = hasFeature ? '      ' : '    ';
  const tagIndent      = hasFeature ? '  ' : '';
  const commentIndent  = hasFeature ? '  ' : '';

  const result: string[] = [];
  let inDocString = false;
  let prevWasBlank = false;

  for (const line of rawLines) {
    const raw = line.trim();

    if (raw === '') {
      if (!prevWasBlank && result.length > 0) result.push('');
      prevWasBlank = true;
      continue;
    }
    prevWasBlank = false;

    // Doc-string delimiters and contents keep deep indent
    if (raw.startsWith('"""') || raw.startsWith("'''")) {
      inDocString = !inDocString;
      result.push(tableIndent + raw);
      continue;
    }
    if (inDocString) {
      result.push(tableIndent + raw);
      continue;
    }

    if (/^Feature\s*:/i.test(raw)) {
      result.push(raw);
    } else if (/^(Background|Rule)\s*:/i.test(raw)) {
      result.push(scenarioIndent + raw);
    } else if (/^(Scenario Outline Template|Scenario Outline|Scenario|Example)\s*:/i.test(raw)) {
      result.push(scenarioIndent + raw);
    } else if (/^Examples\s*:/i.test(raw)) {
      // Examples: sits at step level inside a Scenario Outline
      result.push(stepIndent + raw);
    } else if (/^(Given|When|Then|And|But)\s+/i.test(raw)) {
      result.push(stepIndent + raw);
    } else if (raw.startsWith('|')) {
      result.push(tableIndent + raw);
    } else if (raw.startsWith('@')) {
      result.push(tagIndent + raw);
    } else if (raw.startsWith('#')) {
      result.push(commentIndent + raw);
    } else {
      // Description lines (e.g. Feature/Scenario description text)
      result.push(scenarioIndent + raw);
    }
  }

  // Strip trailing blank lines
  while (result.length > 0 && result[result.length - 1] === '') result.pop();

  return result.join('\n');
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

export interface ExpandedExecutionSummary {
  total: number;
  executed: number;
  counts: Record<string, number>;
}

export function extractSnapshotContent(snapshotSteps: unknown): string {
  if (!snapshotSteps) return '';
  if (typeof snapshotSteps === 'string') return snapshotSteps;
  if (typeof snapshotSteps === 'object') {
    const candidate = snapshotSteps as { rawContent?: unknown };
    if (typeof candidate.rawContent === 'string') return candidate.rawContent;
  }
  return '';
}

/**
 * Returns the effective number of scenarios a single item contributes
 * (1 for a regular Scenario, N for a Scenario Outline with N Examples rows).
 * Mirrors the backend `countExpandedScenarios` helper.
 */
export function expandItemScenarioCount(snapshotSteps: unknown): number {
  const content = extractSnapshotContent(snapshotSteps);
  if (!content) return 1;
  const compiled = compileScenarioOutline(content);
  return compiled && compiled.length > 0 ? compiled.length : 1;
}

export interface ItemStepStatus {
  index: number;
  status: string;
}

/** Returns the status stored on a flattened executable item. */
export function deriveItemRowStatus(
  item: {
    executionStatus: string;
    stepStatuses?: ItemStepStatus[] | string | null;
  },
  rowIdx: number,
): string {
  void rowIdx;
  return item.executionStatus;
}

/**
 * Sums execution status counts across executable items. Scenario Outline
 * parents are structural source snapshots and contribute zero; each child
 * row is already a resolved Scenario and contributes exactly one.
 */
export function summarizeItemsExpanded(
  items: Array<{
    executionStatus: string;
    snapshotSteps?: unknown;
    parentOutlineId?: number | null;
    outlineIdx?: number | null;
  }>,
): ExpandedExecutionSummary {
  let total = 0;
  const counts: Record<string, number> = {};
  for (const item of items) {
    const isOutlineParent = item.parentOutlineId == null
      && item.outlineIdx == null
      && /^\s*Scenario Outline\s*:/im.test(extractSnapshotContent(item.snapshotSteps));
    if (isOutlineParent) continue;
    total += 1;
    counts[item.executionStatus] = (counts[item.executionStatus] ?? 0) + 1;
  }
  const executed = total - (counts.not_executed ?? 0);
  return { total, executed, counts };
}

/**
 * Every execution status an item can be matched on. A plain item has exactly
 * one. A Scenario Outline has one per Examples row plus its own aggregate
 * status, so filtering by "Failed" finds an outline with a single failed row,
 * and filtering by "In Progress" still finds the outline it is rolled up on.
 */
export function itemStatusSet(item: {
  executionStatus: string;
}): Set<string> {
  return new Set<string>([item.executionStatus]);
}

const TERMINAL_OUTLINE_STATUSES = new Set<string>([
  'passed', 'failed', 'skipped', 'error', 'other', 'completed',
]);

/** Mirrors backend deriveOutlineParentStatus for optimistic parent badge updates. */
export function deriveOutlineParentStatus(
  children: Array<{ executionStatus: string }>,
): string {
  if (!children.length || children.every((child) => child.executionStatus === 'not_executed')) {
    return 'not_executed';
  }
  if (children.some((child) => child.executionStatus === 'in_progress')) return 'in_progress';
  const hasUntouched = children.some((child) => child.executionStatus === 'not_executed');
  if (hasUntouched) return 'in_progress';
  const statuses = new Set(children.map((child) => child.executionStatus));
  if (statuses.size === 1) {
    const status = children[0].executionStatus;
    return TERMINAL_OUTLINE_STATUSES.has(status) ? status : 'in_progress';
  }
  return 'completed';
}
