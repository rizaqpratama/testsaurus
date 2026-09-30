import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ProjectSettingsSidebar from './ProjectSettingsSidebar';

const { mockUsePathname } = vi.hoisted(() => ({
  mockUsePathname: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: mockUsePathname,
}));

vi.mock('next/link', () => ({
  default: ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

describe('ProjectSettingsSidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it('renders all settings links with projectId substituted', () => {
    mockUsePathname.mockReturnValue('/projects/42/settings/general');

    render(<ProjectSettingsSidebar projectId={42} />);

    expect(screen.getByRole('link', { name: /General/i }).getAttribute('href')).toBe('/projects/42/settings/general');
    expect(screen.getByRole('link', { name: /Backup & Restore/i }).getAttribute('href')).toBe('/projects/42/settings/backup');
    expect(screen.getByRole('link', { name: /Archival/i }).getAttribute('href')).toBe('/projects/42/settings/archival');
    expect(screen.getByRole('link', { name: /Notifications/i }).getAttribute('href')).toBe('/projects/42/settings/notifications');
    expect(screen.getByRole('link', { name: /Plans and Workflows/i }).getAttribute('href')).toBe('/projects/42/settings/plans-workflows');
    expect(screen.getByRole('link', { name: /Job Plans/i }).getAttribute('href')).toBe('/projects/42/settings/job-plans');
  });

  it('marks matched pathname link as active', () => {
    mockUsePathname.mockReturnValue('/projects/7/settings/backup');

    render(<ProjectSettingsSidebar projectId={7} />);

    const activeLink = screen.getByRole('link', { name: /Backup & Restore/i });
    const inactiveLink = screen.getByRole('link', { name: /General/i });

    expect(activeLink.className).toContain('bg-[var(--surface-strong)]');
    expect(activeLink.className).toContain('border-[var(--hairline)]');

    expect(inactiveLink.className).toContain('border-transparent');
    expect(inactiveLink.className).toContain('hover:bg-[var(--canvas-soft)]');
  });

  it('keeps all links inactive when pathname does not match any item', () => {
    mockUsePathname.mockReturnValue('/projects/7/settings/unknown');

    render(<ProjectSettingsSidebar projectId={7} />);

    const links = screen.getAllByRole('link');

    for (const link of links) {
      expect(link.className).toContain('border-transparent');
      expect(link.className).not.toContain('bg-[var(--surface-strong)]');
    }
  });
});
