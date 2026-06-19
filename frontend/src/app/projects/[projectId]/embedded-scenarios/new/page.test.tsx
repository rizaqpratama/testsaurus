import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import NewEmbeddedScenarioPage from './page';

vi.mock('next/navigation', () => ({
  useParams: () => ({ projectId: '1' }),
}));

vi.mock('@/components/embedded-scenarios/EmbeddedScenarioForm', () => ({
  default: ({ projectId }: any) => (
    <div data-testid="embedded-scenario-form">Form for project {projectId}</div>
  ),
}));

afterEach(() => {
  cleanup();
});

describe('NewEmbeddedScenarioPage', () => {
  it('renders page title', () => {
    render(<NewEmbeddedScenarioPage />);
    expect(screen.getByText('New Embedded Scenario')).toBeTruthy();
  });

  it('renders description text', () => {
    render(<NewEmbeddedScenarioPage />);
    expect(screen.getByText(/Create a reusable step sequence/)).toBeTruthy();
  });

  it('renders EmbeddedScenarioForm with project id', () => {
    render(<NewEmbeddedScenarioPage />);
    expect(screen.getByTestId('embedded-scenario-form')).toBeTruthy();
    expect(screen.getByText('Form for project 1')).toBeTruthy();
  });
});
