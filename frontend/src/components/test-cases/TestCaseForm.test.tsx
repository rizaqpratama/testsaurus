import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestCaseForm from './TestCaseForm';

const { mockCreate, mockUpdate, mockGetSteps, mockListEmbedded } = vi.hoisted(() => ({
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockGetSteps: vi.fn(),
  mockListEmbedded: vi.fn(),
}));

const { mockListByProject, mockTagCreate } = vi.hoisted(() => ({
  mockListByProject: vi.fn(),
  mockTagCreate: vi.fn(),
}));

const { mockGetTree, mockFolderCreate } = vi.hoisted(() => ({
  mockGetTree: vi.fn(),
  mockFolderCreate: vi.fn(),
}));

const { mockListSuites } = vi.hoisted(() => ({
  mockListSuites: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    const MockEditor = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
      <textarea
        data-testid="gherkin-editor"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
    MockEditor.displayName = 'GherkinEditor';
    return MockEditor;
  },
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    create: mockCreate,
    update: mockUpdate,
    getSteps: mockGetSteps,
    listEmbedded: mockListEmbedded,
  },
}));

vi.mock('@/lib/api/tags', () => ({
  tagsApi: { listByProject: mockListByProject, create: mockTagCreate },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: { getTree: mockGetTree, create: mockFolderCreate },
}));

vi.mock('@/lib/api/test-suites', () => ({
  testSuitesApi: { list: mockListSuites },
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn(() => ({
    selectedTestSuiteIds: {},
  })),
}));

vi.mock('@/lib/gherkin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/gherkin')>();
  return {
    ...actual,
    formatGherkin: (content: string) => content,
  };
});

const mockTags = [
  { id: 1, name: 'smoke', color: '#1f8a65' },
];

const mockFolders = [
  { id: 1, name: 'Auth', projectId: 1, children: [] },
];

const mockSuites = [
  { id: 1, name: 'Default Suite', isDefault: true },
];

