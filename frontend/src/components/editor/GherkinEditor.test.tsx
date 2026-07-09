import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

const {
  mockEditorStateCreate,
  mockEditorViewDestroy,
  mockEditorViewDispatch,
  mockReadOnlyOf,
  mockUpdateListenerOf,
  mockCreateGherkinCompletions,
} = vi.hoisted(() => ({
  mockEditorStateCreate: vi.fn(),
  mockEditorViewDestroy: vi.fn(),
  mockEditorViewDispatch: vi.fn(),
  mockReadOnlyOf: vi.fn(() => ({})),
  mockUpdateListenerOf: vi.fn(() => ({})),
  mockCreateGherkinCompletions: vi.fn(() => () => null),
}));

function createMockEditorView() {
  function EditorViewMock(this: {
    state: unknown;
    dispatch: typeof mockEditorViewDispatch;
    destroy: typeof mockEditorViewDestroy;
  }, config: any) {
    this.state = config.state;
    this.dispatch = mockEditorViewDispatch;
    this.destroy = mockEditorViewDestroy;
    if (config.parent) {
      const editor = document.createElement('div');
      editor.className = 'cm-editor';
      config.parent.appendChild(editor);
    }
  }
  return EditorViewMock;
}

// Build a mock CodeMirror `doc` that mimics the subset of the API used by
// GherkinEditor: `toString`, `lineAt(pos)`, `line(n)`, `lines`.
function buildMockDoc(text: string) {
  const allLines = text.split('\n');
  const lineStarts: number[] = [];
  let offset = 0;
  for (const line of allLines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }
  return {
    toString: () => text,
    lines: allLines.length,
    lineAt: (pos: number) => {
      let n = 1;
      for (let i = 0; i < lineStarts.length; i++) {
        const start = lineStarts[i];
        const end = i === lineStarts.length - 1 ? text.length : lineStarts[i + 1] - 1;
        if (pos >= start && pos <= end) {
          return { number: n, from: start, to: end, length: end - start };
        }
        n++;
      }
      const last = lineStarts.length - 1;
      return {
        number: lineStarts.length,
        from: lineStarts[last],
        to: text.length,
        length: text.length - lineStarts[last],
      };
    },
    line: (n: number) => {
      const clampedN = Math.min(Math.max(n, 1), allLines.length);
      const start = lineStarts[clampedN - 1];
      const end = clampedN === allLines.length ? text.length : lineStarts[clampedN] - 1;
      return { number: clampedN, from: start, to: end, length: end - start };
    },
  };
}

// Build a mock CodeMirror `state` with a selection whose head is at `head`.
function buildMockState(text: string, head: number) {
  return {
    doc: buildMockDoc(text),
    selection: { main: { head } },
  };
}

vi.mock('@codemirror/state', () => {
  const mockEditorState = function(config: any) {
    return { doc: { toString: () => config.doc } };
  };
  (mockEditorState as any).readOnly = { of: mockReadOnlyOf };
  return {
    EditorState: Object.assign(mockEditorState, { create: mockEditorStateCreate }),
  };
});

vi.mock('@codemirror/view', () => {
  const MockEditorView = createMockEditorView();
  (MockEditorView as any).updateListener = { of: mockUpdateListenerOf };
  (MockEditorView as any).theme = vi.fn(() => ({}));
  return {
    EditorView: MockEditorView,
    lineNumbers: vi.fn(() => ({})),
    highlightActiveLine: vi.fn(() => ({})),
    drawSelection: vi.fn(() => ({})),
    keymap: { of: vi.fn(() => ({})) },
    highlightSelectionMatches: vi.fn(() => ({})),
    lineWrapping: {},
  };
});

vi.mock('@codemirror/commands', () => ({
  defaultKeymap: [],
  history: vi.fn(() => ({})),
  historyKeymap: [],
  indentWithTab: {},
}));

vi.mock('@codemirror/search', () => ({
  searchKeymap: [],
  highlightSelectionMatches: vi.fn(() => ({})),
}));

