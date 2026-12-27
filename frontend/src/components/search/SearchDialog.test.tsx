import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import SearchDialog from './SearchDialog';

const {
  mockSearch,
  mockSearchSemantic,
  mockGetMetadataKeys,
  mockGetTree,
  mockListByProject,
  mockCreateTag,
  mockPush,
  mockCloseModal,
  mockUseAppStore,
  mockSetSearchFilterPrefs,
} = vi.hoisted(() => ({
  mockSearch: vi.fn(),
  mockSearchSemantic: vi.fn(),
  mockGetMetadataKeys: vi.fn(),
  mockGetTree: vi.fn(),
  mockListByProject: vi.fn(),
  mockCreateTag: vi.fn(),
  mockPush: vi.fn(),
  mockCloseModal: vi.fn(),
  mockUseAppStore: vi.fn(),
  mockSetSearchFilterPrefs: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    search: mockSearch,
    searchSemantic: mockSearchSemantic,
    getMetadataKeys: mockGetMetadataKeys,
  },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    getTree: mockGetTree,
  },
}));

vi.mock('@/lib/api/tags', () => ({
  tagsApi: {
    listByProject: mockListByProject,
    create: mockCreateTag,
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({ children, href, onClick }: any) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));

vi.mock('@/store', () => ({
  useAppStore: mockUseAppStore,
}));

vi.mock('@/components/ui/Dialog', () => ({
  Dialog: ({ open, children }: any) => (open ? <div data-testid="dialog">{children}</div> : null),
  DialogContent: ({ children, className }: any) => (
    <div data-testid="dialog-content" className={className}>
      {children}
    </div>
  ),
}));

vi.mock('@/components/ui/Input', () => ({
  default: ({ ref, value, onChange, onKeyDown, placeholder, className }: any) => (
    <input
      ref={ref}
      value={value}
      onChange={onChange}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      className={className}
      data-testid="search-input"
    />
  ),
}));

vi.mock('@/components/ui/Spinner', () => ({
  default: ({ className }: any) => <div data-testid="spinner" className={className} />,
}));

vi.mock('@/components/ui/TagSelector', () => ({
  default: ({ allTags, selectedIds, onSelect, onDeselect, onCreate }: any) => (
    <div data-testid="tag-selector">
      {allTags.map((t: any) => (
        <button
          key={t.id}
          data-testid={`tag-${t.id}`}
          onClick={() => (selectedIds.includes(t.id) ? onDeselect(t.id) : onSelect(t.id))}
        >
          {t.name}
        </button>
      ))}
      {onCreate && (
        <button data-testid="create-tag-btn" onClick={() => onCreate('new-tag')}>
          Create tag
        </button>
      )}
    </div>
  ),
}));

vi.mock('@/components/ui/FolderSelector', () => ({
  default: ({ folders, selectedId, onSelect }: any) => (
    <div data-testid="folder-selector">
      {folders.map((f: any) => (
        <button
          key={f.id}
          data-testid={`folder-${f.id}`}
          style={{ fontWeight: selectedId === f.id ? 'bold' : 'normal' }}
          onClick={() => onSelect(selectedId === f.id ? null : f.id)}
        >
          {f.name}
        </button>
      ))}
    </div>
  ),
}));

/**
 * `searchFilterPrefs` is a stable module-level reference on purpose: the arrays
 * feed the search effect's dependency list, so a fresh object per render would
 * re-trigger the effect forever.
 */
const DEFAULT_PREFS = { status: ['active'], priority: ['critical', 'high', 'medium'], coverage: [] };

function mockStore(overrides: Record<string, any> = {}) {
  return {
    activeModal: 'search' as const,
    closeModal: mockCloseModal,
    activeProjectId: 1,
    searchFilterPrefs: DEFAULT_PREFS,
    setSearchFilterPrefs: mockSetSearchFilterPrefs,
    ...overrides,
  };
}

const sampleResults = [
  {
    id: 10,
    refId: 'TC-001',
    title: 'Login Test',
    projectId: 1,
    folderId: 5,
    status: 'active',
    priority: 'high',
    folder: { name: 'Auth' },
  },
  {
    id: 20,
    refId: 'TC-002',
    title: 'Signup Test',
    projectId: 1,
    folderId: 5,
    status: 'draft',
    priority: 'medium',
    similarity: 0.85,
    folder: { name: 'Auth' },
  },
];

const sampleFolders = [
  { id: 5, name: 'Auth', children: [] },
  { id: 6, name: 'Payments', children: [] },
];

const sampleTags = [
  { id: 1, name: 'smoke', color: '#fff' },
  { id: 2, name: 'regression', color: '#000' },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });

  mockUseAppStore.mockReturnValue(mockStore());
  mockGetTree.mockResolvedValue({ data: sampleFolders });
  mockListByProject.mockResolvedValue({ data: sampleTags });
  mockSearch.mockResolvedValue({ data: sampleResults, meta: { total: 2 } });
  mockSearchSemantic.mockResolvedValue({ data: sampleResults });
  mockGetMetadataKeys.mockResolvedValue({
    data: [
      { key: 'env', values: ['prod', 'staging'] },
      { key: 'jira', values: ['NV-1'] },
    ],
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/**
 * Both collapsible headers render an "N active filter(s)" badge, so a bare
 * getByText is ambiguous — scope to the header being asserted on.
 */
function summaryOf(section: 'Basic Filter' | 'Advanced Filter') {
  return within(screen.getByRole('button', { name: new RegExp(section) }));
}

/**
 * Titles/refIds are rendered through `highlightMatch`, which wraps the matched
 * substring in a <mark>. getByText compares a single text node and therefore
 * misses split text, so match on the element's full textContent instead.
 */
function byWholeText(text: string) {
  return screen.getByText((_content, el) => {
    if (!el) return false;
    if (el.textContent !== text) return false;
    // Only the innermost element holding the text, not its ancestors.
    return !Array.from(el.children).some((c) => c.textContent === text);
  });
}

describe('SearchDialog', () => {
  it('does not render when modal is not search', () => {
    mockUseAppStore.mockReturnValue(mockStore({ activeModal: null }));
    render(<SearchDialog />);
    expect(screen.queryByTestId('dialog')).toBeNull();
  });

  it('renders dialog when modal is search', () => {
    render(<SearchDialog />);
    expect(screen.getByTestId('dialog')).toBeTruthy();
  });

  it('shows placeholder when query is empty', () => {
    render(<SearchDialog />);
    expect(screen.getByText('Start typing, or pick a filter, to search…')).toBeTruthy();
  });

  it('renders project scope toggle when activeProjectId is set', () => {
    render(<SearchDialog />);
    expect(screen.getByText('This project')).toBeTruthy();
  });

  it('toggles project scope on click', () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('This project'));
    expect(screen.getByText('All projects')).toBeTruthy();
    fireEvent.click(screen.getByText('All projects'));
    expect(screen.getByText('This project')).toBeTruthy();
  });

  it('hides semantic toggle when scope is set to all projects', () => {
    render(<SearchDialog />);
    expect(screen.getByText('AI')).toBeTruthy();
    fireEvent.click(screen.getByText('This project'));
    expect(screen.queryByText('AI')).toBeNull();
  });

  it('displays results after debounced keyword search', async () => {
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'login' } });

    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(byWholeText('Login Test')).toBeTruthy();
      expect(byWholeText('Signup Test')).toBeTruthy();
      expect(byWholeText('TC-001')).toBeTruthy();
      expect(byWholeText('TC-002')).toBeTruthy();
    });

    // The basic pills always contribute their defaults.
    expect(mockSearch).toHaveBeenCalledWith({
      q: 'login',
      projectId: 1,
      folderId: undefined,
      tags: undefined,
      metadata: undefined,
      status: ['active'],
      priority: ['critical', 'high', 'medium'],
      automationTestCoverage: undefined,
      limit: 10,
    });
  });

  it('shows no results message when search returns empty', async () => {
    mockSearch.mockResolvedValue({ data: [], meta: { total: 0 } });
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'nonexistent' } });

    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(screen.getByText(/No results for/)).toBeTruthy();
    });
  });

  it('clears results when query is emptied', async () => {
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(byWholeText('Login Test')).toBeTruthy();
    });

    fireEvent.change(input, { target: { value: '' } });
    await vi.advanceTimersByTimeAsync(300);

    expect(screen.getByText('Start typing, or pick a filter, to search…')).toBeTruthy();
  });

  it('uses semantic search API when semantic mode is enabled', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('AI'));

    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'login' } });

    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => {
      expect(mockSearchSemantic).toHaveBeenCalledWith(1, 'login', 10, {
        tags: undefined,
        folderId: undefined,
        metadata: undefined,
        status: ['active'],
        priority: ['critical', 'high', 'medium'],
        automationTestCoverage: undefined,
      });
    });
  });

  it('navigates and closes modal on result click', async () => {
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'login' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(byWholeText('Login Test')).toBeTruthy();
    });

    fireEvent.click(byWholeText('Login Test'));
    expect(mockPush).toHaveBeenCalledWith('/projects/1/test-cases/10');
    expect(mockCloseModal).toHaveBeenCalledTimes(1);
  });

  it('supports keyboard navigation with arrow keys and enter', async () => {
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(byWholeText('Login Test')).toBeTruthy();
    });

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockPush).toHaveBeenCalledWith('/projects/1/test-cases/20');
  });

  it('clamps highlight index at boundaries', async () => {
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(byWholeText('Login Test')).toBeTruthy();
    });

    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockPush).toHaveBeenCalledWith('/projects/1/test-cases/10');
  });

  it('expands and collapses filter section', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));
    expect(screen.getByText('Folder')).toBeTruthy();
    expect(screen.getByText('Tags')).toBeTruthy();
    expect(screen.getByText('Metadata')).toBeTruthy();

    fireEvent.click(screen.getByText('Advanced Filter'));
    expect(screen.queryByText('Folder')).toBeNull();
  });

  it('selects a folder filter and passes it to search API', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));

    await waitFor(() => {
      expect(screen.getByTestId('folder-selector')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('folder-5'));

    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(mockSearch).toHaveBeenCalledWith(
        expect.objectContaining({ folderId: 5 }),
      );
    });
  });

  it('selects a tag filter and passes tag names to search API', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));

    await waitFor(() => {
      expect(screen.getByTestId('tag-selector')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('tag-1'));

    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(mockSearch).toHaveBeenCalledWith(
        expect.objectContaining({ tags: ['smoke'] }),
      );
    });
  });

  it('deselects a tag filter', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));

    await waitFor(() => {
      expect(screen.getByTestId('tag-selector')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('tag-1'));
    fireEvent.click(screen.getByTestId('tag-1'));

    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(mockSearch).toHaveBeenCalledWith(
        expect.objectContaining({ tags: undefined }),
      );
    });
  });

  it('shows active filter count badge', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));

    await waitFor(() => {
      expect(screen.getByTestId('tag-selector')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('tag-1'));
    expect(summaryOf('Advanced Filter').getByText('1 active filter')).toBeTruthy();

    // A second tag refines the same filter — it does not add another one.
    fireEvent.click(screen.getByTestId('tag-2'));
    expect(summaryOf('Advanced Filter').getByText('1 active filter')).toBeTruthy();
  });

  it('counts each advanced filter once, however many values it holds', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));

    await waitFor(() => expect(screen.getByTestId('tag-selector')).toBeTruthy());

    fireEvent.click(screen.getByTestId('tag-1'));
    fireEvent.click(screen.getByTestId('tag-2'));
    fireEvent.change(screen.getByLabelText('Metadata key'), { target: { value: 'env' } });
    fireEvent.change(screen.getByLabelText('Metadata value'), { target: { value: 'prod' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    // Two tags plus one metadata pair is two filters, not three.
    expect(summaryOf('Advanced Filter').getByText('2 active filters')).toBeTruthy();
  });

  it('never persists advanced filter values', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));

    await waitFor(() => expect(screen.getByTestId('folder-selector')).toBeTruthy());
    fireEvent.click(screen.getByTestId('folder-5'));
    fireEvent.click(screen.getByTestId('tag-1'));

    // Only the basic pills are a stored preference; advanced filters are
    // per-search and reset when the dialog reopens.
    expect(mockSetSearchFilterPrefs).not.toHaveBeenCalled();
  });

  it('clears all filters on clear all click', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));

    await waitFor(() => {
      expect(screen.getByTestId('folder-selector')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('folder-5'));
    fireEvent.click(screen.getByTestId('tag-1'));

    // Two distinct filters: folder and tags.
    expect(summaryOf('Advanced Filter').getByText('2 active filters')).toBeTruthy();

    fireEvent.click(screen.getByText('Clear all'));

    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(mockSearch).toHaveBeenCalledWith(
        expect.objectContaining({ folderId: undefined, tags: undefined }),
      );
    });
  });

  it('displays footer keyboard hints', () => {
    render(<SearchDialog />);
    expect(screen.getByText('navigate')).toBeTruthy();
    expect(screen.getByText('open')).toBeTruthy();
    expect(screen.getByText('close')).toBeTruthy();
  });

  it('shows result count in footer', async () => {
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(screen.getByText('2 results')).toBeTruthy();
    });
  });

  it('searches on a filter alone when the query box is empty', async () => {
    // Regression: the debounced effect used to bail out on an empty query, so
    // selecting a tag issued no request at all while the filter badge counted it.
    render(<SearchDialog />);

    await waitFor(() => expect(screen.getByText('Advanced Filter')).toBeTruthy());
    fireEvent.click(screen.getByText('Advanced Filter'));
    await waitFor(() => expect(screen.getByTestId('tag-1')).toBeTruthy());
    fireEvent.click(screen.getByTestId('tag-1'));

    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() =>
      expect(mockSearch).toHaveBeenCalledWith(
        expect.objectContaining({ q: '', tags: ['smoke'] }),
      ),
    );
  });

  it('keeps the idle placeholder when there is neither query nor filter', async () => {
    render(<SearchDialog />);
    await vi.advanceTimersByTimeAsync(300);

    expect(mockSearch).not.toHaveBeenCalled();
    expect(screen.getByText('Start typing, or pick a filter, to search…')).toBeTruthy();
  });

  it('shows which fields matched', async () => {
    mockSearch.mockResolvedValue({
      data: [{ ...sampleResults[0], match: { fields: ['title', 'content'], score: 1 } }],
      meta: { total: 1 },
    });
    render(<SearchDialog />);
    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'login' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => expect(screen.getByText('matched')).toBeTruthy());
    expect(screen.getByText('title')).toBeTruthy();
    expect(screen.getByText('content')).toBeTruthy();
  });

  it('names the matched tag in the chip', async () => {
    mockSearch.mockResolvedValue({
      data: [{ ...sampleResults[0], match: { fields: ['tag'], tags: ['smoke'], score: 0.9 } }],
      meta: { total: 1 },
    });
    render(<SearchDialog />);
    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'smoke' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => expect(screen.getByText('tag: smoke')).toBeTruthy());
  });

  it('renders a highlighted content snippet', async () => {
    mockSearch.mockResolvedValue({
      data: [{
        ...sampleResults[0],
        match: { fields: ['content'], snippet: '…the user opens the login page…', score: 0.5 },
      }],
      meta: { total: 1 },
    });
    render(<SearchDialog />);
    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'login' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      const marks = document.querySelectorAll('mark');
      expect(Array.from(marks).some((m) => m.textContent === 'login')).toBe(true);
    });
  });

  it('explains a fuzzy-only hit, which has no matched field', async () => {
    mockSearch.mockResolvedValue({
      data: [{ ...sampleResults[0], match: { fields: [], score: 0.27 } }],
      meta: { total: 1 },
    });
    render(<SearchDialog />);
    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'lgoin' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => expect(screen.getByText('similar spelling')).toBeTruthy());
  });

  it('shows the total count when it exceeds the page size', async () => {
    mockSearch.mockResolvedValue({
      data: sampleResults,
      meta: { total: 25 },
    });
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(screen.getByText('25 results')).toBeTruthy();
    });
  });

  it('shows semantic match count in footer for semantic mode', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('AI'));

    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'login' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => {
      expect(screen.getByText('2 semantic matches')).toBeTruthy();
    });
  });

  it('handles search API errors gracefully', async () => {
    mockSearch.mockRejectedValue(new Error('Network error'));
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(screen.getByText(/No results for/)).toBeTruthy();
    });
  });

  it('loads folders and tags on dialog open', async () => {
    render(<SearchDialog />);
    await waitFor(() => {
      expect(mockGetTree).toHaveBeenCalledWith(1);
      expect(mockListByProject).toHaveBeenCalledWith(1);
    });
  });

  it('displays folder name in result row', async () => {
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(screen.getAllByText('Auth').length).toBeGreaterThan(0);
    });
  });

  it('renders without activeProjectId', () => {
    mockUseAppStore.mockReturnValue(mockStore({ activeProjectId: null }));
    render(<SearchDialog />);
    expect(screen.queryByText('This project')).toBeNull();
    expect(screen.queryByText('Advanced Filter')).toBeNull();
  });

  it('searches without project scope when activeProjectId is null', async () => {
    mockUseAppStore.mockReturnValue(mockStore({ activeProjectId: null }));
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(mockSearch).toHaveBeenCalledWith(
        expect.objectContaining({ projectId: undefined }),
      );
    });
  });

  /** Fills the metadata key/value inputs and clicks Add. */
  async function addMetadataFilter(key: string, value: string) {
    fireEvent.click(screen.getByText('Advanced Filter'));
    await waitFor(() => expect(screen.getByLabelText('Metadata key')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Metadata key'), { target: { value: key } });
    fireEvent.change(screen.getByLabelText('Metadata value'), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  }

  it('adds and removes metadata filters through the inline inputs', async () => {
    render(<SearchDialog />);

    await addMetadataFilter('env', 'prod');
    expect(screen.getByText('env:prod')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Remove env filter'));
    expect(screen.queryByText('env:prod')).toBeNull();
  });

  it('suggests metadata keys from the project', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));

    await waitFor(() => expect(screen.getByLabelText('Metadata key')).toBeTruthy());
    fireEvent.focus(screen.getByLabelText('Metadata key'));

    await waitFor(() => {
      expect(screen.getByText('env')).toBeTruthy();
      expect(screen.getByText('jira')).toBeTruthy();
    });
  });

  it('suggests only the values recorded for the chosen key', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));
    await waitFor(() => expect(screen.getByLabelText('Metadata key')).toBeTruthy());

    fireEvent.change(screen.getByLabelText('Metadata key'), { target: { value: 'env' } });
    fireEvent.focus(screen.getByLabelText('Metadata value'));

    await waitFor(() => expect(screen.getByText('prod')).toBeTruthy());
    expect(screen.getByText('staging')).toBeTruthy();
    // 'jira' belongs to another key
    expect(screen.queryByText('NV-1')).toBeNull();
  });

  it('will not add a filter with an empty key or value', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));
    await waitFor(() => expect(screen.getByLabelText('Metadata key')).toBeTruthy());

    fireEvent.change(screen.getByLabelText('Metadata key'), { target: { value: 'env' } });

    expect(screen.getByRole('button', { name: 'Add' })).toHaveProperty('disabled', true);
  });

  it('passes metadata filters to search API', async () => {
    render(<SearchDialog />);
    await addMetadataFilter('env', 'prod');

    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(mockSearch).toHaveBeenCalledWith(
        expect.objectContaining({ metadata: [{ key: 'env', value: 'prod' }] }),
      );
    });
  });

  it('passes metadata filters to semantic search too', async () => {
    // Semantic mode used to drop them silently.
    render(<SearchDialog />);
    await addMetadataFilter('env', 'prod');
    fireEvent.click(screen.getByText('AI'));

    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'login' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => {
      expect(mockSearchSemantic).toHaveBeenCalledWith(
        1, 'login', 10,
        expect.objectContaining({ metadata: [{ key: 'env', value: 'prod' }] }),
      );
    });
  });

  it('passes folder and tag filters to semantic search', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('AI'));
    fireEvent.click(screen.getByText('Advanced Filter'));

    await waitFor(() => {
      expect(screen.getByTestId('folder-selector')).toBeTruthy();
      expect(screen.getByTestId('tag-selector')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('folder-5'));
    fireEvent.click(screen.getByTestId('tag-1'));

    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'login' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => {
      expect(mockSearchSemantic).toHaveBeenCalledWith(
        1,
        'login',
        10,
        expect.objectContaining({ tags: ['smoke'], folderId: 5 }),
      );
    });
  });

  // The backend returns [] rather than an error when embeddings are off, so
  // without these the UI cannot tell "disabled" from "no matches".
  describe('when the server reports semantic search is unavailable', () => {
    beforeEach(() => {
      mockUseAppStore.mockReturnValue(mockStore({ semanticSearchEnabled: false }));
    });

    it('disables the AI toggle and explains why', () => {
      render(<SearchDialog />);

      expect((screen.getByText('AI') as HTMLButtonElement).disabled).toBe(true);
      expect(screen.getByText(/AI search unavailable/)).toBeTruthy();
    });

    it('does not call the semantic API even if the toggle is clicked', async () => {
      render(<SearchDialog />);
      fireEvent.click(screen.getByText('AI'));

      fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'login' } });
      await vi.advanceTimersByTimeAsync(500);

      await waitFor(() => expect(mockSearch).toHaveBeenCalled());
      expect(mockSearchSemantic).not.toHaveBeenCalled();
    });
  });

  it('leaves the AI toggle enabled and unexplained while the probe is pending', () => {
    mockUseAppStore.mockReturnValue(mockStore({ semanticSearchEnabled: null }));
    render(<SearchDialog />);

    expect((screen.getByText('AI') as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/AI search unavailable/)).toBeNull();
  });

  it('falls back to keyword search if the probe resolves to false after AI was enabled', async () => {
    const { rerender } = render(<SearchDialog />);
    fireEvent.click(screen.getByText('AI'));

    mockUseAppStore.mockReturnValue(mockStore({ semanticSearchEnabled: false }));
    rerender(<SearchDialog />);

    fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'login' } });
    await vi.advanceTimersByTimeAsync(500);

    await waitFor(() => expect(mockSearch).toHaveBeenCalled());
    expect(mockSearchSemantic).not.toHaveBeenCalled();
  });

  describe('basic filter pills', () => {
    const expandBasic = () => fireEvent.click(screen.getByText('Basic Filter'));

    it('stays collapsed until asked', () => {
      render(<SearchDialog />);

      expect(screen.queryByText('Coverage')).toBeNull();

      expandBasic();

      expect(screen.getByText('Coverage')).toBeTruthy();
      expect(screen.getByText('Priority')).toBeTruthy();
      expect(screen.getByText('Status')).toBeTruthy();
      // Advanced filters are a separate section and stay collapsed.
      expect(screen.queryByText('Folder')).toBeNull();
    });

    it('reports how many groups are narrowing while collapsed', () => {
      render(<SearchDialog />);

      // Defaults narrow status and priority; coverage is "All".
      expect(summaryOf('Basic Filter').getByText('2 active filters')).toBeTruthy();
    });

    it('singularises the summary for one group', () => {
      mockUseAppStore.mockReturnValue(
        mockStore({ searchFilterPrefs: { status: ['active'], priority: [], coverage: [] } }),
      );
      render(<SearchDialog />);

      expect(summaryOf('Basic Filter').getByText('1 active filter')).toBeTruthy();
    });

    it('reports nothing when no group narrows', () => {
      mockUseAppStore.mockReturnValue(
        mockStore({ searchFilterPrefs: { status: [], priority: [], coverage: [] } }),
      );
      render(<SearchDialog />);

      expect(summaryOf('Basic Filter').queryByText(/active filter/)).toBeNull();
    });

    it('does not count a group with every value selected, which narrows nothing', () => {
      mockUseAppStore.mockReturnValue(
        mockStore({
          searchFilterPrefs: {
            status: ['draft', 'active', 'deprecated'],
            priority: ['critical'],
            coverage: [],
          },
        }),
      );
      render(<SearchDialog />);

      expect(summaryOf('Basic Filter').getByText('1 active filter')).toBeTruthy();
    });

    it('preselects the stored defaults', () => {
      render(<SearchDialog />);
      expandBasic();

      expect(screen.getByRole('button', { name: 'active' }).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('button', { name: 'draft' }).getAttribute('aria-pressed')).toBe('false');
      // Coverage unfiltered, so "All" is the active pill.
      expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true');
    });

    it('persists a toggle through the store rather than local state', () => {
      render(<SearchDialog />);
      expandBasic();
      fireEvent.click(screen.getByRole('button', { name: 'draft' }));

      expect(mockSetSearchFilterPrefs).toHaveBeenCalledWith(
        expect.objectContaining({ status: ['active', 'draft'] }),
      );
    });

    it('restores whatever was stored previously', () => {
      mockUseAppStore.mockReturnValue(
        mockStore({ searchFilterPrefs: { status: ['deprecated'], priority: [], coverage: ['auto'] } }),
      );
      render(<SearchDialog />);
      expandBasic();

      expect(screen.getByRole('button', { name: 'deprecated' }).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('button', { name: 'Auto' }).getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('false');
    });

    it('omits an empty group so the backend treats it as unfiltered', async () => {
      mockUseAppStore.mockReturnValue(
        mockStore({ searchFilterPrefs: { status: [], priority: [], coverage: [] } }),
      );
      render(<SearchDialog />);

      fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'login' } });
      await vi.advanceTimersByTimeAsync(300);

      await waitFor(() =>
        expect(mockSearch).toHaveBeenCalledWith(
          expect.objectContaining({
            status: undefined,
            priority: undefined,
            automationTestCoverage: undefined,
          }),
        ),
      );
    });

    it('sends the coverage filter once values are selected', async () => {
      mockUseAppStore.mockReturnValue(
        mockStore({ searchFilterPrefs: { status: [], priority: [], coverage: ['auto', 'manual'] } }),
      );
      render(<SearchDialog />);

      fireEvent.change(screen.getByTestId('search-input'), { target: { value: 'login' } });
      await vi.advanceTimersByTimeAsync(300);

      await waitFor(() =>
        expect(mockSearch).toHaveBeenCalledWith(
          expect.objectContaining({ automationTestCoverage: ['auto', 'manual'] }),
        ),
      );
    });

    it('clears coverage when All is clicked', () => {
      mockUseAppStore.mockReturnValue(
        mockStore({ searchFilterPrefs: { status: [], priority: [], coverage: ['auto'] } }),
      );
      render(<SearchDialog />);
      expandBasic();

      fireEvent.click(screen.getByRole('button', { name: 'All' }));

      expect(mockSetSearchFilterPrefs).toHaveBeenCalledWith(
        expect.objectContaining({ coverage: [] }),
      );
    });

    it('does not search on an empty query even though the pills have defaults', async () => {
      render(<SearchDialog />);
      await vi.advanceTimersByTimeAsync(500);

      // Defaults match ~14k cases and a global search is slow; the pills refine
      // a search, they do not start one.
      expect(mockSearch).not.toHaveBeenCalled();
      expect(mockSearchSemantic).not.toHaveBeenCalled();
    });

    it('leaves the advanced filter count untouched', () => {
      render(<SearchDialog />);

      // Only advanced filters count; otherwise the badge would always be lit.
      expect(screen.queryByText('Clear all')).toBeNull();
    });
  });

  describe('filter help', () => {
    it('explains tags on demand', async () => {
      render(<SearchDialog />);
      fireEvent.click(screen.getByText('Advanced Filter'));

      await waitFor(() => expect(screen.getByLabelText('What is a tag?')).toBeTruthy());
      expect(screen.queryByText(/Labels on a test case/)).toBeNull();

      fireEvent.click(screen.getByLabelText('What is a tag?'));
      expect(screen.getByText(/Labels on a test case/)).toBeTruthy();
    });

    it('explains metadata on demand', async () => {
      render(<SearchDialog />);
      fireEvent.click(screen.getByText('Advanced Filter'));

      await waitFor(() => expect(screen.getByLabelText('What is metadata?')).toBeTruthy());
      fireEvent.click(screen.getByLabelText('What is metadata?'));

      expect(screen.getByText(/Key\/value strings attached to a test case/)).toBeTruthy();
    });

    it('closes the popover on Escape without closing the dialog', async () => {
      render(<SearchDialog />);
      fireEvent.click(screen.getByText('Advanced Filter'));
      await waitFor(() => expect(screen.getByLabelText('What is a tag?')).toBeTruthy());

      fireEvent.click(screen.getByLabelText('What is a tag?'));
      fireEvent.keyDown(screen.getByLabelText('What is a tag?'), { key: 'Escape' });

      expect(screen.queryByText(/Labels on a test case/)).toBeNull();
      expect(mockCloseModal).not.toHaveBeenCalled();
    });
  });

  it('creates a new tag via TagSelector onCreate', async () => {
    mockCreateTag.mockResolvedValue({ data: { id: 99, name: 'new-tag', color: '#f00', projectId: 1 } });
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Advanced Filter'));

    await waitFor(() => {
      expect(screen.getByTestId('tag-selector')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('create-tag-btn'));

    await waitFor(() => {
      expect(mockCreateTag).toHaveBeenCalledWith(1, { name: 'new-tag' });
    });
  });
});
