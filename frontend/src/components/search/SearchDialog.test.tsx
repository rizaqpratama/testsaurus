import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import SearchDialog from './SearchDialog';

const {
  mockSearch,
  mockSearchSemantic,
  mockGetTree,
  mockListByProject,
  mockCreateTag,
  mockPush,
  mockCloseModal,
  mockUseAppStore,
} = vi.hoisted(() => ({
  mockSearch: vi.fn(),
  mockSearchSemantic: vi.fn(),
  mockGetTree: vi.fn(),
  mockListByProject: vi.fn(),
  mockCreateTag: vi.fn(),
  mockPush: vi.fn(),
  mockCloseModal: vi.fn(),
  mockUseAppStore: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    search: mockSearch,
    searchSemantic: mockSearchSemantic,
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

function mockStore(overrides: Record<string, any> = {}) {
  return {
    activeModal: 'search' as const,
    closeModal: mockCloseModal,
    activeProjectId: 1,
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
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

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
    expect(screen.getByText('Start typing to search…')).toBeTruthy();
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
      expect(screen.getByText('Login Test')).toBeTruthy();
      expect(screen.getByText('Signup Test')).toBeTruthy();
      expect(screen.getByText('TC-001')).toBeTruthy();
      expect(screen.getByText('TC-002')).toBeTruthy();
    });

    expect(mockSearch).toHaveBeenCalledWith({
      q: 'login',
      projectId: 1,
      folderId: undefined,
      tags: undefined,
      metadata: undefined,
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
      expect(screen.getByText('Login Test')).toBeTruthy();
    });

    fireEvent.change(input, { target: { value: '' } });
    await vi.advanceTimersByTimeAsync(300);

    expect(screen.getByText('Start typing to search…')).toBeTruthy();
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
      });
    });
  });

  it('navigates and closes modal on result click', async () => {
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'login' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(screen.getByText('Login Test')).toBeTruthy();
    });

    fireEvent.click(screen.getByText('Login Test'));
    expect(mockPush).toHaveBeenCalledWith('/projects/1/test-cases/10');
    expect(mockCloseModal).toHaveBeenCalledTimes(1);
  });

  it('supports keyboard navigation with arrow keys and enter', async () => {
    render(<SearchDialog />);
    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(screen.getByText('Login Test')).toBeTruthy();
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
      expect(screen.getByText('Login Test')).toBeTruthy();
    });

    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockPush).toHaveBeenCalledWith('/projects/1/test-cases/10');
  });

  it('expands and collapses filter section', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Filters'));
    expect(screen.getByText('Folder')).toBeTruthy();
    expect(screen.getByText('Tags')).toBeTruthy();
    expect(screen.getByText('Metadata')).toBeTruthy();

    fireEvent.click(screen.getByText('Filters'));
    expect(screen.queryByText('Folder')).toBeNull();
  });

  it('selects a folder filter and passes it to search API', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Filters'));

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
    fireEvent.click(screen.getByText('Filters'));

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
    fireEvent.click(screen.getByText('Filters'));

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
    fireEvent.click(screen.getByText('Filters'));

    await waitFor(() => {
      expect(screen.getByTestId('tag-selector')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('tag-1'));
    expect(screen.getByText('1')).toBeTruthy();

    fireEvent.click(screen.getByTestId('tag-2'));
    expect(screen.getByText('2')).toBeTruthy();
  });

  it('clears all filters on clear all click', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Filters'));

    await waitFor(() => {
      expect(screen.getByTestId('folder-selector')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('folder-5'));
    fireEvent.click(screen.getByTestId('tag-1'));

    expect(screen.getByText('2')).toBeTruthy();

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
    expect(screen.queryByText('Filters')).toBeNull();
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

  it('adds and removes metadata filters', async () => {
    (window as any).prompt = vi.fn();
    const promptSpy = vi.spyOn(window, 'prompt');
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Filters'));

    await waitFor(() => {
      expect(screen.getByText('Metadata')).toBeTruthy();
    });

    promptSpy.mockReturnValueOnce('env');
    promptSpy.mockReturnValueOnce('prod');
    fireEvent.click(screen.getByText('+ Add'));

    expect(screen.getByText('env:prod')).toBeTruthy();

    const removeBtn = screen.getByText('env:prod').closest('div')!.querySelector('button')!;
    fireEvent.click(removeBtn);

    expect(screen.queryByText('env:prod')).toBeNull();
    promptSpy.mockRestore();
  });

  it('passes metadata filters to search API', async () => {
    (window as any).prompt = vi.fn();
    const promptSpy = vi.spyOn(window, 'prompt');
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Filters'));

    await waitFor(() => {
      expect(screen.getByText('Metadata')).toBeTruthy();
    });

    promptSpy.mockReturnValueOnce('env');
    promptSpy.mockReturnValueOnce('prod');
    fireEvent.click(screen.getByText('+ Add'));

    const input = screen.getByTestId('search-input');
    fireEvent.change(input, { target: { value: 'test' } });
    await vi.advanceTimersByTimeAsync(300);

    await waitFor(() => {
      expect(mockSearch).toHaveBeenCalledWith(
        expect.objectContaining({ metadata: [{ key: 'env', value: 'prod' }] }),
      );
    });
    promptSpy.mockRestore();
  });

  it('passes folder and tag filters to semantic search', async () => {
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('AI'));
    fireEvent.click(screen.getByText('Filters'));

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
      expect(mockSearchSemantic).toHaveBeenCalledWith(1, 'login', 10, {
        tags: ['smoke'],
        folderId: 5,
      });
    });
  });

  it('creates a new tag via TagSelector onCreate', async () => {
    mockCreateTag.mockResolvedValue({ data: { id: 99, name: 'new-tag', color: '#f00', projectId: 1 } });
    render(<SearchDialog />);
    fireEvent.click(screen.getByText('Filters'));

    await waitFor(() => {
      expect(screen.getByTestId('tag-selector')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('create-tag-btn'));

    await waitFor(() => {
      expect(mockCreateTag).toHaveBeenCalledWith(1, { name: 'new-tag' });
    });
  });
});
