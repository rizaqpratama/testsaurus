import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import CronHelp from './CronHelp';

afterEach(cleanup);

describe('CronHelp', () => {
  it('renders toggle button with "Show" text initially', () => {
    render(<CronHelp />);
    expect(screen.getByRole('button', { name: /show cron examples/i })).toBeTruthy();
  });

  it('does not render examples by default', () => {
    render(<CronHelp />);
    expect(screen.queryByText('Every hour')).toBeNull();
    expect(screen.queryByText('Daily at 2:00 AM')).toBeNull();
  });

  it('toggles examples visibility on button click', () => {
    render(<CronHelp />);
    const toggle = screen.getByRole('button', { name: /show cron examples/i });
    fireEvent.click(toggle);
    expect(screen.getByText('Every hour')).toBeTruthy();
    expect(screen.getByText('Daily at 2:00 AM')).toBeTruthy();
    expect(screen.getByRole('button', { name: /hide cron examples/i })).toBeTruthy();

    fireEvent.click(toggle);
    expect(screen.queryByText('Every hour')).toBeNull();
    expect(screen.getByRole('button', { name: /show cron examples/i })).toBeTruthy();
  });

  it('renders all 6 cron examples when open', () => {
    render(<CronHelp />);
    fireEvent.click(screen.getByRole('button', { name: /show cron examples/i }));
    expect(screen.getByText('Every hour')).toBeTruthy();
    expect(screen.getByText('Every 6 hours')).toBeTruthy();
    expect(screen.getByText('Daily at 2:00 AM')).toBeTruthy();
    expect(screen.getByText('Daily at 11:30 PM')).toBeTruthy();
    expect(screen.getByText('Weekly on Sunday at 3:00 AM')).toBeTruthy();
    expect(screen.getByText('Every Monday at 9:00 AM')).toBeTruthy();
  });

  it('calls onSelect with cron value when an example is clicked', () => {
    const onSelect = vi.fn();
    render(<CronHelp onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /show cron examples/i }));
    fireEvent.click(screen.getByText('Every hour'));
    expect(onSelect).toHaveBeenCalledWith('0 * * * *');
  });

  it('calls onSelect with correct value for different examples', () => {
    const onSelect = vi.fn();
    render(<CronHelp onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /show cron examples/i }));
    fireEvent.click(screen.getByText('Daily at 2:00 AM'));
    expect(onSelect).toHaveBeenCalledWith('0 2 * * *');
    fireEvent.click(screen.getByText('Weekly on Sunday at 3:00 AM'));
    expect(onSelect).toHaveBeenCalledWith('0 3 * * 0');
  });

  it('does not throw when onSelect is not provided', () => {
    render(<CronHelp />);
    fireEvent.click(screen.getByRole('button', { name: /show cron examples/i }));
    expect(() => fireEvent.click(screen.getByText('Every hour'))).not.toThrow();
  });

  it('renders the format explanation when open', () => {
    render(<CronHelp />);
    fireEvent.click(screen.getByRole('button', { name: /show cron examples/i }));
    expect(screen.getByText('minute hour day month weekday')).toBeTruthy();
  });
});