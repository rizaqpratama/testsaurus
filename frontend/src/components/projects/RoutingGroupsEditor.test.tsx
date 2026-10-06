import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import RoutingGroupsEditor from './RoutingGroupsEditor';
import type { Tag } from '@/types';

const tags: Tag[] = [
  { id: 1, name: 'HighPriority', projectId: 5, color: '#00f' },
  { id: 2, name: 'LowPriority', projectId: 5, color: '#f0f' },
];

afterEach(cleanup);

describe('RoutingGroupsEditor', () => {
  it('shows the effective routes summary', () => {
    render(
      <RoutingGroupsEditor
        routingGroups={[[1], [2]]}
        allTags={tags}
        onChange={vi.fn()}
        onCreateTag={vi.fn(async (name) => ({
          id: 99,
          name,
          projectId: 5,
          color: '#000',
        }))}
      />,
    );

    expect(screen.getByText(/Effective routes:/)).toBeTruthy();
    expect(screen.getByText(/HighPriority\s+or\s+LowPriority/)).toBeTruthy();
  });

  it('warns when a group is redundant', () => {
    const routingGroups: number[][] = [[1, 2], [2]];

    render(
      <RoutingGroupsEditor
        routingGroups={routingGroups}
        allTags={tags}
        onChange={vi.fn()}
        onCreateTag={vi.fn(async (name) => ({
          id: 99,
          name,
          projectId: 5,
          color: '#000',
        }))}
      />,
    );

    const effectiveRoutes = screen.getByText((_, element) =>
      element?.tagName === 'P' && !!element.textContent?.includes('Effective routes: LowPriority'),
    );
    expect(effectiveRoutes).toBeTruthy();
    expect(screen.queryByText(/HighPriority\s+\+\s+LowPriority/)).toBeNull();

    const redundantPanel = screen.getByTestId('routing-group-panel-1');
    expect(redundantPanel.textContent).toMatch(/Redundant/);
    expect(redundantPanel.textContent).toMatch(/Group 2 \(LowPriority\)/);
  });

  it('warns on duplicate single-tag groups inline', () => {
    render(
      <RoutingGroupsEditor
        routingGroups={[[1], [1]]}
        allTags={tags}
        onChange={vi.fn()}
        onCreateTag={vi.fn(async (name) => ({
          id: 99,
          name,
          projectId: 5,
          color: '#000',
        }))}
      />,
    );

    const redundantPanel = screen.getByTestId('routing-group-panel-2');
    expect(redundantPanel.textContent).toContain(
      'Redundant — every case this group matches is already covered by Group 1 (HighPriority).',
    );
    expect(redundantPanel.className).toContain('destructive');
  });
});
