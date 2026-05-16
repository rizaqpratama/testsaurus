import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import AdminPromptDetailPage from './page';
import { promptTemplatesApi } from '@/lib/api/prompt-templates';

const mockVersion = {
  id: 1,
  label: 'v1',
  isActive: true,
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  blocks: [
    { id: 10, key: 'system_prompt', content: 'You are a helpful assistant.', position: 1 },
    { id: 11, key: 'user_prompt', content: 'What is {{topic}}?', position: 2 },
  ],
};

vi.mock('@/lib/api/prompt-templates', () => ({
  promptTemplatesApi: {
    getVersion: vi.fn(),
    updateBlock: vi.fn(),
  },
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ children, onClick, disabled, variant, size }: any) => (
    <button onClick={onClick} disabled={disabled} data-variant={variant} data-size={size}>
      {children}
    </button>
  ),
}));

vi.mock('@/components/ui/Spinner', () => ({
  default: () => <div data-testid="spinner">Loading...</div>,
}));

const mockRouterReplace = vi.fn();
const mockRouterPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: mockRouterReplace,
    push: mockRouterPush,
  }),
  useParams: () => ({ id: '1' }),
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn(),
}));

import { useAppStore } from '@/store';

const mockUseAppStore = useAppStore as ReturnType<typeof vi.fn>;

describe('AdminPromptDetailPage', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAppStore.mockReturnValue({
      currentUser: { isSuperAdmin: true },
      userReady: true,
    });
    (promptTemplatesApi.getVersion as ReturnType<typeof vi.fn>).mockResolvedValue({ data: mockVersion });
  });

  it('redirects non-super-admin users', async () => {
    mockUseAppStore.mockReturnValue({
      currentUser: { isSuperAdmin: false },
      userReady: true,
    });
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(mockRouterReplace).toHaveBeenCalledWith('/');
    });
  });

  it('shows spinner while loading', () => {
    (promptTemplatesApi.getVersion as ReturnType<typeof vi.fn>).mockImplementation(
      () => new Promise(() => {})
    );
    render(<AdminPromptDetailPage />);
    const spinners = screen.getAllByText('Loading...');
    expect(spinners.length).toBeGreaterThan(0);
  });

  it('renders version label after loading', async () => {
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(screen.getAllByText('v1')[0]).toBeTruthy();
    });
  });

  it('shows active badge for active version', async () => {
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(screen.getAllByText('Active')[0]).toBeTruthy();
    });
  });

  it('renders block keys', async () => {
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(screen.getAllByText('system_prompt')[0]).toBeTruthy();
    });
    expect(screen.getAllByText('user_prompt')[0]).toBeTruthy();
  });

  it('renders block content in textareas', async () => {
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      const textareas = screen.getAllByRole('textbox');
      expect(textareas[0]).toBeTruthy();
      expect((textareas[0] as HTMLTextAreaElement).value).toBe('You are a helpful assistant.');
    });
  });

  it('updates draft when textarea is changed', async () => {
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(screen.getAllByRole('textbox').length).toBeGreaterThanOrEqual(2);
    });
    const textareas = screen.getAllByRole('textbox');
    fireEvent.change(textareas[0], { target: { value: 'New content' } });
    expect((textareas[0] as HTMLTextAreaElement).value).toBe('New content');
  });

  it('shows save button for each block', async () => {
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      const saveButtons = screen.getAllByText('Save');
      expect(saveButtons.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('calls updateBlock when save is clicked', async () => {
    (promptTemplatesApi.updateBlock as ReturnType<typeof vi.fn>).mockResolvedValue({});
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(screen.getAllByRole('textbox').length).toBeGreaterThanOrEqual(2);
    });
    const textareas = screen.getAllByRole('textbox');
    fireEvent.change(textareas[0], { target: { value: 'Updated content' } });
    const saveButtons = screen.getAllByText('Save');
    fireEvent.click(saveButtons[0]);
    await waitFor(() => {
      expect(promptTemplatesApi.updateBlock).toHaveBeenCalledWith(1, 10, 'Updated content');
    });
  });

  it('shows saved indicator after save', async () => {
    (promptTemplatesApi.updateBlock as ReturnType<typeof vi.fn>).mockResolvedValue({});
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(screen.getAllByRole('textbox').length).toBeGreaterThanOrEqual(2);
    });
    const textareas = screen.getAllByRole('textbox');
    fireEvent.change(textareas[0], { target: { value: 'Updated content' } });
    const saveButtons = screen.getAllByText('Save');
    fireEvent.click(saveButtons[0]);
    await waitFor(() => {
      expect(screen.getAllByText('Saved')[0]).toBeTruthy();
    });
  });

  it('disables save button when content is unchanged', async () => {
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      const saveButtons = screen.getAllByText('Save');
      expect(saveButtons[0].hasAttribute('disabled')).toBe(true);
    });
  });

  it('enables save button when content is changed', async () => {
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(screen.getAllByRole('textbox').length).toBeGreaterThanOrEqual(2);
    });
    const textareas = screen.getAllByRole('textbox');
    fireEvent.change(textareas[0], { target: { value: 'Changed content' } });
    await waitFor(() => {
      const saveButtons = screen.getAllByText('Save');
      expect(saveButtons[0].hasAttribute('disabled')).toBe(false);
    });
  });

  it('shows error message when API call fails', async () => {
    (promptTemplatesApi.getVersion as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('Failed to load')
    );
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(screen.getByText('Version not found.')).toBeTruthy();
    });
  });

  it('shows error message when save fails', async () => {
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(screen.getAllByRole('textbox').length).toBeGreaterThanOrEqual(2);
    });
    const textareas = screen.getAllByRole('textbox');
    fireEvent.change(textareas[0], { target: { value: 'New content' } });
    (promptTemplatesApi.updateBlock as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('Save failed')
    );
    const saveButtons = screen.getAllByText('Save');
    fireEvent.click(saveButtons[0]);
    await waitFor(() => {
      expect(screen.getAllByText('Save failed')[0]).toBeTruthy();
    });
  });

  it('shows back link to prompts list', async () => {
    render(<AdminPromptDetailPage />);
    await waitFor(() => {
      expect(screen.getAllByText('<- Prompts')[0]).toBeTruthy();
    });
  });
});
