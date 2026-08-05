import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { escapeRegExp, highlightMatch } from './highlight';

// This project does not enable testing-library's global auto-cleanup, so
// without this each render stacks and the testid query finds several matches.
afterEach(cleanup);

describe('escapeRegExp', () => {
  it('escapes regex metacharacters', () => {
    expect(escapeRegExp('a+b (c)')).toBe('a\\+b \\(c\\)');
    expect(escapeRegExp('100%')).toBe('100%');
    expect(escapeRegExp('a.b*c?')).toBe('a\\.b\\*c\\?');
  });
});

describe('highlightMatch', () => {
  const renderResult = (text: string, query: string) =>
    render(<div data-testid="out">{highlightMatch(text, query)}</div>);

  it('wraps the matched substring in a mark', () => {
    renderResult('Login Test', 'login');
    const marks = screen.getByTestId('out').querySelectorAll('mark');

    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe('Login');
    expect(screen.getByTestId('out').textContent).toBe('Login Test');
  });

  it('matches case-insensitively', () => {
    renderResult('Login Test', 'LOGIN');
    expect(screen.getByTestId('out').querySelector('mark')?.textContent).toBe('Login');
  });

  it('highlights every occurrence', () => {
    renderResult('order then order again', 'order');
    expect(screen.getByTestId('out').querySelectorAll('mark')).toHaveLength(2);
  });

  it('treats a query with regex metacharacters literally', () => {
    // Would throw or mis-match if the query were compiled as a pattern
    renderResult('cost is 100% (net)', '100% (net)');
    expect(screen.getByTestId('out').querySelector('mark')?.textContent).toBe('100% (net)');
  });

  it('returns the text unchanged when the query is empty', () => {
    renderResult('Login Test', '   ');
    expect(screen.getByTestId('out').querySelectorAll('mark')).toHaveLength(0);
    expect(screen.getByTestId('out').textContent).toBe('Login Test');
  });

  it('returns the text unchanged when the query does not appear (fuzzy hit)', () => {
    renderResult('Login Test', 'lgoin');
    expect(screen.getByTestId('out').querySelectorAll('mark')).toHaveLength(0);
    expect(screen.getByTestId('out').textContent).toBe('Login Test');
  });

  it('handles empty text', () => {
    renderResult('', 'login');
    expect(screen.getByTestId('out').textContent).toBe('');
  });
});
