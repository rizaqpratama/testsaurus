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

  // Sync external value changes (e.g. loading from API)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className="overflow-auto rounded-md border border-gray-200 focus-within:ring-2 focus-within:ring-brand-500"
    />
  );
}
