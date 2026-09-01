import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import SettingsLlmModelsPage from './page';

const {
  mockListMyCards,
  mockCreateMyCard,
  mockDeleteMyCard,
  mockUseProviderModels,
  mockReloadModels,
} = vi.hoisted(() => ({
  mockListMyCards: vi.fn(),
  mockCreateMyCard: vi.fn(),
  mockDeleteMyCard: vi.fn(),
  mockUseProviderModels: vi.fn(),
  mockReloadModels: vi.fn(),
}));

vi.mock('@/lib/api/llm-model-cards', () => ({
  llmModelCardsApi: {
    listMyCards: (...args: any[]) => mockListMyCards(...args),
    createMyCard: (...args: any[]) => mockCreateMyCard(...args),
    deleteMyCard: (...args: any[]) => mockDeleteMyCard(...args),
  },
}));

vi.mock('@/components/settings/useProviderModels', () => ({
  useProviderModels: (opts: any) => mockUseProviderModels(opts),
}));

vi.mock('@/types', () => ({
  LLM_PROVIDERS: ['openai', 'gemini', 'anthropic'],
  LLM_PROVIDER_LABELS: { openai: 'OpenAI', gemini: 'Google Gemini', anthropic: 'Anthropic' },
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ children, onClick, disabled, type = 'button' }: any) => (
    <button type={type} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({ open, title, confirmLabel = 'Confirm', onConfirm, onCancel }: any) =>
    open ? (
      <div role="dialog" aria-modal="true">
        <h2>{title}</h2>
        <button onClick={onCancel}>Cancel</button>
        <button onClick={onConfirm}>{confirmLabel}</button>
      </div>
    ) : null,
}));

/** Stable object identity — the page has an effect keyed on `models`. */
function stubProviderModels(overrides: Record<string, unknown> = {}) {
  mockUseProviderModels.mockReturnValue({
    models: [
      { id: 'gpt-5.4', label: 'gpt-5.4' },
      { id: 'gpt-4.1-mini', label: 'gpt-4.1-mini' },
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
    displayName: 'Personal OpenAI',
    provider: 'openai',
    model: 'gpt-4o',
    hasSecret: true,
    supportsChatTools: true,
    enabled: true,
    isDefault: false,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  stubProviderModels();
  mockListMyCards.mockResolvedValue({ data: [makeCard()] });
  mockCreateMyCard.mockResolvedValue({ data: makeCard({ id: 2, displayName: 'New Card' }) });
  mockDeleteMyCard.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
});

describe('SettingsLlmModelsPage', () => {
  it('loads and renders my cards', async () => {
    render(<SettingsLlmModelsPage />);
    expect(await screen.findByText('Personal OpenAI')).toBeTruthy();
    expect(mockListMyCards).toHaveBeenCalled();
  });

  it('shows validation for missing required create fields', async () => {
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));

    expect(await screen.findByText('Display name, model, and API key are required')).toBeTruthy();
    expect(mockCreateMyCard).not.toHaveBeenCalled();
  });

  it('creates a personal card with a model from the provider list', async () => {
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'New Card' } });
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'secret-key' } });
    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'gpt-4.1-mini' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));

    await waitFor(() => {
      expect(mockCreateMyCard).toHaveBeenCalledWith(
        expect.objectContaining({
          displayName: 'New Card',
          model: 'gpt-4.1-mini',
          provider: 'openai',
          secret: { apiKey: 'secret-key' },
        })
      );
    });
  });

  it('passes the typed API key through to the model lookup', async () => {
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'sk-typed-key' } });

    await waitFor(() =>
      expect(mockUseProviderModels).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'openai', apiKey: 'sk-typed-key' }),
      ),
    );
  });

  it('keeps the model select empty and disabled until a key is entered', async () => {
    stubProviderModels({ models: [], awaitingKey: true });
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    const modelSelect = screen.getByLabelText('Model') as HTMLSelectElement;
    expect(modelSelect.disabled).toBe(true);
    expect(modelSelect.options[0].textContent).toBe('Enter an API key to load models');
    expect((screen.getByRole('button', { name: 'Save card' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('clears the selected model when the provider changes', async () => {
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    const modelSelect = screen.getByLabelText('Model') as HTMLSelectElement;
    fireEvent.change(modelSelect, { target: { value: 'gpt-4.1-mini' } });
    expect(modelSelect.value).toBe('gpt-4.1-mini');

    fireEvent.change(screen.getByLabelText('Provider'), { target: { value: 'anthropic' } });

    await waitFor(() =>
      expect(mockUseProviderModels).toHaveBeenCalledWith(expect.objectContaining({ provider: 'anthropic' })),
    );
    expect((screen.getByLabelText('Model') as HTMLSelectElement).value).toBe('');
  });

  it('surfaces a provider failure and blocks saving', async () => {
    stubProviderModels({ models: [], error: 'OpenAI rejected the model list request (HTTP 401)' });
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    expect(screen.getByText('OpenAI rejected the model list request (HTTP 401)')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save card' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(mockReloadModels).toHaveBeenCalled();
  });

  it('removes a card after confirmation', async () => {
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(mockDeleteMyCard).toHaveBeenCalledWith(1));
  });

  it('shows create error message on API failure', async () => {
    mockCreateMyCard.mockRejectedValueOnce(new Error('Create failed'));
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Bad Card' } });
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'bad-key' } });
    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'gpt-5.4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));

    expect(await screen.findByText('Create failed')).toBeTruthy();
  });
});
