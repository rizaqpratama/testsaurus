import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import TestCaseList from './TestCaseList';
import type { Folder, TestCase } from '@/types';

// Mock next/navigation
const mockPush = vi.fn();
const mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, refresh: vi.fn() }),
  useSearchParams: () => mockSearchParams,
  usePathname: () => '/projects/1/test-cases',
}));

const authFolder: Folder = {
  id: 1,
  name: 'Auth',
  projectId: 1,
  testSuiteId: 1,
  parentId: null,
  position: 0,
  children: [],
  createdAt: '2024-01-15T10:00:00Z',
  updatedAt: '2024-01-15T10:00:00Z',
};

const mockTestCases: TestCase[] = [
  {
    id: 1,
    title: 'Login Test',
    status: 'active',
    priority: 'high',
    automationTestCoverage: 'auto',
    folderId: 1,
    folder: authFolder,
    tags: [{ id: 1, name: 'smoke', color: '#1f8a65', projectId: 1 }],
    updatedAt: '2024-01-15T10:00:00Z',
    content: '',
    metadata: [],
    isEmbedded: false,
    createdAt: '2024-01-15T10:00:00Z',
    projectId: 1,
  },
  {
    id: 2,
    title: 'Logout Test',
    status: 'draft',
    priority: 'medium',
    automationTestCoverage: 'manual',
    folderId: 1,
    folder: authFolder,
    tags: [],
    updatedAt: '2024-01-14T10:00:00Z',
    content: '',
    metadata: [],
    isEmbedded: false,
    createdAt: '2024-01-14T10:00:00Z',
    projectId: 1,
  },
];

describe('TestCaseList', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockSearchParams.delete('status');
    mockSearchParams.delete('priority');
  });

  it('renders empty state when no test cases', () => {
    render(
      <TestCaseList
        projectId={1}
        testCases={[]}
        total={0}
        page={1}
        pages={0}
      />
    );
    expect(screen.getByText('No test cases found')).toBeTruthy();
  });

  it('renders test case list with correct count', () => {
    render(
      <TestCaseList
        projectId={1}
        testCases={mockTestCases}
        total={2}
        page={1}
        pages={1}
      />
    );
    expect(screen.getByText('2 test cases')).toBeTruthy();
    expect(screen.getByText('Login Test')).toBeTruthy();
    expect(screen.getByText('Logout Test')).toBeTruthy();
  });

  it('displays status and priority badges', () => {
    render(
      <TestCaseList
        projectId={1}
        testCases={mockTestCases}
        total={2}
        page={1}
        pages={1}
      />
    );
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0);
    expect(screen.getAllByText('High').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Medium').length).toBeGreaterThan(0);
  });

  it('displays automation coverage badges', () => {
    render(
      <TestCaseList
        projectId={1}
        testCases={mockTestCases}
        total={2}
        page={1}
        pages={1}
      />
    );
    expect(screen.getAllByText('Auto').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Manual').length).toBeGreaterThan(0);
  });

  it('shows pagination when multiple pages', () => {
    render(
      <TestCaseList
        projectId={1}
        testCases={mockTestCases}
        total={2}
        page={1}
        pages={3}
      />
    );
    expect(screen.getByText('1 / 3')).toBeTruthy();
    expect(screen.getAllByText('Next')[0]).toBeTruthy();
    const prevButtons = screen.getAllByText('Prev');
    expect(prevButtons[0].hasAttribute('disabled')).toBe(true);
  });

  it('shows pagination info on last page', () => {
    render(
      <TestCaseList
        projectId={1}
        testCases={mockTestCases}
        total={2}
        page={3}
        pages={3}
      />
    );
    expect(screen.getByText('3 / 3')).toBeTruthy();
  });

  it('has a New Test Case button', () => {
    render(
      <TestCaseList
        projectId={1}
        testCases={mockTestCases}
        total={2}
        page={1}
        pages={1}
      />
    );
    expect(screen.getAllByText('+ New Test Case').length).toBeGreaterThan(0);
  });

  it('shows folder name', () => {
    render(
      <TestCaseList
        projectId={1}
        testCases={mockTestCases}
        total={2}
        page={1}
        pages={1}
      />
    );
    expect(screen.getAllByText('Auth').length).toBeGreaterThan(0);
  });
});
