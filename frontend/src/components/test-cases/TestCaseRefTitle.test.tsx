import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import TestCaseRefTitle, { formatTestCaseRefTitle } from '@/components/test-cases/TestCaseRefTitle';

afterEach(cleanup);

describe('formatTestCaseRefTitle', () => {
  it('joins reference and title', () => {
    expect(formatTestCaseRefTitle('PNF-1', 'Example case')).toBe('PNF-1 — Example case');
  });
});

describe('TestCaseRefTitle', () => {
  it('renders reference and title with clamp classes', () => {
    render(<TestCaseRefTitle reference="PNF-99" title="Create order when shipper has active campaign" />);
    expect(screen.getByText('PNF-99')).toBeTruthy();
    expect(screen.getByText('Create order when shipper has active campaign').classList.contains('line-clamp-2')).toBe(true);
  });

  it('sets native title tooltip by default', () => {
    render(<TestCaseRefTitle reference="PNF-1" title="Long title" />);
    expect(screen.getByText('Long title').closest('[title]')?.getAttribute('title')).toBe('PNF-1 — Long title');
  });

  it('supports full wrap without line-clamp', () => {
    const { container } = render(<TestCaseRefTitle reference="PNF-1" title="Long title" titleLines="full" />);
    expect(container.querySelector('.line-clamp-2')).toBeNull();
  });
});
