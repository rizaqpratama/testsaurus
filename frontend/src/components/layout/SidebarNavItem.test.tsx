import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NavItem } from './Sidebar';

afterEach(cleanup);

describe('Dashboard navigation options', () => {
  it('starts collapsed and lets users reveal or hide dashboard controls', () => {
    render(
      <NavItem
        href="/projects/1/dashboard"
        icon={<span aria-hidden="true">D</span>}
        label="Dashboard"
        isActive
        defaultExpanded={false}
      >
        <button type="button">New dashboard</button>
      </NavItem>,
    );

    expect(screen.getByRole('link', { name: 'Dashboard' }).getAttribute('href')).toBe(
      '/projects/1/dashboard',
    );
    const expand = screen.getByRole('button', { name: 'Expand Dashboard options' });
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(expand.getAttribute('aria-controls')!)?.hidden).toBe(true);

    fireEvent.click(expand);
    const collapse = screen.getByRole('button', { name: 'Collapse Dashboard options' });
    expect(collapse.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'New dashboard' })).toBeTruthy();

    fireEvent.click(collapse);
    expect(screen.queryByRole('button', { name: 'New dashboard' })).toBeNull();
  });
});
