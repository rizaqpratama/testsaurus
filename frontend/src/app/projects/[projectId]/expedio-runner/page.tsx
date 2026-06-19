'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import {
  fetchBambooProjects,
  fetchBuildKeys,
  fetchPlanDetails,
  BambooProject,
  BambooPlanDetails,
} from '@/lib/api/expedio-runner';
import ProjectCard from '@/components/expedio-runner/ProjectCard';
import Button from '@/components/ui/Button';

export default function ExpedioRunnerPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = Number(params.projectId);
  const [projects, setProjects] = useState<BambooProject[]>([]);
  const [planDetails, setPlanDetails] = useState<BambooPlanDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [projectsData, buildKeysData] = await Promise.all([
        fetchBambooProjects(),
        fetchBuildKeys(),
      ]);

      setProjects(projectsData);

      const trimmedKeys = buildKeysData.map((key: string) => {
        const parts = key.split('-');
        if (parts.length > 1) parts.pop();
        return parts.join('-');
      });
      const uniquePlanKeys = [...new Set(trimmedKeys)];

      const planDetailsResults = await Promise.all(
        uniquePlanKeys.map((planKey) => fetchPlanDetails(planKey))
      );
      const validPlanDetails = planDetailsResults.filter(
        (pd): pd is BambooPlanDetails => pd !== null
      );
      setPlanDetails(validPlanDetails);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load data. Ensure VPN is connected.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const sortedProjects = [...projects].sort((a, b) => a.name.localeCompare(b.name));

  const getPlanKeysForProject = (projectId: number) => {
    return planDetails
      .filter((pd) => pd.cucumber_project_id === projectId)
      .map((pd) => pd.bamboo_plan_key)
      .sort();
  };

  const getPlanDetailsForProject = (projectId: number) => {
    return planDetails.filter((pd) => pd.cucumber_project_id === projectId);
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 bg-[var(--canvas)] px-6 py-8">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="font-display text-[var(--display-lg)] font-normal leading-[1.2] tracking-[-0.72px] text-[var(--ink)]">
            Expedio Runner
          </h1>
          <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
            Monitor Bamboo build plans and test execution across all projects.
          </p>
        </div>
        <Button
          variant="cta"
          size="sm"
          onClick={handleRefresh}
          disabled={refreshing || loading}
        >
          <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </Button>
      </div>

      {error && (
        <div className="rounded-[var(--rounded-lg)] border border-[var(--semantic-error)]/20 bg-[var(--semantic-error)]/10 px-4 py-3">
          <p className="text-[var(--body-sm)] text-[var(--semantic-error)]">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="size-6 rounded-full border-2 border-[var(--primary)] border-t-transparent animate-spin" />
          <span className="ml-3 text-[var(--body-sm)] text-[var(--muted)]">Loading...</span>
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-[var(--rounded-lg)] border border-dashed border-[var(--hairline)] bg-[var(--surface-card)] py-16 text-center">
          <p className="text-[var(--body-md)] text-[var(--muted)]">No bamboo projects found.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {sortedProjects.map((project) => {
            const projectPlanDetails = getPlanDetailsForProject(project.id);
            if (projectPlanDetails.length === 0) return null;
            return (
              <ProjectCard
                key={project.id}
                project={project}
                planDetails={projectPlanDetails}
                projectId={projectId}
              />
            );
          })}
          {sortedProjects.every((p) => getPlanKeysForProject(p.id).length === 0) && (
            <div className="rounded-[var(--rounded-lg)] border border-dashed border-[var(--hairline)] bg-[var(--surface-card)] py-16 text-center">
              <p className="text-[var(--body-md)] text-[var(--muted)]">No plan details found for any project.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}