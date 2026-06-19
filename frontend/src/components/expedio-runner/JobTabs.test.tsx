import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import JobTabs from './JobTabs';

afterEach(cleanup);

describe('JobTabs', () => {
  it('renders Test Cases tab', () => {
    render(<JobTabs activeTab="home" setActiveTab={vi.fn()} />);
    expect(screen.getByText('Test Cases')).toBeTruthy();
  });

  it('renders Artifacts tab', () => {
    render(<JobTabs activeTab="home" setActiveTab={vi.fn()} />);
    expect(screen.getByText('Artifacts')).toBeTruthy();
  });

  it('highlights Test Cases tab when active', () => {
    render(<JobTabs activeTab="home" setActiveTab={vi.fn()} />);
    const tab = screen.getByText('Test Cases').closest('button');
    expect(tab?.className).toContain('border-b-[var(--primary)]');
  });

  it('highlights Artifacts tab when active', () => {
    render(<JobTabs activeTab="artifacts" setActiveTab={vi.fn()} />);
    const tab = screen.getByText('Artifacts').closest('button');
    expect(tab?.className).toContain('border-b-[var(--primary)]');
  });

  it('calls setActiveTab with "home" when Test Cases is clicked', () => {
    const setActiveTab = vi.fn();
    render(<JobTabs activeTab="artifacts" setActiveTab={setActiveTab} />);
    fireEvent.click(screen.getByText('Test Cases'));
    expect(setActiveTab).toHaveBeenCalledWith('home');
  });

  it('calls setActiveTab with "artifacts" when Artifacts is clicked and enabled', () => {
    const setActiveTab = vi.fn();
    render(<JobTabs activeTab="home" setActiveTab={setActiveTab} allureUrl="https://example.com" />);
    fireEvent.click(screen.getByText('Artifacts'));
    expect(setActiveTab).toHaveBeenCalledWith('artifacts');
  });

  it('disables Artifacts tab when allureUrl is not provided', () => {
    render(<JobTabs activeTab="home" setActiveTab={vi.fn()} allureUrl={null} />);
    const tab = screen.getByText('Artifacts').closest('button');
    expect(tab?.hasAttribute('disabled')).toBe(true);
    expect(tab?.className).toContain('cursor-not-allowed');
  });

  it('enables Artifacts tab when allureUrl is provided', () => {
    render(<JobTabs activeTab="home" setActiveTab={vi.fn()} allureUrl="https://example.com" />);
    const tab = screen.getByText('Artifacts').closest('button');
    expect(tab?.hasAttribute('disabled')).toBe(false);
    expect(tab?.className).not.toContain('cursor-not-allowed');
  });
});