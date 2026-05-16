'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { BambooProject, BambooPlanDetails } from '@/lib/api/expedio-runner';
import PlanDetailsTable from './PlanDetailsTable';

interface ProjectCardProps {
  project: BambooProject;
  planDetails: BambooPlanDetails[];
  projectId: number;
}

export default function ProjectCard({ project, planDetails, projectId }: ProjectCardProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-6 py-4 text-left transition-colors hover:bg-[var(--canvas-soft)]"
      >
        <div className="flex items-center gap-3">
          <span className="text-[var(--title-md)] font-semibold text-[var(--ink)]">
            {project.name}
          </span>
          <span className="rounded-[var(--rounded-pill)] bg-[var(--surface-strong)] px-2 py-0.5 text-[var(--caption)] text-[var(--muted)]">
            {planDetails.length} plan{planDetails.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {project.sprint_name && (
            <span className="rounded-[var(--rounded-pill)] bg-[var(--surface-strong)] px-2 py-0.5 text-[var(--caption)] text-[var(--muted)]">
              {project.sprint_name}
            </span>
          )}
          {expanded ? (
            <ChevronDown className="size-4 text-[var(--muted)]" />
          ) : (
            <ChevronRight className="size-4 text-[var(--muted)]" />
          )}
        </div>
      </button>

      {expanded && planDetails.length > 0 && (
        <div className="border-t border-[var(--hairline)] px-6 py-4">
          <PlanDetailsTable planDetails={planDetails} projectId={projectId} />
        </div>
      )}
    </div>
  );
}