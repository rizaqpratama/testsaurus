import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import MetadataEditor from './MetadataEditor';

describe('MetadataEditor', () => {
  it('renders with empty items', () => {
    const onChange = vi.fn();
    render(<MetadataEditor items={[]} onChange={onChange} />);
    expect(screen.getByText('No metadata fields added')).toBeTruthy();
    expect(screen.getAllByText('+ Add field').length).toBeGreaterThan(0);
  });

  it('renders existing items with inputs', () => {
    const onChange = vi.fn();
    const items = [
      { key: 'author', value: 'John' },
      { key: 'reviewer', value: 'Jane' },
    ];
    render(<MetadataEditor items={items} onChange={onChange} />);
    const keyInputs = screen.getAllByPlaceholderText('author');
    const valueInputs = screen.getAllByPlaceholderText('value');
    expect(keyInputs.length).toBeGreaterThan(0);
    expect(valueInputs.length).toBeGreaterThan(0);
  });

  it('has add button', () => {
    const onChange = vi.fn();
    render(<MetadataEditor items={[]} onChange={onChange} />);
    const addButtons = screen.getAllByText('+ Add field');
    expect(addButtons.length).toBeGreaterThan(0);
  });

  it('has remove buttons for each item', () => {
    const onChange = vi.fn();
    const items = [{ key: 'a', value: '1' }];
    render(<MetadataEditor items={items} onChange={onChange} />);
    const removeButtons = screen.getAllByLabelText('Remove metadata field');
    expect(removeButtons.length).toBeGreaterThan(0);
  });

  it('shows Key and Value headers', () => {
    const onChange = vi.fn();
    const items = [{ key: 'a', value: '1' }];
    render(<MetadataEditor items={items} onChange={onChange} />);
    expect(screen.getAllByText('Key').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Value').length).toBeGreaterThan(0);
  });

  it('shows Metadata label', () => {
    const onChange = vi.fn();
    render(<MetadataEditor items={[]} onChange={onChange} />);
    expect(screen.getAllByText('Metadata').length).toBeGreaterThan(0);
  });
});
