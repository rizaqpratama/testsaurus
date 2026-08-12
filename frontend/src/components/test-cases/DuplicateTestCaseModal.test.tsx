import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import DuplicateTestCaseModal from './DuplicateTestCaseModal';

const { mockFindTitleConflicts, mockDuplicate, mockPush } = vi.hoisted(() => ({
  mockFindTitleConflicts: vi.fn(),
  mockDuplicate: vi.fn(),
  mockPush: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, refresh: vi.fn() }),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    findTitleConflicts: mockFindTitleConflicts,
    duplicate: mockDuplicate,
  },
}));

const payload = { testCaseId: 7, projectId: 1, title: 'Login flow' };

/** Conflict responses keyed by probed title; anything absent is conflict-free. */
const conflictsByTitle = (taken: Record<string, unknown[]>) =>
  mockFindTitleConflicts.mockImplementation((_projectId: number, title: string) =>
    Promise.resolve({ data: taken[title] ?? [] }),
  );

const nameInput = () => screen.getByRole('textbox') as HTMLInputElement;

describe('DuplicateTestCaseModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDuplicate.mockResolvedValue({ data: { id: 99 } });
  });

  afterEach(cleanup);

  it('proposes "(1)" when that name is free', async () => {
    conflictsByTitle({});
    render(<DuplicateTestCaseModal payload={payload} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    await waitFor(() => expect(nameInput().value).toBe('Login flow (1)'));
  });

  it('skips to the next free suffix', async () => {
    conflictsByTitle({ 'Login flow (1)': [{ id: 2 }], 'Login flow (2)': [{ id: 3 }] });
    render(<DuplicateTestCaseModal payload={payload} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    await waitFor(() => expect(nameInput().value).toBe('Login flow (3)'));
  });

  it('does not stack suffixes when duplicating a copy', async () => {
    conflictsByTitle({ 'Foo (1)': [{ id: 2 }] });
    render(
      <DuplicateTestCaseModal
        payload={{ ...payload, title: 'Foo (1)' }}
        onSuccess={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    await waitFor(() => expect(nameInput().value).toBe('Foo (2)'));
  });

  it('warns on a conflicting name but keeps the button enabled', async () => {
    conflictsByTitle({ 'Login flow': [{ id: 7, refId: 'TC-7', title: 'Login flow' }] });
    render(<DuplicateTestCaseModal payload={payload} onSuccess={vi.fn()} onCancel={vi.fn()} />);
    await waitFor(() => expect(nameInput().value).toBe('Login flow (1)'));

    fireEvent.change(nameInput(), { target: { value: 'Login flow' } });

    await waitFor(() => expect(screen.getByRole('status')).toBeTruthy());
    expect((screen.getByRole('button', { name: 'Duplicate' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('duplicates under the chosen name and navigates to the copy', async () => {
    conflictsByTitle({});
    const onSuccess = vi.fn();
    render(<DuplicateTestCaseModal payload={payload} onSuccess={onSuccess} onCancel={vi.fn()} />);
    await waitFor(() => expect(nameInput().value).toBe('Login flow (1)'));

    fireEvent.change(nameInput(), { target: { value: '  My copy  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));

    await waitFor(() => expect(mockDuplicate).toHaveBeenCalledWith(7, { title: 'My copy' }));
    expect(onSuccess).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/projects/1/test-cases/99');
  });

  it('keeps user input when the proposal resolves late', async () => {
    let resolveProbe: (value: { data: unknown[] }) => void = () => {};
    mockFindTitleConflicts.mockImplementation(
      () => new Promise((resolve) => { resolveProbe = resolve; }),
    );
    render(<DuplicateTestCaseModal payload={payload} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.change(nameInput(), { target: { value: 'Hand-picked name' } });
    resolveProbe({ data: [] });

    await waitFor(() => expect(mockFindTitleConflicts).toHaveBeenCalled());
    expect(nameInput().value).toBe('Hand-picked name');
  });
});
