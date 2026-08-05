import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import ActiveProjectSync from './ActiveProjectSync';

const { mockSetActiveProject, mockUseAppStore } = vi.hoisted(() => ({
  mockSetActiveProject: vi.fn(),
  mockUseAppStore: vi.fn(),
}));

vi.mock('@/store', () => ({ useAppStore: mockUseAppStore }));

/** The component reads the store with selectors, so drive it with a state object. */
function withState(activeProjectId: number | null) {
  const state = { activeProjectId, setActiveProject: mockSetActiveProject };
  mockUseAppStore.mockImplementation((selector: (s: typeof state) => unknown) => selector(state));
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe('ActiveProjectSync', () => {
  it('adopts the project from the URL when the store is empty', () => {
    withState(null);

    render(<ActiveProjectSync projectId={7} />);

    expect(mockSetActiveProject).toHaveBeenCalledWith(7);
  });

  it('switches when the URL points at a different project', () => {
    withState(3);

    render(<ActiveProjectSync projectId={7} />);

    expect(mockSetActiveProject).toHaveBeenCalledWith(7);
  });

  it('does nothing when the store already matches', () => {
    // setActiveProject also clears the active folder and loaded scopes, so a
    // redundant call would churn state on every render.
    withState(7);

    render(<ActiveProjectSync projectId={7} />);

    expect(mockSetActiveProject).not.toHaveBeenCalled();
  });

  it('ignores an unparseable project id', () => {
    withState(null);

    render(<ActiveProjectSync projectId={Number('not-a-number')} />);

    expect(mockSetActiveProject).not.toHaveBeenCalled();
  });

  it('renders nothing', () => {
    withState(7);

    const { container } = render(<ActiveProjectSync projectId={7} />);

    expect(container.innerHTML).toBe('');
  });
});
