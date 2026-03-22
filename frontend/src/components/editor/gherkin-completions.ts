import { CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import type { RefObject } from 'react';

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

export function createGherkinCompletions(stepsRef: RefObject<string[]>, embeddedRef: RefObject<string[]>) {
  return function gherkinCompletions(context: CompletionContext): CompletionResult | null {
    const line = context.state.doc.lineAt(context.pos);
    const lineText = line.text;
    const trimmed = lineText.trimStart();
    const indent = lineText.length - trimmed.length;
    const textBeforeCursor = lineText.slice(0, context.pos - line.from);
    const trimmedBefore = textBeforeCursor.trimStart();

    // CASE 0 — cursor is inside call("..."), show embedded scenario titles
    const callMatch = /call\("([^"]*)$/.exec(textBeforeCursor);
    if (callMatch) {
      const typed = callMatch[1];
      const titles = embeddedRef.current ?? [];
      const filtered = titles
        .filter((t) => t.toLowerCase().includes(typed.toLowerCase()))
        .map((t) => ({ label: t, detail: 'embedded scenario', apply: `${t}")` }));
      return filtered.length > 0
        ? { from: context.pos - typed.length, options: filtered }
        : null;
    }

    // CASE A — keyword already typed (e.g. "When the"), show step suggestions
    const keywordMatch = /^(Given|When|Then|And|But)(\s+)(.*)/i.exec(trimmed);
    if (keywordMatch) {
      const keyword = keywordMatch[1];
      const afterKeyword = keywordMatch[3];
      // Only show suggestions when cursor is past the keyword+space
      const keywordEnd = indent + keyword.length + keywordMatch[2].length;
      if (context.pos - line.from >= keywordEnd) {
        const steps = stepsRef.current ?? [];
        const typed = afterKeyword.slice(0, context.pos - line.from - keywordEnd).toLowerCase();
        const filtered = steps
          .filter((s) => {
            const lower = s.toLowerCase();
            return lower.startsWith(keyword.toLowerCase() + ' ') && lower.includes(typed);
          })
          .map((s) => ({ label: s, detail: 'existing step' }));

        if (filtered.length === 0) return null;

        return {
          from: line.from + indent,
          options: filtered,
        };
      }
    }

    // CASE B — empty/whitespace only line, show all block + step keywords
    if (trimmedBefore.length === 0 || /^\s+$/.test(textBeforeCursor)) {
      return {
        from: line.from + indent,
        options: [...blockKeywords, ...stepKeywords],
      };
    }

    // CASE C — typing a keyword (e.g. "Whe"), fuzzy match keywords
    const match = context.matchBefore(/\w+/);
    if (!match) return null;

    const word = match.text.toLowerCase();
    const all = [...blockKeywords, ...stepKeywords];
    const filtered = all.filter((k) => k.label.toLowerCase().startsWith(word));

    if (filtered.length === 0) return null;

    return { from: match.from, options: filtered };
  };
}
