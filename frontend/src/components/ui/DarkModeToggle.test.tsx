import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DarkModeToggle from './DarkModeToggle';

describe('DarkModeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('renders a toggle button', () => {
    render(<DarkModeToggle />);
    const buttons = screen.getAllByRole('switch');
    expect(buttons[0]).toBeTruthy();
  });

  it('toggles theme when clicked', () => {
    render(<DarkModeToggle />);
    const button = screen.getAllByRole('switch')[0];
    // Initial state should be light (no localStorage value)
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    // Click to toggle to dark
    fireEvent.click(button);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('reads theme from localStorage on mount', () => {
    localStorage.setItem('theme', 'dark');
    render(<DarkModeToggle />);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('has correct button styling classes', () => {
    render(<DarkModeToggle />);
    const button = screen.getAllByRole('switch')[0];
    expect(button.className).toContain('rounded-full');
    expect(button.className).toContain('transition-colors');
  });
});
