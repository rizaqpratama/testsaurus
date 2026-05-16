import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import IntegrationsPage from './page';

vi.mock('@/components/settings/JiraSettingsForm', () => ({
  default: () => <div>Jira Settings Form</div>,
}));

vi.mock('@/components/settings/ConfluenceSettingsForm', () => ({
  default: () => <div>Confluence Settings Form</div>,
}));

vi.mock('@/components/settings/CucumberSettingsForm', () => ({
  default: () => <div>Cucumber Settings Form</div>,
}));

describe('IntegrationsPage', () => {
  it('renders integration setting forms', () => {
    render(<IntegrationsPage />);
    expect(screen.getByText('Jira Settings Form')).toBeTruthy();
    expect(screen.getByText('Confluence Settings Form')).toBeTruthy();
    expect(screen.getByText('Cucumber Settings Form')).toBeTruthy();
  });
});

