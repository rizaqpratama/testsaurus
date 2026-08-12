import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import SuggestInput from './SuggestInput';

const SUGGESTIONS = ['jira', 'feature', 'cucumberStudioId'];

// Explicit signatures: a bare `vi.fn()` widens to a callable/constructable
// union that does not satisfy the prop types.
let onChange: ReturnType<typeof vi.fn<(value: string) => void>>;
let onCommit: ReturnType<typeof vi.fn<() => void>>;

function setup(value = '') {
  return render(
    <SuggestInput
      value={value}
      onChange={onChange}
      onCommit={onCommit}
      suggestions={SUGGESTIONS}
      placeholder="key"
      aria-label="Metadata key"
    />,
  );
}

const input = () => screen.getByLabelText('Metadata key');

beforeEach(() => {
  onChange = vi.fn<(value: string) => void>();
  onCommit = vi.fn<() => void>();
});

afterEach(cleanup);

describe('SuggestInput', () => {
  it('shows all suggestions on focus', () => {
    setup();
    fireEvent.focus(input());

    SUGGESTIONS.forEach((s) => expect(screen.getByText(s)).toBeTruthy());
  });

  it('filters suggestions case-insensitively as you type', () => {
    setup('JIR');
    fireEvent.focus(input());

    expect(screen.getByText('jira')).toBeTruthy();
    expect(screen.queryByText('feature')).toBeNull();
  });

  it('reports the chosen suggestion on click', () => {
    setup();
    fireEvent.focus(input());
    fireEvent.click(screen.getByText('feature'));

    expect(onChange).toHaveBeenCalledWith('feature');
  });

  it('accepts free text that matches no suggestion', () => {
    setup();
    fireEvent.change(input(), { target: { value: 'not-a-known-key' } });

    expect(onChange).toHaveBeenCalledWith('not-a-known-key');
  });

  it('shows no dropdown when nothing matches', () => {
    setup('zzzz');
    fireEvent.focus(input());

    SUGGESTIONS.forEach((s) => expect(screen.queryByText(s)).toBeNull());
  });

  it('takes the highlighted suggestion on Enter', () => {
    setup();
    fireEvent.focus(input());
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith('feature');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('commits the typed text on Enter when nothing matches', () => {
    setup('zzzz');
    fireEvent.focus(input());
    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(onCommit).toHaveBeenCalled();
  });

  it('closes on Escape without changing the value', () => {
    setup();
    fireEvent.focus(input());
    expect(screen.getByText('jira')).toBeTruthy();

    fireEvent.keyDown(input(), { key: 'Escape' });

    expect(screen.queryByText('jira')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('clamps the highlight to the end of the list', () => {
    setup();
    fireEvent.focus(input());
    for (let i = 0; i < 10; i++) fireEvent.keyDown(input(), { key: 'ArrowDown' });
    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith('cucumberStudioId');
  });

  it('renders no chevron when there is nothing to suggest', () => {
    const { container } = render(
      <SuggestInput value="" onChange={onChange} suggestions={[]} aria-label="Metadata value" />,
    );

    expect(container.querySelector('svg')).toBeNull();
  });
});
