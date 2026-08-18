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
  mockUseProviderModels,
  mockReloadModels,
} = vi.hoisted(() => ({
  mockReplace: vi.fn(),
  mockList: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockSetPlatformDefault: vi.fn(),
  mockRemove: vi.fn(),
  mockUseAppStore: vi.fn(),
  mockUseProviderModels: vi.fn(),
  mockReloadModels: vi.fn(),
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

vi.mock('@/components/settings/useProviderModels', () => ({
  useProviderModels: (opts: any) => mockUseProviderModels(opts),
}));

vi.mock('@/types', () => ({
  LLM_PROVIDERS: ['gemini', 'openai', 'anthropic'],
  LLM_PROVIDER_LABELS: { gemini: 'Google Gemini', openai: 'OpenAI', anthropic: 'Anthropic' },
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

/**
 * The hook's return value must be referentially stable across renders — the page
 * has an effect keyed on `models`, so a fresh array each render would loop.
 */
function stubProviderModels(overrides: Record<string, unknown> = {}) {
  mockUseProviderModels.mockReturnValue({
    models: [
      { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
      { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash' },
    ],
    loading: false,
    error: null,
    awaitingKey: false,
    reload: mockReloadModels,
    ...overrides,
  });
}

function makeCard(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    displayName: 'Gemini Flash',
    provider: 'gemini',
    model: 'gemini-3.5-flash',
    hasSecret: false,
    supportsChatTools: true,
    enabled: true,
    isDefault: false,
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  stubProviderModels();
  mockUseAppStore.mockReturnValue({ userReady: true, currentUser: { isSuperAdmin: true } });
  mockList.mockResolvedValue({ data: [makeCard()] });
  mockCreate.mockResolvedValue({ data: makeCard({ id: 2, displayName: 'OpenAI GPT', provider: 'openai' }) });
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

  it('lists models with no API key, so the server env key can be used', async () => {
    render(<AdminLlmModelsPage />);
    await screen.findByText('Gemini Flash');

    expect(mockUseProviderModels).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'gemini', apiKey: '', allowEnvFallback: true }),
    );
  });

  it('shows create validation for missing display name/model', async () => {
    render(<AdminLlmModelsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText('Display name and model are required')).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('offers the provider model list in the picker and creates with the chosen id', async () => {
    render(<AdminLlmModelsPage />);

    const displayNameInput = (await screen.findByLabelText('Display name')) as HTMLInputElement;
    const modelSelect = (await screen.findByLabelText('Model')) as HTMLSelectElement;

    expect([...modelSelect.options].map((o) => o.value)).toEqual([
      '',
      'gemini-3.5-flash',
      'gemini-3.6-flash',
    ]);

    fireEvent.change(displayNameInput, { target: { value: 'Gemini 3.6' } });
    fireEvent.change(modelSelect, { target: { value: 'gemini-3.6-flash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'Gemini 3.6', model: 'gemini-3.6-flash', provider: 'gemini' }),
    );
  });

  it('refetches for the new provider and clears the selection when provider changes', async () => {
    render(<AdminLlmModelsPage />);
    const modelSelect = (await screen.findByLabelText('Model')) as HTMLSelectElement;
    fireEvent.change(modelSelect, { target: { value: 'gemini-3.6-flash' } });
    expect(modelSelect.value).toBe('gemini-3.6-flash');

    fireEvent.change(screen.getByLabelText('Provider'), { target: { value: 'openai' } });

    await waitFor(() =>
      expect(mockUseProviderModels).toHaveBeenCalledWith(expect.objectContaining({ provider: 'openai' })),
    );
    expect((screen.getByLabelText('Model') as HTMLSelectElement).value).toBe('');
  });

  it('surfaces a provider failure and blocks Create', async () => {
    stubProviderModels({ models: [], error: 'OpenAI rejected the model list request (HTTP 401)' });
    render(<AdminLlmModelsPage />);

    expect(await screen.findByText('OpenAI rejected the model list request (HTTP 401)')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(mockReloadModels).toHaveBeenCalled();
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

  it('updates credentials only — the dialog has no endpoint field', async () => {
    mockList.mockResolvedValue({ data: [makeCard({ hasSecret: true })] });
    mockUpdate.mockResolvedValue({ data: makeCard({ hasSecret: true }) });
    render(<AdminLlmModelsPage />);

    const row = (await screen.findByText('Gemini Flash')).closest('tr') as HTMLTableRowElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Credentials' }));

    const dialogTitle = await screen.findByText('Credentials', { selector: 'h2' });
    const dialogContainer = dialogTitle.parentElement?.parentElement as HTMLElement;

    expect(within(dialogContainer).queryByLabelText('Base API URL')).toBeNull();

    const keyInput = within(dialogContainer).getByLabelText(
      'New API key (min 8 chars; leave blank to keep current)',
    ) as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: '12345678' } });
    fireEvent.click(within(dialogContainer).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(1, { secret: { apiKey: '12345678' } }));
  });
});
