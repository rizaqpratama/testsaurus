import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import FolderSelector from './FolderSelector';
import type { Folder } from '@/types';

const mockFolders: Folder[] = [
  { id: 1, name: 'Auth', projectId: 1, testSuiteId: 1, parentId: null, position: 0, children: [], createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' },
  { id: 2, name: 'API', projectId: 1, testSuiteId: 1, parentId: null, position: 1, children: [], createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' },
  { id: 3, name: 'Frontend', projectId: 1, testSuiteId: 1, parentId: null, position: 2, children: [], createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' },
];

describe('FolderSelector', () => {
  const mockOnSelect = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders with default text when no folder selected', () => {
    render(
      <FolderSelector
        folders={mockFolders}
        selectedId={null}
        onSelect={mockOnSelect}
      />
    );
    expect(screen.getAllByText('All folders')[0]).toBeTruthy();
  });

  it('renders selected folder name', () => {
    render(
      <FolderSelector
        folders={mockFolders}
        selectedId={1}
        onSelect={mockOnSelect}
      />
    );
    expect(screen.getAllByText('Auth')[0]).toBeTruthy();
  });

  it('opens dropdown when clicked', async () => {
    render(
      <FolderSelector
        folders={mockFolders}
        selectedId={null}
        onSelect={mockOnSelect}
      />
    );
    fireEvent.click(screen.getAllByText('All folders')[0]);
    await waitFor(() => {
      expect(screen.getAllByPlaceholderText('Search folders...')[0]).toBeTruthy();
    });
  });

  it('calls onSelect when folder is clicked', async () => {
    render(
      <FolderSelector
        folders={mockFolders}
        selectedId={null}
        onSelect={mockOnSelect}
      />
    );
    fireEvent.click(screen.getAllByText('All folders')[0]);
    await waitFor(() => {
      fireEvent.click(screen.getAllByText('Auth')[0]);
    });
    expect(mockOnSelect).toHaveBeenCalledWith(1);
  });

  it('has chevron icon', () => {
    const { container } = render(
      <FolderSelector
        folders={mockFolders}
        selectedId={null}
        onSelect={mockOnSelect}
      />
    );
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThan(0);
  });

  it('closes dropdown after selecting a folder', async () => {
    render(
      <FolderSelector
        folders={mockFolders}
        selectedId={null}
        onSelect={mockOnSelect}
      />
    );
    fireEvent.click(screen.getAllByText('All folders')[0]);
    await waitFor(() => {
      fireEvent.click(screen.getAllByText('API')[0]);
    });
    await waitFor(() => {
      expect(screen.queryByPlaceholderText('Search folders...')).toBeNull();
    });
  });
});
