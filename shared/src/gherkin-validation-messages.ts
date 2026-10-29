/**
 * Turns Cucumber parser / validation strings into copy users can act on.
 * Used by backend scan + save and the frontend test-case form.
 */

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

  const misplacedLine = content ? findMisplacedTagAfterExamplesLine(content) : null;
  if (misplacedLine && /unexpected end of file|#TagLine/i.test(trimmed)) {
    return formatMisplacedTagAfterExamplesMessage(content!, misplacedLine);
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

  const locationMatch = body.match(/^\((\d+):(\d+)\):\s*([\s\S]+)$/);
  if (locationMatch) {
    const parserLine = Number(locationMatch[1]);
    const detail = locationMatch[3].trim();
    const contentLine = Math.max(1, parserLine - 1);
    return formatParserDetail(contentLine, detail);
  }

  if (/unexpected end of file/i.test(body)) {
    return formatParserDetail(null, body);
  }

  return trimmed;
}

function formatParserDetail(contentLine: number | null, detail: string): string {
  const linePrefix = contentLine != null ? `Line ${contentLine}: ` : '';

  if (/unexpected end of file/i.test(detail)) {
    return `${linePrefix}This scenario looks unfinished—the text ends before Gherkin is complete. Check for an unclosed Doc String (""" or \`\`\`), a step that was cut off, or missing lines after your last step.`;
  }

  if (/expected.*#TagLine/i.test(detail) || /#TagLine/i.test(detail)) {
    return `${linePrefix}A tag line (starting with @) is in the wrong place. Tags belong before the Scenario / Scenario Outline, or right before "Examples:"—not after steps or the Examples table.`;
  }

  if (/expected.*#DocString/i.test(detail) || /doc string/i.test(detail)) {
    return `${linePrefix}Doc String syntax is incomplete. After a step, open with """ or \`\`\` on its own line, add the body, then close with the same marker on its own line.`;
  }

  if (/expected.*#Examples/i.test(detail)) {
    return `${linePrefix}Examples table syntax looks wrong. Use "Examples:" followed by a pipe table with a header row and at least one data row.`;
  }

  if (/expected.*#StepLine/i.test(detail)) {
    return `${linePrefix}A step line is missing or mis-indented. Steps must start with Given, When, Then, And, or But (usually indented under the scenario).`;
  }

  const simplified = detail
    .replace(/^expected:\s*/i, 'Expected ')
    .replace(/,\s*got\s*/i, ', but found ')
    .replace(/#(\w+)/g, '$1');

  return `${linePrefix}Gherkin syntax is invalid—${simplified.charAt(0).toLowerCase()}${simplified.slice(1)}`;
}