vi.mock('@codemirror/language', () => ({
  LanguageSupport: vi.fn(() => ({})),
}));

vi.mock('@codemirror/autocomplete', () => ({
  autocompletion: vi.fn(() => ({})),
}));

vi.mock('./gherkin-lang', () => ({
  gherkinLanguage: vi.fn(() => ({})),
}));

vi.mock('./gherkin-theme', () => ({
  gherkinTheme: {},
  editorBaseTheme: {},
}));

vi.mock('./gherkin-completions', () => ({
  createGherkinCompletions: mockCreateGherkinCompletions,
}));

import GherkinEditor from './GherkinEditor';

describe('GherkinEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEditorStateCreate.mockReturnValue({ doc: { toString: () => '' } });
    mockEditorViewDispatch.mockImplementation(() => undefined);
  });

  afterEach(cleanup);

  it('renders container and applies custom height', () => {
    render(<GherkinEditor value="Feature: Test" height="600px" />);
    const container = document.querySelector('.overflow-auto');
    expect(container).toBeTruthy();
    expect(container?.getAttribute('style')).toContain('600px');
  });

  it('dispatches full document replacement when external value changes', () => {
    mockEditorStateCreate.mockReturnValueOnce(buildMockState('Given step one', 7));
    const { rerender } = render(<GherkinEditor value="Given step one" />);
    rerender(<GherkinEditor value="Given step two" />);
    // Cursor was on line 1 col 7 in the old doc; same line/col in the new
    // single-line doc should give offset 7 (still inside "step two").
    expect(mockEditorViewDispatch).toHaveBeenCalledWith({
      changes: { from: 0, to: 'Given step one'.length, insert: 'Given step two' },
      selection: { anchor: 7, head: 7 },
      scrollIntoView: false,
    });
  });

  it('wires readOnly extension from prop', () => {
    render(<GherkinEditor value="Feature: Test" readOnly={true} />);
    expect(mockReadOnlyOf).toHaveBeenCalledWith(true);

    cleanup();

    render(<GherkinEditor value="Feature: Test" readOnly={false} />);
    expect(mockReadOnlyOf).toHaveBeenCalledWith(false);
  });

  it('calls onChange only for changed documents with latest doc text', () => {
    const onChange = vi.fn();
    render(<GherkinEditor value="" onChange={onChange} />);
    const listenerCall = mockUpdateListenerOf.mock.calls.at(0) as
      | [((update: { docChanged: boolean; state: { doc: { toString: () => string } } }) => void)]
      | undefined;
    const listener = listenerCall?.[0];
    expect(listener).toBeTypeOf('function');
    if (!listener) {
      throw new Error('Expected update listener to be registered');
    }

    listener({
      docChanged: false,
      state: { doc: { toString: () => 'ignored' } },
    });
    expect(onChange).not.toHaveBeenCalled();

    listener({
      docChanged: true,
      state: { doc: { toString: () => 'Scenario: updates' } },
    });
    expect(onChange).toHaveBeenCalledWith('Scenario: updates');
  });

  it('creates gherkin completions with dynamic refs', () => {
    const steps = ['Given user exists'];
    const titles = ['Checkout flow'];
    render(<GherkinEditor value="" completionSteps={steps} embeddedTitles={titles} />);
    expect(mockCreateGherkinCompletions).toHaveBeenCalledTimes(1);
    const completionCall = mockCreateGherkinCompletions.mock.calls.at(0) as
      | [{ current: string[] }, { current: string[] }]
      | undefined;
    if (!completionCall) {
      throw new Error('Expected completion factory to be called');
    }
    const [stepsRefArg, embeddedRefArg] = completionCall;
    if (!stepsRefArg || !embeddedRefArg) {
      throw new Error('Expected completion refs to be passed');
    }
    expect(stepsRefArg.current).toEqual(steps);
    expect(embeddedRefArg.current).toEqual(titles);
  });

