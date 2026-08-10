import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import FolderTreeLayout from './layout';

vi.mock('@/components/test-cases/TestCaseSidebar', () => ({
  default: ({ projectId }: any) => <div data-testid="sidebar">Sidebar for project {projectId}</div>,
}));

afterEach(() => {
  cleanup();
});

describe('FolderTreeLayout', () => {
  it('renders sidebar with project id', async () => {
    const params = Promise.resolve({ projectId: '1' });
    render(await FolderTreeLayout({ children: <div>Child content</div>, params }));
    expect(screen.getByTestId('sidebar')).toBeTruthy();
    expect(screen.getByText('Sidebar for project 1')).toBeTruthy();
  });

  it('renders children', async () => {
    const params = Promise.resolve({ projectId: '1' });
    render(await FolderTreeLayout({ children: <div>Child content</div>, params }));
    expect(screen.getByText('Child content')).toBeTruthy();
  });
});
