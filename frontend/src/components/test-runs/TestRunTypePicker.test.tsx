import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TestRunTypePicker from './TestRunTypePicker';

afterEach(cleanup);

describe('TestRunTypePicker', () => {
  it('shows manual and automated run choices', () => {
    render(<TestRunTypePicker onSelect={vi.fn()} />);

    expect(screen.getByRole('button', { name: /manual test run/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /automated test run/i })).toBeTruthy();
  });

  it.each([
    ['manual', 'manual'],
    ['automated', 'automated'],
  ] as const)('selects the %s run type', (testId, mode) => {
    const onSelect = vi.fn();
    render(<TestRunTypePicker onSelect={onSelect} />);

    fireEvent.click(screen.getByTestId(`test-run-type-${testId}`));

    expect(onSelect).toHaveBeenCalledWith(mode);
  });
});
