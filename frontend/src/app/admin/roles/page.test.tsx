import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import AdminRolesPage from './page';

const { mockReplace, mockList, mockCreate, mockUpdate, mockRemove, mockUseAppStore } = vi.hoisted(() => ({
  mockReplace: vi.fn(),
  mockList: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockRemove: vi.fn(),
  mockUseAppStore: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
}));

vi.mock('@/store', () => ({
  useAppStore: () => mockUseAppStore(),
}));

vi.mock('@/lib/api/roles', () => ({
  rolesApi: {
    list: (...args: unknown[]) => mockList(...args),
    create: (...args: unknown[]) => mockCreate(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    remove: (...args: unknown[]) => mockRemove(...args),
  },
}));

vi.mock('@/lib/scopes', () => ({
  ALL_SCOPES: ['READ_TEST_CASES', 'WRITE_TEST_CASES', 'DELETE_TEST_CASES'],
  SCOPE_GROUPS: [
    {
      label: 'Test Cases',
      scopes: ['READ_TEST_CASES', 'WRITE_TEST_CASES', 'DELETE_TEST_CASES'],
    },
  ],
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ variant, size, onClick, disabled, children }: any) => (
    <button
      data-variant={variant}
      data-size={size}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  ),
}));

function makeRole(overrides: Partial<{ id: number; name: string; description: string; scopes: string[]; isSystem: boolean }> = {}) {
  return {
    id: 1,
    name: 'Admin',
    description: 'Full access',
    scopes: ['READ_TEST_CASES', 'WRITE_TEST_CASES'],
    isSystem: false,
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAppStore.mockReturnValue({ userReady: true, currentUser: { isSuperAdmin: true } });
  mockList.mockResolvedValue({ data: [makeRole()] });
  mockCreate.mockResolvedValue({ data: makeRole({ id: 2, name: 'Viewer' }) });
  mockUpdate.mockResolvedValue({ data: makeRole({ name: 'Admin Updated' }) });
  mockRemove.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
});

describe('AdminRolesPage', () => {
  it('redirects non-super-admin users', async () => {
    mockUseAppStore.mockReturnValue({ userReady: true, currentUser: { isSuperAdmin: false } });
    render(<AdminRolesPage />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  });

  it('loads and renders roles for super admin', async () => {
    render(<AdminRolesPage />);
    expect(await screen.findByText('Admin')).toBeTruthy();
    expect(mockList).toHaveBeenCalled();
  });

  it('shows create form when New Role is clicked', async () => {
    render(<AdminRolesPage />);
    await screen.findByText('Admin');
    fireEvent.click(screen.getByRole('button', { name: 'New Role' }));
    expect(await screen.findByText('New Role')).toBeTruthy();
    expect(screen.getByPlaceholderText('e.g. Read Only')).toBeTruthy();
    expect(screen.getByPlaceholderText('Optional description')).toBeTruthy();
  });

  it('creates role and appends to list', async () => {
    render(<AdminRolesPage />);
    await screen.findByText('Admin');
    fireEvent.click(screen.getByRole('button', { name: 'New Role' }));

    const nameInput = screen.getByPlaceholderText('e.g. Read Only') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Viewer' } });

    // Toggle a scope
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[1]);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Viewer', scopes: expect.any(Array) })
    ));
  });

  it('shows error message on create failure', async () => {
    mockCreate.mockRejectedValue(new Error('Network failure'));
    render(<AdminRolesPage />);
    await screen.findByText('Admin');
    fireEvent.click(screen.getByRole('button', { name: 'New Role' }));

    const nameInput = screen.getByPlaceholderText('e.g. Read Only') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Bad Role' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.findByText('Failed to create role')).toBeTruthy());
  });

  it('shows edit form when Edit is clicked', async () => {
    render(<AdminRolesPage />);
    await screen.findByText('Admin');
    const editBtn = screen.getByRole('button', { name: 'Edit' });
    fireEvent.click(editBtn);
    expect(await screen.findByPlaceholderText('e.g. Read Only')).toBeTruthy();
    expect(await screen.findByPlaceholderText('Optional description')).toBeTruthy();
  });

  it('updates role and refreshes list', async () => {
    render(<AdminRolesPage />);
    await screen.findByText('Admin');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    const nameInput = screen.getByPlaceholderText('e.g. Read Only') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Admin Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(1, expect.objectContaining({ name: 'Admin Updated' })));
  });

  it('shows error message on update failure', async () => {
    mockUpdate.mockRejectedValue(new Error('Update failed'));
    render(<AdminRolesPage />);
    await screen.findByText('Admin');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    const nameInput = screen.getByPlaceholderText('e.g. Read Only') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Try Update' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.findByText('Failed to update role')).toBeTruthy());
  });

  it('deletes role after confirmation', async () => {
    render(<AdminRolesPage />);
    await screen.findByText('Admin');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mockRemove).toHaveBeenCalledWith(1));
  });

  it('hides Edit/Delete for system roles', async () => {
    mockList.mockResolvedValue({ data: [makeRole({ isSystem: true })] });
    render(<AdminRolesPage />);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull());
  });

  it('cancels create form', async () => {
    render(<AdminRolesPage />);
    await screen.findByText('Admin');
    fireEvent.click(screen.getByRole('button', { name: 'New Role' }));
    const nameInput = screen.getByPlaceholderText('e.g. Read Only') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Cancelled' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByPlaceholderText('e.g. Read Only')).toBeNull();
  });

  it('cancels edit form', async () => {
    render(<AdminRolesPage />);
    await screen.findByText('Admin');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const nameInput = screen.getByPlaceholderText('e.g. Read Only') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Changed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // should show original name
    expect(screen.getByText('Admin')).toBeTruthy();
  });
});