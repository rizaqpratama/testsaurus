'use client';

import { useEffect, useRef } from 'react';
import { EditorState, Extension } from '@codemirror/state';
import { EditorView, lineNumbers, highlightActiveLine, keymap, drawSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { autocompletion } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { gherkinLanguage } from './gherkin-lang';
import { gherkinTheme, editorBaseTheme } from './gherkin-theme';
import { createGherkinCompletions } from './gherkin-completions';

interface GherkinEditorProps {
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  height?: string;
  placeholder?: string;
  completionSteps?: string[];
  embeddedTitles?: string[];
}

export default function GherkinEditor({
  value,
  onChange,
  readOnly = false,
  height = '400px',
  completionSteps,
  embeddedTitles,
}: GherkinEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const stepsRef = useRef<string[]>([]);
  const embeddedRef = useRef<string[]>([]);

  // Keep callback ref fresh without recreating the editor
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Keep steps ref fresh without recreating the editor
  useEffect(() => {
    stepsRef.current = completionSteps ?? [];
  }, [completionSteps]);

  // Keep embedded titles ref fresh without recreating the editor
  useEffect(() => {
    embeddedRef.current = embeddedTitles ?? [];
  }, [embeddedTitles]);

  useEffect(() => {
    if (!containerRef.current) return;

    const extensions: Extension[] = [
      gherkinLanguage(),
      gherkinTheme,
      editorBaseTheme,
      lineNumbers(),
      highlightActiveLine(),
      drawSelection(),
      history(),
      highlightSelectionMatches(),
      autocompletion({ override: [createGherkinCompletions(stepsRef, embeddedRef)] }),
      keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
      EditorState.readOnly.of(readOnly),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && onChangeRef.current) {
          onChangeRef.current(update.state.doc.toString());
        }
      }),
      EditorView.lineWrapping,
    ];

    const state = EditorState.create({
      doc: value,
      extensions,
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });

    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly]);

  // Sync external value changes (e.g. loading from API or a programmatic
  // rewrite from the parent, such as TestCaseForm's Examples-column rename).
  // We preserve the cursor on a line/column basis so the user's caret stays
  // in the same cell even when characters earlier in the file are rewritten.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;

    const headPos = view.state.selection?.main?.head ?? 0;
    const lineInfo = view.state.doc.lineAt?.(headPos);
    const lineNo = lineInfo?.number ?? 1;
    const col = lineInfo ? headPos - lineInfo.from : 0;

    // Compute the equivalent position inside the new value. Renames only
    // modify characters within existing lines, so a line/column walk over
    // the new value is correct without needing CodeMirror's mapping API.
    const newLines = value.split('\n');
    const clampedLineIdx = Math.min(Math.max(lineNo, 1) - 1, newLines.length - 1);
    let targetPos = 0;
    for (let i = 0; i < clampedLineIdx; i++) {
      targetPos += newLines[i].length + 1; // +1 for '\n'
    }
    const targetLineLen = newLines[clampedLineIdx]?.length ?? 0;
    targetPos += Math.min(col, targetLineLen);

    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
      selection: { anchor: targetPos, head: targetPos },
      scrollIntoView: false,
    });
  }, [value]);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className="overflow-auto rounded-md border border-gray-200 focus-within:ring-2 focus-within:ring-brand-500"
    />
  );
}
