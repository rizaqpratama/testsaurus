import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import SettingsSidebar from './SettingsSidebar';

let mockPathname = '/settings/profile';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

const NAV_LINKS = [
  '/settings/profile',
  '/settings/appearance',
  '/settings/integrations',
  '/settings/llm-models',
  '/settings/api-keys',
];

describe('SettingsSidebar', () => {
  beforeEach(() => {
    mockPathname = '/settings/profile';
  });

  afterEach(cleanup);

  it('renders all nav items', () => {
    render(<SettingsSidebar />);

    expect(screen.getByRole('link', { name: /profile/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /appearance/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /integrations/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /ai models/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /api keys/i })).toBeTruthy();
  });

  it('marks profile as active when pathname matches', () => {
    mockPathname = '/settings/profile';
    const { container } = render(<SettingsSidebar />);

    const profileLink = container.querySelector('a[href="/settings/profile"]');
    expect(profileLink?.className).toContain('bg-[var(--surface-strong)]');
  });

  it('marks api-keys as active when pathname matches', () => {
    mockPathname = '/settings/api-keys';
    const { container } = render(<SettingsSidebar />);

    const apiKeysLink = container.querySelector('a[href="/settings/api-keys"]');
    expect(apiKeysLink?.className).toContain('bg-[var(--surface-strong)]');
  });

  it('no active state when pathname does not match any link', () => {
    mockPathname = '/settings/unknown';
    const { container } = render(<SettingsSidebar />);

    const profileLink = container.querySelector('a[href="/settings/profile"]');
    expect(profileLink?.className).not.toContain('bg-[var(--surface-strong)]');
  });

  it('renders correct number of nav links', () => {
    const { container } = render(<SettingsSidebar />);

    const links = container.querySelectorAll('a');
    expect(links).toHaveLength(5);
  });
});