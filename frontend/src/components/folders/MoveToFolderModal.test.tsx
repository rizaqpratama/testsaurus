import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import MoveToFolderModal from './MoveToFolderModal';

const { mockGetTree, mockFolderUpdate, mockTestCaseUpdate } = vi.hoisted(() => ({
  mockGetTree: vi.fn(),
  mockFolderUpdate: vi.fn(),
  mockTestCaseUpdate: vi.fn(),
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    getTree: mockGetTree,
    update: mockFolderUpdate,
  },
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    update: mockTestCaseUpdate,
  },
}));

function treeData() {
  return [
    {
      id: 1,
      name: 'Root A',
      children: [
        { id: 2, name: 'Child A1', children: [] },
      ],
    },
    { id: 3, name: 'Root B', children: [] },
  ] as any;
}

describe('MoveToFolderModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTree.mockResolvedValue({ data: treeData() });
  });

  afterEach(cleanup);

  it('loads and renders folder tree', async () => {
    render(
      <MoveToFolderModal
        payload={{ itemType: 'test-case', itemId: 10, projectId: 7 }}
        onSuccess={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByText('Loading folders…')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText('Root A')).toBeTruthy();
      expect(screen.getByText('Child A1')).toBeTruthy();
      expect(screen.getByText('Root B')).toBeTruthy();
    });
  });

  it('disables excluded folder and descendants for folder moves', async () => {
    render(
      <MoveToFolderModal
        payload={{ itemType: 'folder', itemId: 1, projectId: 7, excludeFolderId: 1 }}
        onSuccess={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    const rootAButton = await screen.findByRole('button', { name: 'Root A' });
    const childA1Button = await screen.findByRole('button', { name: 'Child A1' });
    const rootBButton = await screen.findByRole('button', { name: 'Root B' });

    expect(rootAButton.hasAttribute('disabled')).toBe(true);
    expect(childA1Button.hasAttribute('disabled')).toBe(true);
    expect(rootBButton.hasAttribute('disabled')).toBe(false);
  });

  it('moves a test case to selected folder', async () => {
    const onSuccess = vi.fn();
    mockTestCaseUpdate.mockResolvedValue({});

    render(
      <MoveToFolderModal
        payload={{ itemType: 'test-case', itemId: 99, projectId: 7 }}
        onSuccess={onSuccess}
        onCancel={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Root B')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Root B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move here' }));

    await waitFor(() => {
      expect(mockTestCaseUpdate).toHaveBeenCalledWith(99, { folderId: 3 });
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('moves a folder to root when root is selected', async () => {
    const onSuccess = vi.fn();
    mockFolderUpdate.mockResolvedValue({});

    render(
      <MoveToFolderModal
        payload={{ itemType: 'folder', itemId: 1, projectId: 7 }}
        onSuccess={onSuccess}
        onCancel={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Root (no parent)' })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Root (no parent)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move here' }));

    await waitFor(() => {
      expect(mockFolderUpdate).toHaveBeenCalledWith(7, 1, { parentId: undefined });
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('shows failure message when move API fails', async () => {
    mockTestCaseUpdate.mockRejectedValue(new Error('boom'));

    render(
      <MoveToFolderModal
        payload={{ itemType: 'test-case', itemId: 99, projectId: 7 }}
        onSuccess={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Root B')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Root B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move here' }));

    await waitFor(() => {
      expect(screen.getByText('Move failed. Please try again.')).toBeTruthy();
    });
  });
});