it('destroys EditorView on unmount', () => {
    const { unmount } = render(<GherkinEditor value="" />);
    unmount();
    expect(mockEditorViewDestroy).toHaveBeenCalledTimes(1);
  });

  describe('cursor preservation across programmatic value updates', () => {
    function buildStateWithDocAndCursor(text: string, cursor: number) {
      return buildMockState(text, cursor);
    }

    function findDispatch() {
      // Find the dispatched transaction. Updates call dispatch with the
      // replace+selection object shape.
      for (const call of mockEditorViewDispatch.mock.calls) {
        const arg = call[0];
        if (arg && arg.changes && arg.changes.insert !== undefined) {
          return arg;
        }
      }
      return undefined;
    }

    it('keeps cursor on the same line and column when earlier lines grow', () => {
      // User is editing the header cell `| food |` on line 4. The parent
      // rewrites content because line 1 and 2 grew by 1 char each (placeholder
      // rename). We expect the cursor to stay on line 4 at its column.
      const oldText = [
        'Scenario Outline: feed <food>',
        '  Given I feed <food>',
        '  Examples:',
        '    | food |',
      ].join('\n');
      const newText = [
        'Scenario Outline: feed <ffod>',
        '  Given I feed <ffod>',
        '  Examples:',
        '    | ffod |',
      ].join('\n');
      // Cursor positioned between "f" and "ood" of the cell, i.e. after the
      // first typed character. Line 4 starts at offset 56 (1+30+1+24+1+12+1).
      // `    | food |` -> 4 spaces + "| food |" (8 chars). Cursor at col 7
      // sits on the second character inside the cell.
      const cursorOffset = oldText.indexOf('o', oldText.indexOf('| food |')) + 1; // first 'o' after pipe + 1
      mockEditorStateCreate.mockReturnValueOnce(buildStateWithDocAndCursor(oldText, cursorOffset));

      const { rerender } = render(<GherkinEditor value={oldText} />);
      mockEditorViewDispatch.mockClear();
      rerender(<GherkinEditor value={newText} />);

      const tx = findDispatch();
      expect(tx).toBeTruthy();
      const lines = newText.split('\n');
      // Lines 1 and 2 grew by 1 each -> the header line shifted by 2 chars.
      // The cursor's old line is line 4; in the new doc line 4 starts at:
      const newLine4Start =
        lines[0].length + 1 + lines[1].length + 1 + lines[2].length + 1;
      // Compute column from old position relative to old line 4 start.
      const oldLine4Start =
        oldText.indexOf('    | food |');
      const oldCol = cursorOffset - oldLine4Start;
      const expectedPos = newLine4Start + oldCol;
      expect(tx.selection).toEqual({ anchor: expectedPos, head: expectedPos });
      expect(tx.scrollIntoView).toBe(false);
    });

    it('clamps the column to the end of the new line if the line is shorter', () => {
      const oldText = 'long line\nshort';
      const newText = 'short\nshort';
      // Cursor on line 2 col 5 (at end of 'short')
      const oldLine2Start = oldText.indexOf('short');
      mockEditorStateCreate.mockReturnValueOnce(buildStateWithDocAndCursor(oldText, oldLine2Start + 5));

      const { rerender } = render(<GherkinEditor value={oldText} />);
      mockEditorViewDispatch.mockClear();
      rerender(<GherkinEditor value={newText} />);

      const tx = findDispatch();
      expect(tx).toBeTruthy();
      // Line 2 in new doc is also 'short'. Col 5 lands at the end.
      const newLine2Start = newText.indexOf('short', newText.indexOf('\n') + 1);
      expect(tx.selection).toEqual({ anchor: newLine2Start + 5, head: newLine2Start + 5 });
    });

    it('does not dispatch when value equals current doc', () => {
      const text = 'unchanged content';
      mockEditorStateCreate.mockReturnValueOnce(buildStateWithDocAndCursor(text, 0));
      const { rerender } = render(<GherkinEditor value={text} />);
      mockEditorViewDispatch.mockClear();
      rerender(<GherkinEditor value={text} />);
      expect(findDispatch()).toBeUndefined();
    });
  });
});
