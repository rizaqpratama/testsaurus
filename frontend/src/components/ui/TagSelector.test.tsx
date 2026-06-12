import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TagSelector from './TagSelector';
import type { Tag } from '@/types';

const mockTags: Tag[] = [
  { id: 1, name: 'smoke', color: '#1f8a65', projectId: 1 },
  { id: 2, name: 'regression', color: '#6366f1', projectId: 1 },
  { id: 3, name: 'api', color: '#f59e0b', projectId: 1 },
];

describe('TagSelector', () => {
  const mockOnSelect = vi.fn();
  const mockOnDeselect = vi.fn();
  const mockOnCreate = vi.fn().mockResolvedValue({ id: 4, name: 'new-tag', color: '#ef4444' });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders with placeholder when no tags selected', () => {
    render(
      <TagSelector
        allTags={mockTags}
        selectedIds={[]}
        onSelect={mockOnSelect}
        onDeselect={mockOnDeselect}
        onCreate={mockOnCreate}
      />
    );
    expect(screen.getAllByPlaceholderText('Add tags...')[0]).toBeTruthy();
  });

  it('renders selected tags', () => {
    render(
      <TagSelector
        allTags={mockTags}
        selectedIds={[1, 2]}
        onSelect={mockOnSelect}
        onDeselect={mockOnDeselect}
        onCreate={mockOnCreate}
      />
    );
    expect(screen.getAllByText('smoke')[0]).toBeTruthy();
    expect(screen.getAllByText('regression')[0]).toBeTruthy();
  });

  it('opens dropdown when input is focused', async () => {
    render(
      <TagSelector
        allTags={mockTags}
        selectedIds={[]}
        onSelect={mockOnSelect}
        onDeselect={mockOnDeselect}
        onCreate={mockOnCreate}
      />
    );
    const input = screen.getAllByPlaceholderText('Add tags...')[0];
    fireEvent.focus(input);
    await waitFor(() => {
      expect(screen.getAllByText('smoke')[0]).toBeTruthy();
    });
  });

  it('selects tag when clicked in dropdown', async () => {
    render(
      <TagSelector
        allTags={mockTags}
        selectedIds={[]}
        onSelect={mockOnSelect}
        onDeselect={mockOnDeselect}
        onCreate={mockOnCreate}
      />
    );
    const input = screen.getAllByPlaceholderText('Add tags...')[0];
    fireEvent.focus(input);
    await waitFor(() => {
      fireEvent.click(screen.getAllByText('smoke')[0]);
    });
    expect(mockOnSelect).toHaveBeenCalledWith(1);
  });

  it('filters tags by search query', async () => {
    render(
      <TagSelector
        allTags={mockTags}
        selectedIds={[]}
        onSelect={mockOnSelect}
        onDeselect={mockOnDeselect}
        onCreate={mockOnCreate}
      />
    );
    const input = screen.getAllByPlaceholderText('Add tags...')[0];
    fireEvent.change(input, { target: { value: 'api' } });
    await waitFor(() => {
      expect(screen.getAllByText('api')[0]).toBeTruthy();
    });
  });

  it('shows create option when no exact match', async () => {
    render(
      <TagSelector
        allTags={mockTags}
        selectedIds={[]}
        onSelect={mockOnSelect}
        onDeselect={mockOnDeselect}
        onCreate={mockOnCreate}
      />
    );
    const input = screen.getAllByPlaceholderText('Add tags...')[0];
    fireEvent.change(input, { target: { value: 'new-tag' } });
    await waitFor(() => {
      expect(screen.getAllByText('Create "new-tag"')[0]).toBeTruthy();
    });
  });

  it('creates tag when create button is clicked', async () => {
    render(
      <TagSelector
        allTags={mockTags}
        selectedIds={[]}
        onSelect={mockOnSelect}
        onDeselect={mockOnDeselect}
        onCreate={mockOnCreate}
      />
    );
    const input = screen.getAllByPlaceholderText('Add tags...')[0];
    fireEvent.change(input, { target: { value: 'new-tag' } });
    await waitFor(() => {
      fireEvent.click(screen.getAllByText('Create "new-tag"')[0]);
    });
    expect(mockOnCreate).toHaveBeenCalledWith('new-tag');
  });

  it('creates tag when Enter is pressed', async () => {
    render(
      <TagSelector
        allTags={mockTags}
        selectedIds={[]}
        onSelect={mockOnSelect}
        onDeselect={mockOnDeselect}
        onCreate={mockOnCreate}
      />
    );
    const input = screen.getAllByPlaceholderText('Add tags...')[0];
    fireEvent.change(input, { target: { value: 'new-tag' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockOnCreate).toHaveBeenCalledWith('new-tag');
  });
});
