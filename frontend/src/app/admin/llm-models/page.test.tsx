import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import AdminLlmModelsPage from './page';

const {
  mockReplace,
  mockList,
  mockCreate,
  mockUpdate,
  mockSetPlatformDefault,
  mockRemove,
  mockUseAppStore,
} = vi.hoisted(() => ({
  mockReplace: vi.fn(),
  mockList: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockSetPlatformDefault: vi.fn(),
  mockRemove: vi.fn(),
  mockUseAppStore: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
}));

vi.mock('@/store', () => ({
  useAppStore: () => mockUseAppStore(),
}));

vi.mock('@/lib/api/llm-model-cards', () => ({
  adminLlmModelCardsApi: {
    list: (...args: any[]) => mockList(...args),
    create: (...args: any[]) => mockCreate(...args),
    update: (...args: any[]) => mockUpdate(...args),
    setPlatformDefault: (...args: any[]) => mockSetPlatformDefault(...args),
    remove: (...args: any[]) => mockRemove(...args),
  },
}));

vi.mock('@/types', () => ({
  LLM_PROVIDERS: ['gemini', 'openai', 'anthropic', 'minimax', 'glm', 'ollama'],
}));

vi.mock('@/components/ui/Dialog', () => ({
  Dialog: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => <div>{children}</div>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({ open, title, onConfirm, onCancel, confirmLabel = 'Delete' }: any) =>
    open ? (
      <div>
        <h3>{title}</h3>
        <button onClick={onCancel}>Cancel</button>
        <button onClick={onConfirm}>{confirmLabel}</button>
      </div>
    ) : null,
}));

function makeCard(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    displayName: 'Gemini Flash',
    provider: 'gemini',
    model: 'gemini-2.0-flash',
    baseUrl: null,
    hasSecret: false,
    supportsChatTools: true,
    enabled: true,
    isDefault: false,
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAppStore.mockReturnValue({ userReady: true, currentUser: { isSuperAdmin: true } });
  mockList.mockResolvedValue({ data: [makeCard()] });
  mockCreate.mockResolvedValue({ data: makeCard({ id: 2, displayName: 'OpenAI GPT', provider: 'openai', model: 'gpt-4.1' }) });
  mockUpdate.mockResolvedValue({ data: makeCard({ enabled: false }) });
  mockSetPlatformDefault.mockResolvedValue({});
  mockRemove.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
});

describe('AdminLlmModelsPage', () => {
  it('redirects non-super-admin users', async () => {
    mockUseAppStore.mockReturnValue({ userReady: true, currentUser: { isSuperAdmin: false } });
    render(<AdminLlmModelsPage />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  });

  it('loads and renders cards for super admin', async () => {
    render(<AdminLlmModelsPage />);
    expect(await screen.findByText('Gemini Flash')).toBeTruthy();
    expect(mockList).toHaveBeenCalled();
  });

  it('shows create validation for missing display name/model', async () => {
    render(<AdminLlmModelsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText('Display name and model are required')).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('creates card and appends row', async () => {
    render(<AdminLlmModelsPage />);

    const displayNameInput = (await screen.findByLabelText('Display name')) as HTMLInputElement;
    const modelInput = (await screen.findByLabelText('Model id')) as HTMLInputElement;

    fireEvent.change(displayNameInput, { target: { value: 'OpenAI GPT' } });
    fireEvent.change(modelInput, { target: { value: 'gpt-4.1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      displayName: 'OpenAI GPT',
      model: 'gpt-4.1',
    }));
  });

  it('toggles enabled status', async () => {
    render(<AdminLlmModelsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Disable' }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(1, { enabled: false }));
  });

  it('sets default and reloads list', async () => {
    mockList.mockResolvedValue({ data: [makeCard()] });
    render(<AdminLlmModelsPage />);
    const row = (await screen.findByText('Gemini Flash')).closest('tr') as HTMLTableRowElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Set default' }));
    await waitFor(() => expect(mockSetPlatformDefault).toHaveBeenCalledWith(1));
    await waitFor(() => expect(mockList.mock.calls.length).toBeGreaterThan(1));
  });

  it('deletes card after confirmation', async () => {
    render(<AdminLlmModelsPage />);
    const row = (await screen.findByText('Gemini Flash')).closest('tr') as HTMLTableRowElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }));
    const dialogHeading = await screen.findByText('Delete system model card');
    const dialogContainer = dialogHeading.parentElement as HTMLElement;
    fireEvent.click(within(dialogContainer).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mockRemove).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.queryByText('Delete system model card')).toBeNull());
  });

  it('updates minimax card credentials when editing', async () => {
    mockList.mockResolvedValue({ data: [makeCard({ provider: 'minimax', hasSecret: true })] });
    mockUpdate.mockResolvedValue({
      data: makeCard({ provider: 'minimax', hasSecret: true, baseUrl: 'https://proxy.example.com' }),
    });
    render(<AdminLlmModelsPage />);

    const row = (await screen.findByText('Gemini Flash')).closest('tr') as HTMLTableRowElement;
    fireEvent.click(within(row).getByRole('button', { name: 'API & URL' }));

    const dialogTitle = await screen.findByText('Endpoint & credentials');
    const dialogContainer = dialogTitle.parentElement?.parentElement as HTMLElement;
    const keyInput = within(dialogContainer).getByLabelText('New API key (min 8 chars; leave blank to keep current)') as HTMLInputElement;
    const baseUrlInput = within(dialogContainer).getByLabelText('Base API URL') as HTMLInputElement;
    fireEvent.change(baseUrlInput, { target: { value: 'https://proxy.example.com' } });
    fireEvent.change(keyInput, { target: { value: '12345678' } });
    fireEvent.click(within(dialogContainer).getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          baseUrl: 'https://proxy.example.com',
          secret: { apiKey: '12345678' },
        }),
      ),
    );
  });
});
