import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import JobDetails from './JobDetails';
import { fetchJobTestCases } from '@/lib/api/expedio-runner';

vi.mock('@/lib/api/expedio-runner', () => ({
  fetchJobTestCases: vi.fn(),
}));

const mockFetchJobTestCases = vi.mocked(fetchJobTestCases);

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe('JobDetails', () => {
  it('shows loading spinner initially', () => {
    mockFetchJobTestCases.mockReturnValue(new Promise(() => {}));
    render(<JobDetails buildKey="PROJ-1" phase="Build" queue="default" jobKey="job-1" />);
    expect(screen.getByText('Loading test cases...')).toBeTruthy();
  });

  it('shows error message on failure', async () => {
    mockFetchJobTestCases.mockRejectedValue(new Error('Network error'));
    render(<JobDetails buildKey="PROJ-1" phase="Build" queue="default" jobKey="job-1" />);
    await waitFor(() => {
      expect(screen.getByText('Network error')).toBeTruthy();
    });
  });

  it('shows "No test cases found" when empty', async () => {
    mockFetchJobTestCases.mockResolvedValue([]);
    render(<JobDetails buildKey="PROJ-1" phase="Build" queue="default" jobKey="job-1" />);
    await waitFor(() => {
      expect(screen.getByText('No test cases found')).toBeTruthy();
    });
  });

  it('renders test cases table', async () => {
    mockFetchJobTestCases.mockResolvedValue([
      { scenario_name: 'Login Test', status: 'passed', start_time: '2024-01-01T00:00:00Z', end_time: '2024-01-01T00:01:00Z', duration: 60000, error_message: null },
    ]);
    render(<JobDetails buildKey="PROJ-1" phase="Build" queue="default" jobKey="job-1" />);
    await waitFor(() => {
      expect(screen.getByText('Login Test')).toBeTruthy();
    });
  });

  it('renders job key in header', async () => {
    mockFetchJobTestCases.mockResolvedValue([]);
    render(<JobDetails buildKey="PROJ-1" phase="Build" queue="default" jobKey="job-1" />);
    await waitFor(() => {
      expect(screen.getByText(/Test Cases — job-1/)).toBeTruthy();
    });
  });

  it('renders phase and queue in header', async () => {
    mockFetchJobTestCases.mockResolvedValue([]);
    render(<JobDetails buildKey="PROJ-1" phase="Build" queue="default" jobKey="job-1" />);
    await waitFor(() => {
      expect(screen.getByText(/Phase: Build · Queue: default/)).toBeTruthy();
    });
  });

  it('renders status badge with correct styling', async () => {
    mockFetchJobTestCases.mockResolvedValue([
      { scenario_name: 'Test', status: 'failed', start_time: '2024-01-01T00:00:00Z', end_time: '2024-01-01T00:01:00Z', duration: 60000, error_message: 'Something broke' },
    ]);
    render(<JobDetails buildKey="PROJ-1" phase="Build" queue="default" jobKey="job-1" />);
    await waitFor(() => {
      expect(screen.getByText('failed')).toBeTruthy();
    });
  });

  it('renders error message when present', async () => {
    mockFetchJobTestCases.mockResolvedValue([
      { scenario_name: 'Test', status: 'failed', start_time: '2024-01-01T00:00:00Z', end_time: '2024-01-01T00:01:00Z', duration: 60000, error_message: 'Assertion failed' },
    ]);
    render(<JobDetails buildKey="PROJ-1" phase="Build" queue="default" jobKey="job-1" />);
    await waitFor(() => {
      expect(screen.getByText('Assertion failed')).toBeTruthy();
    });
  });

  it('renders dash when no error message', async () => {
    mockFetchJobTestCases.mockResolvedValue([
      { scenario_name: 'Test', status: 'passed', start_time: '2024-01-01T00:00:00Z', end_time: '2024-01-01T00:01:00Z', duration: 60000, error_message: null },
    ]);
    render(<JobDetails buildKey="PROJ-1" phase="Build" queue="default" jobKey="job-1" />);
    await waitFor(() => {
      expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    });
  });

  it('sorts by scenario name when header clicked', async () => {
    // Initial sort is asc by scenario_name
    // Data comes in as [A Test, Z Test] (already sorted asc)
    // First click toggles to desc → [Z Test, A Test]
    mockFetchJobTestCases.mockResolvedValue([
      { scenario_name: 'A Test', status: 'passed', start_time: '2024-01-01T00:00:00Z', end_time: '2024-01-01T00:01:00Z', duration: 60000, error_message: null },
      { scenario_name: 'Z Test', status: 'passed', start_time: '2024-01-01T00:00:00Z', end_time: '2024-01-01T00:01:00Z', duration: 60000, error_message: null },
    ]);
    render(<JobDetails buildKey="PROJ-1" phase="Build" queue="default" jobKey="job-1" />);
    await waitFor(() => {
      expect(screen.getByText('A Test')).toBeTruthy();
    });
    // Find the "Test Case" header (not "Test Cases — job-1")
    const headers = screen.getAllByText((content) => content === 'Test Case');
    expect(headers.length).toBeGreaterThan(0);
    fireEvent.click(headers[0]);
    await waitFor(() => {
      const rows = document.querySelectorAll('tbody tr');
      expect(rows[0].textContent).toContain('Z Test');
    });
  });
});