import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ExecutionFailureDetails from './ExecutionFailureDetails';

afterEach(cleanup);

describe('ExecutionFailureDetails', () => {
  it('shows a short summary and one collapsed trace for duplicated JUnit diagnostics', () => {
    const summary = 'AssertionError: Expected "Oct 08" but received "Oct 8"';
    const diagnostic = `${summary}&#10;assert actual == expected\nfixturefunc = date_fixture\nsteps.py:145`;
    const { container } = render(<ExecutionFailureDetails message={diagnostic} trace={diagnostic} />);

    expect(container.querySelector('p')?.textContent).toBe(summary);
    expect(screen.getByText('Show stack trace')).toBeTruthy();
    expect(container.querySelector('details')?.open).toBe(false);
    expect(container.querySelectorAll('pre')).toHaveLength(1);
    expect(container.querySelector('pre')?.textContent).toBe(diagnostic.replace('&#10;', '\n'));
  });

  it('keeps complete message-only diagnostics accessible', () => {
    const diagnostic = 'TimeoutError: driver did not respond\nAppium request log\nLast screenshot: screen.png';
    const { container } = render(<ExecutionFailureDetails message={diagnostic} />);

    expect(container.querySelector('p')?.textContent).toBe('TimeoutError: driver did not respond');
    expect(container.querySelector('pre')?.textContent).toBe(diagnostic);
    expect(container.querySelector('details')?.open).toBe(false);
  });

  it('bounds very long single-line messages and preserves the full text', () => {
    const diagnostic = `AssertionError: ${'unexpected response '.repeat(100)}`;
    const { container } = render(<ExecutionFailureDetails message={diagnostic} />);

    expect(container.querySelector('p')?.textContent?.length).toBeLessThanOrEqual(300);
    expect(container.querySelector('p')?.textContent).toMatch(/…$/);
    expect(container.querySelector('pre')?.textContent).toBe(diagnostic.trim());
  });

  it('preserves different message and trace details inside the expander', () => {
    const message = 'AssertionError: date mismatch\nResponse: Oct 8';
    const trace = 'Traceback (most recent call last):\n  File "steps.py", line 145\nAssertionError: date mismatch';
    const { container } = render(<ExecutionFailureDetails message={message} trace={trace} />);

    expect(container.querySelector('p')?.textContent).toBe('AssertionError: date mismatch');
    expect(container.querySelector('pre')?.textContent).toBe(`${message}\n\n${trace}`);
  });

  it.each([
    ['AssertionError: mismatch\nrequest details\nstack frames', 'stack frames'],
    ['AssertionError: mismatch\nstack frames', 'AssertionError: mismatch\nstack frames\nadditional trace details'],
  ])('avoids repeating diagnostics already contained in the other field', (message, trace) => {
    const { container } = render(<ExecutionFailureDetails message={message} trace={trace} />);
    expect(container.querySelector('pre')?.textContent).toBe(message.length > trace.length ? message : trace);
  });

  it('extracts the final Python exception when only a stack trace is available', () => {
    const trace = 'Traceback (most recent call last):\n  File "fixture.py", line 1\nValueError: earlier failure\nTraceback (most recent call last):\n  File "steps.py", line 145\nAssertionError: date mismatch';
    const { container } = render(<ExecutionFailureDetails trace={trace} />);
    expect(container.querySelector('p')?.textContent).toBe('AssertionError: date mismatch');
    expect(container.querySelector('pre')?.textContent).toBe(trace);
  });

  it('formats encoded carriage returns, newlines, and tabs without interpreting HTML', () => {
    const diagnostic = 'Error: <script>literal text</script>&#xD;&#xA;&#x9;stack frame';
    const { container } = render(<ExecutionFailureDetails message={diagnostic} trace={diagnostic} />);
    expect(container.querySelector('p')?.textContent).toBe('Error: <script>literal text</script>');
    expect(container.querySelector('pre')?.textContent).toBe('Error: <script>literal text</script>\n\tstack frame');
    expect(container.querySelector('script')).toBeNull();
  });

  it('shows short messages directly without an empty expander', () => {
    const { container } = render(<ExecutionFailureDetails message="AssertionError: mismatch" />);
    expect(screen.getByText('AssertionError: mismatch')).toBeTruthy();
    expect(container.querySelector('details')).toBeNull();
  });

  it('renders nothing when no failure evidence is reported', () => {
    const { container } = render(<ExecutionFailureDetails message="  " trace={null} />);
    expect(container.childElementCount).toBe(0);
  });
});
