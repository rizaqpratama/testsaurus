import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import SettingsLlmModelsPage from './page';

const { mockListMyCards, mockCreateMyCard, mockDeleteMyCard } = vi.hoisted(() => ({
  mockListMyCards: vi.fn(),
  mockCreateMyCard: vi.fn(),
  mockDeleteMyCard: vi.fn(),
}));

vi.mock('@/lib/api/llm-model-cards', () => ({
  llmModelCardsApi: {
    listMyCards: (...args: any[]) => mockListMyCards(...args),
    createMyCard: (...args: any[]) => mockCreateMyCard(...args),
    deleteMyCard: (...args: any[]) => mockDeleteMyCard(...args),
  },
}));

vi.mock('@/types', () => ({
  LLM_PROVIDERS: ['openai', 'anthropic', 'minimax'],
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

function makeCard(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    displayName: 'Personal OpenAI',
    provider: 'openai',
    model: 'gpt-4o',
    baseUrl: null,
    hasSecret: true,
    supportsChatTools: true,
    enabled: true,
    isDefault: false,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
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

  it('creates a personal card', async () => {
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'New Card' } });
    fireEvent.change(screen.getByLabelText('Model id'), { target: { value: 'gpt-4.1-mini' } });
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'secret-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));

    await waitFor(() => {
      expect(mockCreateMyCard).toHaveBeenCalledWith(
        expect.objectContaining({
          displayName: 'New Card',
          model: 'gpt-4.1-mini',
          provider: 'openai',
        })
      );
    });
  });

  it('removes a card after confirmation', async () => {
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(mockDeleteMyCard).toHaveBeenCalledWith(1));
  });

  it('creates minimax card with base url and group id', async () => {
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'MiniMax Card' } });
    fireEvent.change(screen.getByLabelText('Provider'), { target: { value: 'minimax' } });
    fireEvent.change(screen.getByLabelText('Model id'), { target: { value: 'abab-7' } });
    fireEvent.change(screen.getByLabelText('MiniMax group id'), { target: { value: 'group-1' } });
    fireEvent.change(screen.getByLabelText('Base API URL (optional)'), { target: { value: 'https://proxy.example.com' } });
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'mini-secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));

    await waitFor(() => {
      expect(mockCreateMyCard).toHaveBeenCalledWith(expect.objectContaining({
        provider: 'minimax',
        baseUrl: 'https://proxy.example.com',
        secret: expect.objectContaining({
          apiKey: 'mini-secret',
          minimaxGroupId: 'group-1',
        }),
      }));
    });
  });

  it('shows create error message on API failure', async () => {
    mockCreateMyCard.mockRejectedValueOnce(new Error('Create failed'));
    render(<SettingsLlmModelsPage />);
    await screen.findByText('Personal OpenAI');

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Bad Card' } });
    fireEvent.change(screen.getByLabelText('Model id'), { target: { value: 'gpt-x' } });
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'bad-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save card' }));

    expect(await screen.findByText('Create failed')).toBeTruthy();
  });
});
