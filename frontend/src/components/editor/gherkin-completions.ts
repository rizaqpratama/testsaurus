import { CompletionContext, CompletionResult } from '@codemirror/autocomplete';

const blockKeywords = [
  { label: 'Feature: ', detail: 'Feature block', info: 'Describes a feature of the system' },
  { label: 'Background:\n  ', detail: 'Background block', info: 'Steps run before each scenario' },
  { label: 'Scenario: ', detail: 'Scenario', info: 'A single test scenario' },
  { label: 'Scenario Outline: ', detail: 'Scenario Outline', info: 'Parameterized scenario' },
  { label: 'Examples:\n  | ', detail: 'Examples table', info: 'Data table for Scenario Outline' },
  { label: 'Rule: ', detail: 'Rule block', info: 'Groups related scenarios' },
];

const stepKeywords = [
  { label: 'Given ', detail: 'Given step', info: 'Describes initial context' },
  { label: 'When ', detail: 'When step', info: 'Describes an action' },
  { label: 'Then ', detail: 'Then step', info: 'Describes expected outcome' },
  { label: 'And ', detail: 'And step', info: 'Adds to previous step' },
  { label: 'But ', detail: 'But step', info: 'Negative continuation' },
];

export function gherkinCompletions(context: CompletionContext): CompletionResult | null {
  const line = context.state.doc.lineAt(context.pos);
  const lineText = line.text;
  const trimmed = lineText.trimStart();

  // Only show completions at the start of the line or after whitespace
  const wordStart = lineText.length - trimmed.length;
  const textBeforeCursor = lineText.slice(0, context.pos - line.from);
  const trimmedBefore = textBeforeCursor.trimStart();

  if (trimmedBefore.length === 0 || /^\s+$/.test(textBeforeCursor)) {
    return {
      from: line.from + wordStart,
      options: [...blockKeywords, ...stepKeywords],
    };
  }

  // Autocomplete step keywords mid-line if typing at start of content
  const match = context.matchBefore(/\w+/);
  if (!match) return null;

  const word = match.text.toLowerCase();
  const all = [...blockKeywords, ...stepKeywords];
  const filtered = all.filter((k) => k.label.toLowerCase().startsWith(word));

  if (filtered.length === 0) return null;

  return { from: match.from, options: filtered };
}
