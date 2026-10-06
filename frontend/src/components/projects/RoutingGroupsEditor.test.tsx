import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import RoutingGroupsEditor from './RoutingGroupsEditor';
import type { Tag } from '@/types';

const tags: Tag[] = [
  { id: 1, name: 'HighPriority', projectId: 5, color: '#00f' },
  { id: 2, name: 'LowPriority', projectId: 5, color: '#f0f' },
];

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
    const { container } = render(
      <RoutingGroupsEditor
        routingGroups={[[1, 2], [2]]}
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

    expect(container.textContent).toContain('Effective routes:');
    expect(container.textContent).toContain('Effective routes: LowPriority');
    expect(screen.getByText(/Group 1 is redundant/)).toBeTruthy();
    expect(screen.getByText(/Group 2 \(LowPriority\)/)).toBeTruthy();
  });
});
