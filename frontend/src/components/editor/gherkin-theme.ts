import { EditorView } from '@codemirror/view';
import { Extension } from '@codemirror/state';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const gherkinHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, class: 'cm-gherkin-keyword' },
  { tag: tags.comment, class: 'cm-gherkin-comment' },
  { tag: tags.meta, class: 'cm-gherkin-tag' },
  { tag: tags.string, class: 'cm-gherkin-string' },
  { tag: tags.operator, class: 'cm-gherkin-table' },
  { tag: tags.number, class: 'cm-gherkin-number' },
  { tag: tags.heading, class: 'cm-gherkin-heading' },
]);

export const gherkinTheme: Extension = syntaxHighlighting(gherkinHighlightStyle);

export const editorBaseTheme = EditorView.theme({
  '&': {
    fontSize: '14px',
  },
  '.cm-content': {
    padding: '12px 0',
    minHeight: '300px',
  },
  '.cm-line': {
    padding: '0 12px',
  },
  '.cm-gutterElement': {
    padding: '0 8px',
    minWidth: '40px',
    textAlign: 'right',
  },
});
