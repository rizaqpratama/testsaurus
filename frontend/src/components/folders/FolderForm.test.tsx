import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import FolderForm from './FolderForm';

const { mockCreate, mockUpdate } = vi.hoisted(() => ({
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    create: mockCreate,
    update: mockUpdate,
  },
}));

describe('FolderForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it('shows required validation when name is empty', async () => {
    render(<FolderForm projectId={7} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(screen.getByText('Name is required')).toBeTruthy();
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('creates a folder and calls onSuccess', async () => {
    const onSuccess = vi.fn();
    mockCreate.mockResolvedValue({ data: { id: 11, name: 'Auth' } });

    render(<FolderForm projectId={7} parentId={5} testSuiteId={9} onSuccess={onSuccess} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Authentication'), { target: { value: 'Auth' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith(7, { name: 'Auth', parentId: 5, testSuiteId: 9 });
    });
    expect(onSuccess).toHaveBeenCalledWith({ id: 11, name: 'Auth' });
  });

  it('updates existing folder and calls onSuccess', async () => {
    const onSuccess = vi.fn();
    const folder = { id: 22, name: 'Old Name' } as any;
    mockUpdate.mockResolvedValue({ data: { id: 22, name: 'New Name' } });

    render(<FolderForm projectId={7} folder={folder} onSuccess={onSuccess} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Authentication'), { target: { value: 'New Name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(7, 22, { name: 'New Name' });
    });
    expect(onSuccess).toHaveBeenCalledWith({ id: 22, name: 'New Name' });
  });

  it('trims surrounding whitespace from the name it creates', async () => {
    mockCreate.mockResolvedValue({ data: { id: 11, name: 'Auth' } });

    render(<FolderForm projectId={7} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Authentication'), { target: { value: '  Auth  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith(7, { name: 'Auth', parentId: undefined, testSuiteId: undefined });
    });
  });

  it('trims surrounding whitespace from a rename', async () => {
    const folder = { id: 22, name: 'Old Name' } as any;
    mockUpdate.mockResolvedValue({ data: { id: 22, name: 'New Name' } });

    render(<FolderForm projectId={7} folder={folder} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Authentication'), { target: { value: '  New Name  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(7, 22, { name: 'New Name' });
    });
  });

  it('shows API error message and supports cancel', async () => {
    const onCancel = vi.fn();
    mockCreate.mockRejectedValue(new Error('Failed to save folder'));

    render(<FolderForm projectId={7} onSuccess={vi.fn()} onCancel={onCancel} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Authentication'), { target: { value: 'Auth' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(screen.getByText('Failed to save folder')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
