import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import AiAssistantPanelLoader from './AiAssistantPanelLoader';

afterEach(cleanup);

vi.mock('next/dynamic', () => ({
  default: () => {
    function MockPanel() {
      return <div data-testid="ai-panel">AI Panel</div>;
    }
    return MockPanel;
  },
}));

describe('AiAssistantPanelLoader', () => {
  it('renders the dynamically imported panel', () => {
    render(<AiAssistantPanelLoader />);
    expect(document.querySelector('[data-testid="ai-panel"]')).toBeTruthy();
  });
});
