import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import TestCaseDetails from './TestCaseDetails';
import type { StreamTestCase } from '@/hooks/useFetchTestCases';

afterEach(cleanup);

function makeTestCase(overrides: Partial<StreamTestCase> = {}): StreamTestCase {
  return {
    scenario_name: 'Test Case',
    status: 'passed',
    start_time: '2024-01-01T00:00:00Z',
    end_time: '2024-01-01T00:01:00Z',
    duration: 60000,
    error_message: null,
    ...overrides,
  };
}

describe('TestCaseDetails', () => {
  it('shows loading state when loading and no test cases', () => {
    render(<TestCaseDetails testCases={[]} isLoading={true} isTestCasesConnected={false} error={null} />);
    expect(screen.getByText('Connecting to test cases stream')).toBeTruthy();
  });

  it('shows not connected state when not connected and no test cases', () => {
    render(<TestCaseDetails testCases={[]} isLoading={false} isTestCasesConnected={false} error={null} />);
    expect(screen.getByText('Not connected to test cases stream')).toBeTruthy();
  });

  it('shows no test case executed state when connected but no test cases', () => {
    render(<TestCaseDetails testCases={[]} isLoading={false} isTestCasesConnected={true} error={null} />);
    expect(screen.getByText('No test case executed')).toBeTruthy();
  });

  it('renders test cases table', () => {
    const testCases = [makeTestCase({ scenario_name: 'Login Test' })];
    render(<TestCaseDetails testCases={testCases} isLoading={false} isTestCasesConnected={true} error={null} />);
    expect(screen.getByText('Login Test')).toBeTruthy();
  });

  it('shows entry count', () => {
    const testCases = [makeTestCase({ scenario_name: 'Test 1' }), makeTestCase({ scenario_name: 'Test 2' })];
    render(<TestCaseDetails testCases={testCases} isLoading={false} isTestCasesConnected={true} error={null} />);
    expect(screen.getByText('Showing 2 of 2 entries')).toBeTruthy();
  });

  it('filters test cases by search', () => {
    const testCases = [
      makeTestCase({ scenario_name: 'Login Test' }),
      makeTestCase({ scenario_name: 'Logout Test' }),
    ];
    render(<TestCaseDetails testCases={testCases} isLoading={false} isTestCasesConnected={true} error={null} />);
    const searchInput = screen.getByPlaceholderText('scenario, status, error');
    fireEvent.change(searchInput, { target: { value: 'Login' } });
    expect(screen.getByText('Login Test')).toBeTruthy();
  });

  it('shows no results message when search has no matches', () => {
    const testCases = [makeTestCase({ scenario_name: 'Login Test' })];
    render(<TestCaseDetails testCases={testCases} isLoading={false} isTestCasesConnected={true} error={null} />);
    const searchInput = screen.getByPlaceholderText('scenario, status, error');
    fireEvent.change(searchInput, { target: { value: 'nonexistent' } });
    expect(screen.getByText('No test cases match your search')).toBeTruthy();
  });

  it('renders status badge', () => {
    const testCases = [makeTestCase({ status: 'failed' })];
    render(<TestCaseDetails testCases={testCases} isLoading={false} isTestCasesConnected={true} error={null} />);
    expect(screen.getByText('failed')).toBeTruthy();
  });

  it('renders error message when present', () => {
    const testCases = [makeTestCase({ error_message: 'Something broke' })];
    render(<TestCaseDetails testCases={testCases} isLoading={false} isTestCasesConnected={true} error={null} />);
    expect(screen.getByText('Something broke')).toBeTruthy();
  });

  it('renders dash when no error message', () => {
    const testCases = [makeTestCase({ error_message: null })];
    render(<TestCaseDetails testCases={testCases} isLoading={false} isTestCasesConnected={true} error={null} />);
    expect(screen.getAllByText('-').length).toBeGreaterThan(0);
  });

  it('sorts by scenario name when header clicked', () => {
    // Initial sort is asc by scenario_name, so data comes in as [A Test, Z Test]
    // First click toggles to desc → [Z Test, A Test]
    const testCases = [
      makeTestCase({ scenario_name: 'A Test' }),
      makeTestCase({ scenario_name: 'Z Test' }),
    ];
    render(<TestCaseDetails testCases={testCases} isLoading={false} isTestCasesConnected={true} error={null} />);
    const header = screen.getByText((content) => content.includes('Test Case Name'));
    fireEvent.click(header);
    const rows = document.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('Z Test');
  });

  it('toggles sort direction when same header clicked twice', () => {
    // Initial: asc → [A Test, Z Test]
    // First click: desc → [Z Test, A Test]
    // Second click: asc → [A Test, Z Test]
    const testCases = [
      makeTestCase({ scenario_name: 'A Test' }),
      makeTestCase({ scenario_name: 'Z Test' }),
    ];
    render(<TestCaseDetails testCases={testCases} isLoading={false} isTestCasesConnected={true} error={null} />);
    const header = screen.getByText((content) => content.includes('Test Case Name'));
    fireEvent.click(header);
    fireEvent.click(header);
    const rows = document.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('A Test');
  });

  it('renders error banner when error prop is set', () => {
    const testCases = [makeTestCase()];
    render(<TestCaseDetails testCases={testCases} isLoading={false} isTestCasesConnected={true} error="Connection failed" />);
    expect(screen.getByText('Connection failed')).toBeTruthy();
  });
});