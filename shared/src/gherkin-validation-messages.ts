/**
 * Turns Cucumber parser / validation strings into copy users can act on.
 * Used by backend scan + save and the frontend test-case form.
 */

/**
 * Drop tag-only lines that sit at the end of stored scenario content, plus the
 * blank lines around them. Folder import used to leave the next scenario's tags
 * there. A tag line followed by a step, table, or other Gherkin stays.
 * Does not mutate `content`.
 */
export function stripTrailingDanglingTagLines(content: string): string {
  const lines = content.split('\n');
  let last = lines.length - 1;
  while (last >= 0 && lines[last].trim() === '') last -= 1;
  let removed = false;
  while (last >= 0 && /^\s*@/.test(lines[last])) {
    removed = true;
    last -= 1;
    while (last >= 0 && lines[last].trim() === '') last -= 1;
  }
  if (!removed) return content;
  return lines.slice(0, last + 1).join('\n');
}

/** First 1-based line of a `@tag` placed after the Examples table (invalid Gherkin). */
export function findMisplacedTagAfterExamplesLine(content: string): number | null {
  const lines = content.split('\n');
  let examplesLine = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*Examples\s*:/i.test(lines[i])) examplesLine = i;
  }
  if (examplesLine < 0) return null;

  for (let i = examplesLine + 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('|')) continue;
    if (/^@\S+/.test(trimmed)) return i + 1;
    return null;
  }
  return null;
}

export function formatMisplacedTagAfterExamplesMessage(content: string, line: number): string {
  const tagToken = content.split('\n')[line - 1]?.trim().match(/^@\S+/)?.[0] ?? '@tag';
  return `Line ${line}: ${tagToken} is placed after the Examples table. Tags must go before the Scenario / Scenario Outline title, or on the line(s) immediately before "Examples:"—not after the table. Remove this line (you can use the Tags field above) or move the tag above the scenario.`;
}

export function humanizeGherkinValidationMessage(message: string, content?: string): string {
  const trimmed = message?.trim();
  if (!trimmed) return trimmed;

  if (trimmed.startsWith('Cannot save:') || trimmed.startsWith('Unclosed Doc String:')) {
    return trimmed;
  }
  if (/is placed after the Examples table/i.test(trimmed)) {
    return trimmed;
  }

  let body = trimmed;
  if (body.startsWith('Invalid Gherkin:')) {
    body = body.slice('Invalid Gherkin:'.length).trim();
  }
  if (body.startsWith('Invalid Scenario Outline:')) {
    body = body.slice('Invalid Scenario Outline:'.length).trim();
  }
  if (body.startsWith('Parser errors:')) {
    body = body.slice('Parser errors:'.length).trim();
  }

  const firstError = splitFirstParserError(body);
  if (firstError) {
    const contentLine = Math.max(1, firstError.line - 1);
    return formatParserDetail(contentLine, firstError.detail, content);
  }

  if (/unexpected end of file/i.test(body)) {
    return formatParserDetail(null, body, content);
  }

  return trimmed;
}

/** First `(line:col):` error. Later locations must not change how this one is labeled. */
function splitFirstParserError(body: string): { line: number; detail: string } | null {
  const match = body.match(/^\((\d+):(\d+)\):\s*/);
  if (!match) return null;
  const rest = body.slice(match[0].length);
  const nextLocation = rest.search(/\r?\n\(\d+:\d+\):/);
  const detail = (nextLocation === -1 ? rest : rest.slice(0, nextLocation)).trim();
  return { line: Number(match[1]), detail };
}

function quotedGotToken(detail: string): string | null {
  const match = detail.match(/got '([^']*)'/);
  return match ? match[1] : null;
}

function isDocStringDelimiter(got: string): boolean {
  const token = got.trim();
  return token === '"""' || token === '```' || token.startsWith('"""') || token.startsWith('```');
}

function formatParserDetail(contentLine: number | null, detail: string, content?: string): string {
  const linePrefix = contentLine != null ? `Line ${contentLine}: ` : '';
  const citedLine = content && contentLine != null ? content.split('\n')[contentLine - 1] ?? '' : '';
  const got = quotedGotToken(detail);
  const foundTag = (got != null && /^\s*@/.test(got)) || /^\s*@/.test(citedLine);

  if (/unexpected end of file/i.test(detail)) {
    if (content) {
      const misplacedLine = findMisplacedTagAfterExamplesLine(content);
      if (misplacedLine) return formatMisplacedTagAfterExamplesMessage(content, misplacedLine);
    }
    return `${linePrefix}This scenario looks unfinished—the text ends before Gherkin is complete. Check for an unclosed Doc String (""" or \`\`\`), a step that was cut off, or missing lines after your last step.`;
  }

  if (foundTag) {
    if (content) {
      const misplacedLine = findMisplacedTagAfterExamplesLine(content);
      if (misplacedLine && (contentLine == null || contentLine === misplacedLine)) {
        return formatMisplacedTagAfterExamplesMessage(content, misplacedLine);
      }
    }
    return `${linePrefix}A tag line (starting with @) is in the wrong place. Tags belong before the Scenario / Scenario Outline, or right before "Examples:"—not after steps or the Examples table.`;
  }

  if (got != null && isDocStringDelimiter(got)) {
    return `${linePrefix}A Doc String is not allowed on this line. Put """ or \`\`\` on its own line immediately after a step, and close it with the same marker.`;
  }

  if (/inconsistent cell count within the table/i.test(detail)) {
    return `${linePrefix}This table row has a different number of cells than the header row.`;
  }

  if (got != null) {
    return `${linePrefix}"${got}" is not a Gherkin line. Use a step (Given, When, Then, And, But), a "|" table row, a "#" comment, or a tag on its own line.`;
  }

  const simplified = detail
    .replace(/^expected:\s*/i, 'Expected ')
    .replace(/,\s*got\s*/i, ', but found ')
    .replace(/#(\w+)/g, '$1');

  return `${linePrefix}Gherkin syntax is invalid—${simplified.charAt(0).toLowerCase()}${simplified.slice(1)}`;
}