describe('TestCaseForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListByProject.mockResolvedValue({ data: mockTags });
    mockGetTree.mockResolvedValue({ data: mockFolders });
    mockGetSteps.mockResolvedValue({ data: [] });
    mockListEmbedded.mockResolvedValue({ data: [] });
    mockListSuites.mockResolvedValue({ data: mockSuites });
    mockCreate.mockResolvedValue({ data: { id: 99 } });
  });

  afterEach(cleanup);

  it('renders form fields', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Describe the test case...')).toBeTruthy();
    });
  });

  it('shows validation error when title is empty', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Describe the test case...')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create Test Case' }));

    await waitFor(() => {
      expect(screen.getByText('Title is required')).toBeTruthy();
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('shows cancel button', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    });
  });

  it('has format button for Gherkin content', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByText('Format')).toBeTruthy();
    });
  });

  it('shows folder selector', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Search folder...')).toBeTruthy();
    });
  });

  it('shows labels section', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByText('Labels')).toBeTruthy();
    });
  });

  describe('Title auto-fill from Gherkin content', () => {
    function titleInput() {
      return screen.getByPlaceholderText('Describe the test case...') as HTMLInputElement;
    }

    it('auto-fills Title with the first scenario name when Gherkin content changes', async () => {
      render(<TestCaseForm projectId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      fireEvent.change(screen.getByTestId('gherkin-editor'), {
        target: {
          value: 'Scenario: user signs up\n  Given a new user\n  When they sign up\n  Then they are registered',
        },
      });

      await waitFor(() => expect(titleInput().value).toBe('user signs up'));
    });

    it('auto-fills with the literal scenario name for Scenario Outline (placeholders kept)', async () => {
      render(<TestCaseForm projectId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      fireEvent.change(screen.getByTestId('gherkin-editor'), {
        target: {
          value: 'Scenario Outline: feed <food>\n  Given I feed <food>\n  Examples:\n    | food |\n    | apple |\n    | banana |',
        },
      });

      await waitFor(() => expect(titleInput().value).toBe('feed <food>'));
    });

    it('does not overwrite Title after user manually edits it', async () => {
      render(<TestCaseForm projectId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      // Type a scenario name first → auto-fill title to "user logs in"
      fireEvent.change(screen.getByTestId('gherkin-editor'), {
        target: { value: 'Scenario: user logs in\n  Given a' },
      });
      await waitFor(() => expect(titleInput().value).toBe('user logs in'));

      // User manually changes the title
      fireEvent.change(titleInput(), { target: { value: 'My custom title' } });
      await waitFor(() => expect(titleInput().value).toBe('My custom title'));

      // Change the scenario name — title must NOT be overwritten
      fireEvent.change(screen.getByTestId('gherkin-editor'), {
        target: { value: 'Scenario: user signs up\n  Given a' },
      });

      // Give React a tick; the title must stay as the manual value.
      await new Promise((r) => setTimeout(r, 50));
      expect(titleInput().value).toBe('My custom title');
    });

    it('does not auto-fill on the Edit page (when testCase is provided)', async () => {
      const existing = {
        id: 7,
        title: 'Existing title',
        content: 'Scenario: completely different name\n  Given x',
        status: 'active',
        priority: 'medium',
        folderId: 1,
        folder: { id: 1, testSuiteId: 1 } as any,
        metadata: [],
        tags: [],
        automationTestCoverage: 'manual',
      } as any;
      render(<TestCaseForm projectId={1} testCase={existing} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      fireEvent.change(screen.getByTestId('gherkin-editor'), {
        target: { value: 'Scenario: brand new name\n  Given y' },
      });

      await new Promise((r) => setTimeout(r, 50));
      expect(titleInput().value).toBe('Existing title');
    });

it('does not touch title when content has no scenario', async () => {
      render(<TestCaseForm projectId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      fireEvent.change(screen.getByTestId('gherkin-editor'), {
        target: { value: 'Just some free-form text\nwith no scenario keyword' },
      });

      await new Promise((r) => setTimeout(r, 50));
      expect(titleInput().value).toBe('');
    });
  });

  describe('Examples column rename', () => {
    function editor(): HTMLTextAreaElement {
      return screen.getByTestId('gherkin-editor') as HTMLTextAreaElement;
    }

    it('rewrites header cell and every <oldColumn> placeholder when header is renamed', async () => {
      render(<TestCaseForm projectId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      const initial = [
        'Scenario Outline: feed <food>',
        '  Given I feed <food>',
        '  When I give <food> to the cat',
        '  Examples:',
        '    | food |',
        '    | apple |',
        '    | banana |',
      ].join('\n');

      fireEvent.change(editor(), { target: { value: initial } });
      await waitFor(() => expect(editor().value).toContain('Given I feed <food>'));

      const renamed = initial.replace('| food |', '| meal |');
      fireEvent.change(editor(), { target: { value: renamed } });

      await waitFor(() => {
        expect(editor().value).toContain('Scenario Outline: feed <meal>');
        expect(editor().value).toContain('Given I feed <meal>');
        expect(editor().value).toContain('When I give <meal> to the cat');
        expect(editor().value).toContain('| meal |');
        expect(editor().value).not.toContain('<food>');
        // Data row values untouched.
        expect(editor().value).toContain('| apple |');
        expect(editor().value).toContain('| banana |');
      });
    });

    it('renames multiple columns in one edit', async () => {
      render(<TestCaseForm projectId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      const initial = [
        'Scenario Outline: sum',
        '  Given <a> + <b>',
        '  Examples:',
        '    | a | b |',
        '    | 1 | 2 |',
      ].join('\n');
      fireEvent.change(editor(), { target: { value: initial } });
      await waitFor(() => expect(editor().value).toContain('Given <a> + <b>'));

      const renamed = initial.replace('| a | b |', '| x | y |');
      fireEvent.change(editor(), { target: { value: renamed } });

      await waitFor(() => {
        expect(editor().value).toContain('Given <x> + <y>');
        expect(editor().value).not.toContain('<a>');
        expect(editor().value).not.toContain('<b>');
        expect(editor().value).toContain('| x | y |');
      });
    });

    it('does not loop after rename converges (idempotent on re-applied content)', async () => {
      render(<TestCaseForm projectId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      const initial = [
        'Scenario Outline: feed <food>',
        '  Given I feed <food>',
        '  Examples:',
        '    | food |',
        '    | apple |',
      ].join('\n');
      const renamed = initial.replace('| food |', '| meal |');

      fireEvent.change(editor(), { target: { value: initial } });
      await waitFor(() => expect(editor().value).toContain('Given I feed <food>'));

      fireEvent.change(editor(), { target: { value: renamed } });
      await waitFor(() => expect(editor().value).toContain('<meal>'));

      const afterFirst = editor().value;
      // Force the same content back through onChange — must stay unchanged.
      fireEvent.change(editor(), { target: { value: afterFirst } });
      await new Promise((r) => setTimeout(r, 50));
      expect(editor().value).toBe(afterFirst);
    });

    it('skips placeholder rename when <newColumn> already exists (avoids collisions)', async () => {
      render(<TestCaseForm projectId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      const initial = [
        'Scenario Outline: feed',
        '  Given I use <food> with <meal>',
        '  Examples:',
        '    | food |',
        '    | apple |',
      ].join('\n');
      fireEvent.change(editor(), { target: { value: initial } });
      await waitFor(() => expect(editor().value).toContain('Given I use <food> with <meal>'));

      const renamed = initial.replace('| food |', '| meal |');
      fireEvent.change(editor(), { target: { value: renamed } });

      await new Promise((r) => setTimeout(r, 50));
      // Header renamed, but placeholder collision kept the step line verbatim.
      expect(editor().value).toContain('| meal |');
      expect(editor().value).toContain('Given I use <food> with <meal>');
    });
  });
});
