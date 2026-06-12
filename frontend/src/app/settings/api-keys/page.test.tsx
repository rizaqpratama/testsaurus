import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ApiKeysPage from './page';

vi.mock('@/components/settings/ApiKeysSettingsForm', () => ({
  default: () => <div>API Keys Settings Form</div>,
}));

describe('ApiKeysPage', () => {
  it('renders api key settings form', () => {
    render(<ApiKeysPage />);
    expect(screen.getByText('API Keys Settings Form')).toBeTruthy();
  });
});

