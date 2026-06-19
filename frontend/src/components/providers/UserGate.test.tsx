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

describe('UserGate', () => {
  it('renders children when userReady is true', () => {
    mockUseAppStore.mockReturnValue(true);
    const { container } = render(<UserGate>Hello</UserGate>);
    expect(container.textContent).toBe('Hello');
  });

  it('renders nothing when userReady is false', () => {
    mockUseAppStore.mockReturnValue(false);
    const { container } = render(<UserGate>Hello</UserGate>);
    expect(container.textContent).toBe('');
  });

  it('renders nothing when userReady is null/undefined', () => {
    mockUseAppStore.mockReturnValue(null as any);
    const { container } = render(<UserGate>Hello</UserGate>);
    expect(container.textContent).toBe('');
  });

  it('subscribes to userReady selector', () => {
    mockUseAppStore.mockReturnValue(true);
    render(<UserGate>Content</UserGate>);
    expect(mockUseAppStore).toHaveBeenCalledWith(expect.any(Function));
    const selector = mockUseAppStore.mock.calls[0][0] as (s: any) => any;
    expect(selector({ userReady: true })).toBe(true);
    expect(selector({ userReady: false })).toBe(false);
  });
});