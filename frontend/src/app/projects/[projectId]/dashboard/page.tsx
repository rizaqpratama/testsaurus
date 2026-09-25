'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { AutomationDashboard, Project } from '@/types';
import { projectsApi } from '@/lib/api/projects';
import Spinner from '@/components/ui/Spinner';
import AutomationDashboardView from '@/components/projects/AutomationDashboardView';

type DashboardFilters = {
  range: 7 | 30 | 90;
  testSuiteId?: number;
  branch?: string;
  q?: string;
  sortBy: 'health' | 'failureRate';
};

export default function ProjectAutomationDashboardPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);

  const [project, setProject] = useState<Project | null>(null);
  const [dashboard, setDashboard] = useState<AutomationDashboard | null>(null);
  const [filters, setFilters] = useState<DashboardFilters>({ range: 30, sortBy: 'health' });
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadDashboard = useCallback(async (nextFilters: DashboardFilters) => {
    setLoading(true);
    try {
      const [projectRes, dashboardRes] = await Promise.all([
        projectsApi.get(pid),
        projectsApi.getAutomationDashboard(pid, nextFilters),
      ]);
      setProject(projectRes.data);
      setDashboard(dashboardRes.data);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [pid]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      loadDashboard({ ...filters, q: searchInput.trim() || undefined });
    }, searchInput ? 250 : 0);
    return () => window.clearTimeout(handle);
  }, [filters, searchInput, loadDashboard]);

  if (error) {
    return (
      <div className="flex justify-center py-16 text-sm text-[var(--destructive)]">
        Failed to load automation dashboard.
      </div>
    );
  }

  if (loading && (!project || !dashboard)) {
    return <div className="flex justify-center py-16"><Spinner /></div>;
  }

  if (!project || !dashboard) {
    return null;
  }

  return (
    <AutomationDashboardView
      project={project}
      dashboard={dashboard}
      searchInput={searchInput}
      onSearchChange={setSearchInput}
      onRangeChange={(range) => setFilters((current) => ({ ...current, range }))}
      onSuiteChange={(testSuiteId) => setFilters((current) => ({ ...current, testSuiteId }))}
      onBranchChange={(branch) => setFilters((current) => ({ ...current, branch }))}
      onSortChange={(sortBy) => setFilters((current) => ({ ...current, sortBy }))}
    />
  );
}
