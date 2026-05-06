'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { projectsApi } from '@/lib/api/projects';
import type { Project } from '@/types';
import { useAppStore } from '@/store';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const { openModal, setActiveProject, projectsVersion } = useAppStore();

  const load = () => {
    setLoading(true);
    projectsApi.list().then((r) => {
      setProjects(r.data);
      setLoading(false);
    });
  };

  useEffect(() => { load(); }, [projectsVersion]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-pulse text-[var(--muted-foreground)]">Loading projects...</div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[var(--foreground)]">Projects</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-1">Organize your test cases by project</p>
        </div>
        <Button size="sm" variant="cta" onClick={() => openModal('create-project')}>
          <Plus className="size-3.5" />
          New Project
        </Button>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="Create your first project to start organizing test cases"
          action={
            <Button size="sm" variant="cta" onClick={() => openModal('create-project')}>
              <Plus className="size-3.5" />
              Create Project
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((p) => (
            <button
              key={p.id}
              onClick={() => { setActiveProject(p.id); router.push(`/projects/${p.id}/test-cases`); }}
              className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 text-left hover:border-[var(--accent)] transition-colors group w-full"
            >
              <div className="flex items-start gap-3">
                <span
                  className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center text-[var(--accent-foreground)] font-semibold text-lg"
                  style={{ backgroundColor: p.color }}
                >
                  {p.name[0].toUpperCase()}
                </span>
                <div className="flex-1 min-w-0">
                  <h2 className="font-semibold text-[var(--foreground)] group-hover:text-[var(--accent)] truncate">
                    {p.name}
                  </h2>
                  {p.description && (
                    <p className="text-sm text-[var(--muted-foreground)] mt-1 line-clamp-2">{p.description}</p>
                  )}
                  <p className="text-[13px] text-[var(--muted-foreground)] mt-2 opacity-60">
                    Created {new Date(p.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
