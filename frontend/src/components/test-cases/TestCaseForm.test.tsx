import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestCaseForm from './TestCaseForm';

const { mockCreate, mockUpdate, mockGetSteps, mockListEmbedded, mockFindTitleConflicts } = vi.hoisted(() => ({
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockGetSteps: vi.fn(),
  mockListEmbedded: vi.fn(),
  mockFindTitleConflicts: vi.fn(),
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
    findTitleConflicts: mockFindTitleConflicts,
  },
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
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
    mockUpdate.mockResolvedValue({ data: { id: 99 } });
    mockFindTitleConflicts.mockResolvedValue({ data: [] });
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

  it('trims surrounding whitespace from the title it creates', async () => {
    mockCreate.mockResolvedValue({ data: { id: 9, projectId: 1 } });
    render(<TestCaseForm projectId={1} initialFolderId={3} />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Describe the test case...')).toBeTruthy();
    });

    fireEvent.change(screen.getByPlaceholderText('Describe the test case...'), {
      target: { value: '  Login works  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create Test Case' }));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][1]).toMatchObject({ title: 'Login works' });
  });

  it('trims surrounding whitespace from the title it updates', async () => {
    mockUpdate.mockResolvedValue({ data: { id: 9, projectId: 1 } });
    const testCase = {
      id: 9,
      projectId: 1,
      title: 'Login works',
      content: '',
      folderId: 3,
      status: 'draft',
      priority: 'medium',
      automationTestCoverage: 'manual',
      tags: [],
      metadata: [],
    } as any;

    render(<TestCaseForm projectId={1} testCase={testCase} />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Describe the test case...')).toBeTruthy();
    });

    fireEvent.change(screen.getByPlaceholderText('Describe the test case...'), {
      target: { value: '  Login works again  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update Test Case' }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0][1]).toMatchObject({ title: 'Login works again' });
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

  it('keeps initialFolderId selected once the folder tree loads', async () => {
    mockGetTree.mockResolvedValue({
      data: [
        { id: 1, name: 'Auth', projectId: 1, children: [] },
        { id: 2, name: 'Payments', projectId: 1, children: [] },
      ],
    });
    render(<TestCaseForm projectId={1} initialFolderId={2} />);
    await waitFor(() => {
      expect((screen.getByPlaceholderText('Search folder...') as HTMLInputElement).value).toBe('Payments');
    });
  });

  it('defaults to the first folder without initialFolderId', async () => {
    mockGetTree.mockResolvedValue({
      data: [
        { id: 1, name: 'Auth', projectId: 1, children: [] },
        { id: 2, name: 'Payments', projectId: 1, children: [] },
      ],
    });
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect((screen.getByPlaceholderText('Search folder...') as HTMLInputElement).value).toBe('Auth');
    });
  });

  it('shows tags section', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByText('Tags')).toBeTruthy();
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

  describe('Description auto-fill from Gherkin comments', () => {
    function descriptionInput() {
      return screen.getByPlaceholderText(/What does this test case cover/) as HTMLTextAreaElement;
    }

    it('auto-fills from comments directly above the first scenario', async () => {
      render(<TestCaseForm projectId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      fireEvent.change(screen.getByTestId('gherkin-editor'), {
        target: { value: '# Covers the login flow\n# for registered users\nScenario: login\n  Given a user' },
      });

      await waitFor(() =>
        expect(descriptionInput().value).toBe('Covers the login flow\nfor registered users'),
      );
    });

    it('does not overwrite a manually edited description', async () => {
      render(<TestCaseForm projectId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      fireEvent.change(screen.getByTestId('gherkin-editor'), {
        target: { value: '# first comment\nScenario: login\n  Given a' },
      });
      await waitFor(() => expect(descriptionInput().value).toBe('first comment'));

      fireEvent.change(descriptionInput(), { target: { value: 'My own words' } });

      fireEvent.change(screen.getByTestId('gherkin-editor'), {
        target: { value: '# rewritten comment\nScenario: login\n  Given a' },
      });

      await new Promise((r) => setTimeout(r, 50));
      expect(descriptionInput().value).toBe('My own words');
    });

    it('does not auto-fill on the Edit page', async () => {
      const existing = {
        id: 7,
        title: 'Existing title',
        description: 'Saved description',
        content: 'Scenario: name\n  Given x',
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
        target: { value: '# new comment\nScenario: name\n  Given x' },
      });

      await new Promise((r) => setTimeout(r, 50));
      expect(descriptionInput().value).toBe('Saved description');
    });

    it('includes the description in the create payload', async () => {
      render(<TestCaseForm projectId={1} initialFolderId={1} />);
      await waitFor(() => expect(screen.getByTestId('gherkin-editor')).toBeTruthy());

      fireEvent.change(screen.getByPlaceholderText('Describe the test case...'), {
        target: { value: 'Login works' },
      });
      fireEvent.change(descriptionInput(), { target: { value: 'Covers login' } });
      fireEvent.click(screen.getByRole('button', { name: 'Create Test Case' }));

      await waitFor(() =>
        expect(mockCreate).toHaveBeenCalledWith(1, expect.objectContaining({ description: 'Covers login' })),
      );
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
  describe('Duplicate name warning', () => {
    type Conflict = { id: number; refId: string | null; title: string };
    const conflict: Conflict = { id: 7, refId: 'PAY-42', title: 'Login works' };

    function titleInput() {
      return screen.getByPlaceholderText('Describe the test case...') as HTMLInputElement;
    }

    async function renderWithDuplicate(conflicts: Conflict[] = [conflict]) {
      mockFindTitleConflicts.mockResolvedValue({ data: conflicts });
      render(<TestCaseForm projectId={1} initialFolderId={1} />);
      await waitFor(() => expect(titleInput()).toBeTruthy());
      fireEvent.change(titleInput(), { target: { value: 'Login works' } });
      return screen.findByRole('status');
    }

    it('names the colliding test case and links it in a new tab', async () => {
      const warning = await renderWithDuplicate();

      expect(warning.textContent).toContain('Duplicate name');
      const link = screen.getByRole('link', { name: 'PAY-42' });
      expect(link.getAttribute('href')).toBe('/projects/1/test-cases/7');
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    });

    it('falls back to TC-<id> when the conflict has no refId', async () => {
      await renderWithDuplicate([{ id: 7, refId: null, title: 'Login works' }]);

      expect(screen.getByRole('link', { name: 'TC-7' })).toBeTruthy();
    });

    it('counts the other collisions beyond the first', async () => {
      const warning = await renderWithDuplicate([
        conflict,
        { id: 8, refId: 'PAY-43', title: 'Login works' },
        { id: 9, refId: 'PAY-44', title: 'Login works' },
      ]);

      expect(warning.textContent).toContain('and 2 others');
    });

    it('shows no warning when the title is unique', async () => {
      render(<TestCaseForm projectId={1} initialFolderId={1} />);
      await waitFor(() => expect(titleInput()).toBeTruthy());
      fireEvent.change(titleInput(), { target: { value: 'Something new' } });

      await waitFor(() => expect(mockFindTitleConflicts).toHaveBeenCalled());
      expect(screen.queryByRole('status')).toBeNull();
    });

    it('interrupts the first save instead of writing', async () => {
      await renderWithDuplicate();

      fireEvent.click(screen.getByRole('button', { name: 'Create Test Case' }));

      expect(await screen.findByText('Duplicate test case name')).toBeTruthy();
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('saves once the user confirms', async () => {
      await renderWithDuplicate();

      fireEvent.click(screen.getByRole('button', { name: 'Create Test Case' }));
      await screen.findByText('Duplicate test case name');
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
      expect(mockCreate.mock.calls[0][1]).toMatchObject({ title: 'Login works' });
    });

    it('saves nothing when the user cancels', async () => {
      await renderWithDuplicate();

      fireEvent.click(screen.getByRole('button', { name: 'Create Test Case' }));
      await screen.findByText('Duplicate test case name');
      fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));

      await waitFor(() => expect(screen.queryByText('Duplicate test case name')).toBeNull());
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('does not interrupt a save when there is no duplicate', async () => {
      render(<TestCaseForm projectId={1} initialFolderId={1} />);
      await waitFor(() => expect(titleInput()).toBeTruthy());
      fireEvent.change(titleInput(), { target: { value: 'Something new' } });
      await waitFor(() => expect(mockFindTitleConflicts).toHaveBeenCalled());

      fireEvent.click(screen.getByRole('button', { name: 'Create Test Case' }));

      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
      expect(screen.queryByText('Duplicate test case name')).toBeNull();
    });

    it('asks again when the title is edited into a different collision', async () => {
      await renderWithDuplicate();

      fireEvent.click(screen.getByRole('button', { name: 'Create Test Case' }));
      await screen.findByText('Duplicate test case name');
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));

      // A confirmation covers the exact title confirmed, nothing later.
      mockFindTitleConflicts.mockResolvedValue({ data: [{ id: 12, refId: 'PAY-99', title: 'Logout works' }] });
      fireEvent.change(titleInput(), { target: { value: 'Logout works' } });
      await waitFor(() => expect(screen.getByRole('link', { name: 'PAY-99' })).toBeTruthy());

      fireEvent.click(screen.getByRole('button', { name: 'Create Test Case' }));

      expect(await screen.findByText('Duplicate test case name')).toBeTruthy();
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });
  });
});
