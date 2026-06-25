import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import GenerationProfilesPage from './page';

const {
  mockList,
  mockGet,
  mockCreate,
  mockUpdate,
  mockDelete,
  mockFoldersGetTree,
  mockGenerateProfileSuggestion,
} = vi.hoisted(() => ({
  mockList: vi.fn(),
  mockGet: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockFoldersGetTree: vi.fn(),
  mockGenerateProfileSuggestion: vi.fn(),
}));

vi.mock('@/lib/api/generation-profiles', () => ({
  generationProfilesApi: {
    list: (...args: unknown[]) => mockList(...args),
    get: (...args: unknown[]) => mockGet(...args),
    create: (...args: unknown[]) => mockCreate(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    getTree: (...args: unknown[]) => mockFoldersGetTree(...args),
  },
}));

vi.mock('@/lib/api/ai-generation', () => ({
  aiGenerationApi: {
    generateProfileSuggestion: (...args: unknown[]) => mockGenerateProfileSuggestion(...args),
  },
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ children, onClick, disabled, variant, size, type }: any) => (
    <button type={type} onClick={onClick} disabled={disabled} data-variant={variant} data-size={size}>
      {children}
    </button>
  ),
}));

function makeProfile(overrides: Partial<{ id: number; name: string; description: string | null; content: string }> = {}) {
  return {
    id: 1,
    projectId: 1,
    name: 'Mobile Team Style',
    description: 'Guidelines for mobile checkout',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-02T00:00:00Z',
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockList.mockResolvedValue({ data: [makeProfile()] });
  mockGet.mockResolvedValue({ data: makeProfile({ content: 'Always write two scenarios' }) });
  mockCreate.mockResolvedValue({ data: makeProfile({ id: 2 }) });
  mockUpdate.mockResolvedValue({ data: makeProfile() });
  mockDelete.mockResolvedValue({});
  mockFoldersGetTree.mockResolvedValue({ data: [] });
  mockGenerateProfileSuggestion.mockResolvedValue({ data: 'AI generated content' });
});

afterEach(() => {
  cleanup();
});

describe('GenerationProfilesPage', () => {
  const params = Promise.resolve({ projectId: '1' });

  describe('profile list', () => {
    it('renders profile name', async () => {
      await act(async () => {
        render(<GenerationProfilesPage params={params} />);
      });
      expect(screen.getByText('Mobile Team Style')).toBeTruthy();
    });

    it('renders profile description', async () => {
      render(<GenerationProfilesPage params={params} />);
      expect(await screen.findByText('Guidelines for mobile checkout')).toBeTruthy();
    });

    it('renders edit and delete buttons', async () => {
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      expect(screen.getByRole('button', { name: /edit/i })).toBeTruthy();
      expect(screen.getByTitle('Delete profile')).toBeTruthy();
    });

    it('calls generationProfilesApi.list on mount', async () => {
      render(<GenerationProfilesPage params={params} />);
      await waitFor(() => expect(mockList).toHaveBeenCalledWith(1));
    });
  });

  describe('create profile', () => {
    it('shows new profile form when New Profile is clicked', async () => {
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      fireEvent.click(screen.getByRole('button', { name: /new profile/i }));
      expect(screen.getByText('New Profile')).toBeTruthy();
      expect(screen.getByPlaceholderText(/Mobile Team Style/)).toBeTruthy();
    });

    it('hides New Profile button while creating', async () => {
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      fireEvent.click(screen.getByRole('button', { name: /new profile/i }));
      expect(screen.queryByRole('button', { name: /new profile/i })).toBeNull();
    });

    it('creates profile and reloads list', async () => {
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      fireEvent.click(screen.getByRole('button', { name: /new profile/i }));

      const nameInput = screen.getByPlaceholderText(/Mobile Team Style/);
      fireEvent.change(nameInput, { target: { value: 'New Profile' } });

      const contentArea = screen.getByPlaceholderText(/Examples of what you can write/);
      fireEvent.change(contentArea, { target: { value: 'Some guidelines' } });

      fireEvent.click(screen.getByRole('button', { name: /create profile/i }));

      await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(1, expect.objectContaining({
        name: 'New Profile',
        content: 'Some guidelines',
      })));
      await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2));
    });

    it('cancels create form', async () => {
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      fireEvent.click(screen.getByRole('button', { name: /new profile/i }));
      expect(screen.getByRole('heading', { name: 'New Profile' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
      expect(screen.queryByRole('heading', { name: 'New Profile' })).toBeNull();
    });

    it('shows error on create failure', async () => {
      mockCreate.mockRejectedValue(new Error('Server error'));
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      fireEvent.click(screen.getByRole('button', { name: /new profile/i }));

      fireEvent.change(screen.getByPlaceholderText(/Mobile Team Style/), { target: { value: 'Test' } });
      fireEvent.change(screen.getByPlaceholderText(/Examples of what you can write/), { target: { value: 'Content' } });
      fireEvent.click(screen.getByRole('button', { name: /create profile/i }));

      expect(await screen.findByText('Server error')).toBeTruthy();
    });
  });

  describe('edit profile', () => {
    it('loads profile content and shows edit form', async () => {
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      fireEvent.click(screen.getByRole('button', { name: /edit/i }));

      await waitFor(() => expect(mockGet).toHaveBeenCalledWith(1));
      expect(screen.getByText('Edit Profile')).toBeTruthy();
    });

    it('cancels edit form', async () => {
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      fireEvent.click(screen.getByRole('button', { name: /edit/i }));
      await screen.findByText('Edit Profile');
      fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
      expect(screen.queryByText('Edit Profile')).toBeNull();
    });
  });

  describe('delete profile', () => {
    it('deletes profile on click', async () => {
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      fireEvent.click(screen.getByTitle('Delete profile'));

      await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(1));
      await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2));
    });
  });

  describe('AI assistant', () => {
    it('toggles AI assistant panel', async () => {
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      fireEvent.click(screen.getByRole('button', { name: /new profile/i }));

      fireEvent.click(screen.getByText(/AI Assistant/));
      expect(screen.getByText(/What should this profile focus on/)).toBeTruthy();

      fireEvent.click(screen.getByText(/Close Assistant/));
      expect(screen.queryByText(/What should this profile focus on/)).toBeNull();
    });

    it('generates AI suggestion and fills content', async () => {
      render(<GenerationProfilesPage params={params} />);
      await screen.findByText('Mobile Team Style');
      fireEvent.click(screen.getByRole('button', { name: /new profile/i }));
      fireEvent.click(screen.getByText(/AI Assistant/));

      const promptArea = screen.getByPlaceholderText(/Focus on edge cases/);
      fireEvent.change(promptArea, { target: { value: 'Mobile checkout patterns' } });
      fireEvent.click(screen.getByRole('button', { name: /generate guidelines/i }));

      await waitFor(() => expect(mockGenerateProfileSuggestion).toHaveBeenCalledWith(1, expect.objectContaining({
        prompt: 'Mobile checkout patterns',
      })));
    });
  });
});
