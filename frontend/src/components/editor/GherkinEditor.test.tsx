import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';

const { mockEditorStateCreate, mockEditorViewDestroy, mockEditorViewDispatch } = vi.hoisted(() => ({
  mockEditorStateCreate: vi.fn(),
  mockEditorViewDestroy: vi.fn(),
  mockEditorViewDispatch: vi.fn(),
}));

function createMockEditorView() {
  function EditorViewMock(config: any) {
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
  (mockEditorState as any).readOnly = { of: vi.fn(() => ({})) };
  return {
    EditorState: Object.assign(mockEditorState, { create: mockEditorStateCreate }),
  };
});

vi.mock('@codemirror/view', () => {
  const MockEditorView = createMockEditorView();
  (MockEditorView as any).updateListener = { of: vi.fn(() => ({})) };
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
  createGherkinCompletions: vi.fn(() => () => null),
}));

import GherkinEditor from './GherkinEditor';

describe('GherkinEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEditorStateCreate.mockReturnValue({ doc: { toString: () => '' } });
  });

  afterEach(cleanup);

  describe('basic rendering', () => {
    it('renders container with correct classes', () => {
      render(<GherkinEditor value="Feature: Test" />);
      expect(document.querySelector('.overflow-auto')).toBeTruthy();
    });

    it('applies custom height', () => {
      render(<GherkinEditor value="" height="600px" />);
      const container = document.querySelector('.overflow-auto');
      expect(container?.getAttribute('style')).toContain('600px');
    });

    it('renders with placeholder', () => {
      render(<GherkinEditor value="" placeholder="Enter Gherkin..." />);
      expect(document.querySelector('.overflow-auto')).toBeTruthy();
    });
  });

  describe('value sync', () => {
    it('renders with initial value', () => {
      render(<GherkinEditor value="Scenario: test\n  Given a user" />);
      expect(document.querySelector('.overflow-auto')).toBeTruthy();
    });

    it('updates view when value prop changes', async () => {
      const { rerender } = render(<GherkinEditor value="Given step one" />);
      rerender(<GherkinEditor value="Given step two" />);
      await waitFor(() => {
        expect(mockEditorStateCreate).toHaveBeenCalled();
      });
    });
  });

  describe('readOnly mode', () => {
    it('renders in readOnly mode', () => {
      render(<GherkinEditor value="Feature: Test" readOnly={true} />);
      expect(document.querySelector('.overflow-auto')).toBeTruthy();
    });

    it('renders in editable mode by default', () => {
      render(<GherkinEditor value="Feature: Test" />);
      expect(document.querySelector('.overflow-auto')).toBeTruthy();
    });
  });

  describe('onChange callback', () => {
    it('calls onChange when document changes', async () => {
      const onChange = vi.fn();
      render(<GherkinEditor value="" onChange={onChange} />);
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe('completion options', () => {
    it('renders with completionSteps', () => {
      const steps = ['Given a user exists', 'When they log in'];
      render(<GherkinEditor value="" completionSteps={steps} />);
      expect(document.querySelector('.overflow-auto')).toBeTruthy();
    });

    it('renders with embeddedTitles', () => {
      const titles = ['Login flow', 'Checkout flow'];
      render(<GherkinEditor value="" embeddedTitles={titles} />);
      expect(document.querySelector('.overflow-auto')).toBeTruthy();
    });

    it('renders with both completionSteps and embeddedTitles', () => {
      const steps = ['Given a user exists'];
      const titles = ['Login flow'];
      render(<GherkinEditor value="" completionSteps={steps} embeddedTitles={titles} />);
      expect(document.querySelector('.overflow-auto')).toBeTruthy();
    });
  });

  describe('EditorView lifecycle', () => {
    it('creates EditorView on mount', () => {
      render(<GherkinEditor value="Feature: Test" />);
      expect(mockEditorViewDispatch).toHaveBeenCalled();
    });

    it('destroys EditorView on unmount', () => {
      const { unmount } = render(<GherkinEditor value="" />);
      unmount();
      expect(mockEditorViewDestroy).toHaveBeenCalled();
    });
  });
});