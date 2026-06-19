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
    mockEditorStateCreate.mockReturnValueOnce({ doc: { toString: () => 'Given step one' } });
    const { rerender } = render(<GherkinEditor value="Given step one" />);
    rerender(<GherkinEditor value="Given step two" />);
    expect(mockEditorViewDispatch).toHaveBeenCalledWith({
      changes: { from: 0, to: 'Given step one'.length, insert: 'Given step two' },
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
});
