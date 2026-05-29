import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import FolderPickerCard from './FolderPickerCard';
import type { FolderOption } from '@/lib/api/ai-chat';

vi.mock('@/lib/api/folders', () => ({
  foldersApi: { create: vi.fn() },
}));

afterEach(cleanup);

function createOptions(): FolderOption[] {
  return [
    { id: 1, name: 'Root', depth: 0 },
    { id: 2, name: 'Auth', depth: 1 },
    { id: 3, name: 'Login', depth: 2 },
    { id: 4, name: 'Checkout', depth: 1 },
  ];
}

describe('FolderPickerCard', () => {
  it('renders header and folder options', () => {
    render(<FolderPickerCard projectId={1} options={createOptions()} onSelect={vi.fn()} />);
    expect(screen.getByText('Select a folder')).toBeTruthy();
    expect(screen.getByText('Root')).toBeTruthy();
    expect(screen.getByText('Auth')).toBeTruthy();
    expect(screen.getByText('Login')).toBeTruthy();
    expect(screen.getByText('Checkout')).toBeTruthy();
  });

  it('calls onSelect with the clicked folder', () => {
    const onSelect = vi.fn();
    render(<FolderPickerCard projectId={1} options={createOptions()} onSelect={onSelect} />);

    fireEvent.click(screen.getByText('Auth'));
    expect(onSelect).toHaveBeenCalledWith({ id: 2, name: 'Auth', depth: 1 });
  });

  it('renders depth indicator for nested folders', () => {
    render(<FolderPickerCard projectId={1} options={createOptions()} onSelect={vi.fn()} />);
    const buttons = createOptions().map((f) => screen.getByText(f.name).closest('button')!);
    // Root should not have └ indicator
    expect(buttons[0].textContent).not.toContain('└');
    // Auth (depth 1) should have └ indicator
    expect(buttons[1].textContent).toContain('└');
    // Login (depth 2) should have └ indicator
    expect(buttons[2].textContent).toContain('└');
  });

  it('applies correct padding style based on depth', () => {
    render(<FolderPickerCard projectId={1} options={createOptions()} onSelect={vi.fn()} />);
    const buttons = createOptions().map((f) => screen.getByText(f.name).closest('button')!);
    expect(buttons[0].style.paddingLeft).toBe('12px');
    expect(buttons[1].style.paddingLeft).toBe('28px');
    expect(buttons[2].style.paddingLeft).toBe('44px');
    expect(buttons[3].style.paddingLeft).toBe('28px');
  });
});
