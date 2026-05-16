import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import AppearancePage from './page';

vi.mock('@/components/ui/DarkModeToggle', () => ({
  default: () => <button>Mock Theme Toggle</button>,
}));

describe('AppearancePage', () => {
  it('renders appearance content and dark mode toggle', () => {
    render(<AppearancePage />);
    expect(screen.getByText('Appearance')).toBeTruthy();
    expect(screen.getByText('Dark mode')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mock Theme Toggle' })).toBeTruthy();
  });
});

