import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import UserGate from './UserGate';
import { useAppStore } from '@/store';

vi.mock('@/store', () => ({
  useAppStore: vi.fn(),
}));

const mockUseAppStore = vi.mocked(useAppStore);

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

function mockStoreState(state: { userReady: boolean | null; signupError?: string | null }) {
  mockUseAppStore.mockImplementation((selector: any) =>
    selector({ userReady: state.userReady, signupError: state.signupError ?? null }),
  );
}

describe('UserGate', () => {
  it('renders children when userReady is true', () => {
    mockStoreState({ userReady: true });
    const { container } = render(<UserGate>Hello</UserGate>);
    expect(container.textContent).toBe('Hello');
  });

  it('renders nothing when userReady is false', () => {
    mockStoreState({ userReady: false });
    const { container } = render(<UserGate>Hello</UserGate>);
    expect(container.textContent).toBe('');
  });

  it('renders nothing when userReady is null/undefined', () => {
    mockStoreState({ userReady: null });
    const { container } = render(<UserGate>Hello</UserGate>);
    expect(container.textContent).toBe('');
  });

  it('renders the signup error message instead of children when set', () => {
    mockStoreState({ userReady: true, signupError: 'Sign-up is restricted to approved company email domains' });
    const { container } = render(<UserGate>Hello</UserGate>);
    expect(container.textContent).toBe('Sign-up is restricted to approved company email domains');
  });

  it('subscribes to userReady selector', () => {
    mockStoreState({ userReady: true });
    render(<UserGate>Content</UserGate>);
    expect(mockUseAppStore).toHaveBeenCalledWith(expect.any(Function));
    const selector = mockUseAppStore.mock.calls[0][0] as (s: any) => any;
    expect(selector({ userReady: true, signupError: null })).toBe(true);
    expect(selector({ userReady: false, signupError: null })).toBe(false);
  });
});