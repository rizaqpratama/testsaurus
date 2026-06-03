import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ProjectForm from './ProjectForm';

const { mockCreate, mockUpdate } = vi.hoisted(() => ({
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
}));

vi.mock('@/lib/api/projects', () => ({
  projectsApi: {
    create: mockCreate,
    update: mockUpdate,
  },
}));

describe('ProjectForm', () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows required validation when name is empty', async () => {
    render(<ProjectForm onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(screen.getByText('Name is required')).toBeTruthy();
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('creates project with normalized tcPrefix and selected color', async () => {
    const onSuccess = vi.fn();
    mockCreate.mockResolvedValue({ data: { id: 10, name: 'Core API' } });

    render(<ProjectForm onSuccess={onSuccess} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('My Project'), { target: { value: 'Core API' } });
    fireEvent.change(screen.getByPlaceholderText('Optional description'), { target: { value: 'Critical paths' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. CS, CORE'), { target: { value: 'core-*1' } });

    const colorButtons = screen.getAllByRole('button').filter((b) => b.getAttribute('type') === 'button' && b.getAttribute('data-slot') !== 'button');
    fireEvent.click(colorButtons[1]);

    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith({
        name: 'Core API',
        description: 'Critical paths',
        color: '#ec4899',
        tcPrefix: 'CORE1',
      });
    });

    expect(onSuccess).toHaveBeenCalledWith({ id: 10, name: 'Core API' });
  });

  it('updates existing project', async () => {
    const onSuccess = vi.fn();
    const project = { id: 5, name: 'Old', description: 'Desc', color: '#6366f1', tcPrefix: 'OLD' } as any;
    mockUpdate.mockResolvedValue({ data: { id: 5, name: 'New Name' } });

    render(<ProjectForm project={project} onSuccess={onSuccess} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('My Project'), { target: { value: 'New Name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(5, {
        name: 'New Name',
        description: 'Desc',
        color: '#6366f1',
        tcPrefix: 'OLD',
      });
    });

    expect(onSuccess).toHaveBeenCalledWith({ id: 5, name: 'New Name' });
  });

  it('shows API error and handles cancel', async () => {
    const onCancel = vi.fn();
    mockCreate.mockRejectedValue(new Error('Failed to save project'));

    render(<ProjectForm onSuccess={vi.fn()} onCancel={onCancel} />);

    fireEvent.change(screen.getByPlaceholderText('My Project'), { target: { value: 'Core API' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(screen.getByText('Failed to save project')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
