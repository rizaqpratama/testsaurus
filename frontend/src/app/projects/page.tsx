'use client';

import { useState, useEffect } from 'react';
import { projectsApi } from '@/lib/api/projects';
import type { Project } from '@/types';
import { useAppStore } from '@/store';
import Button from '@/components/ui/button';
import EmptyState from '@/components/ui/empty-state';
import Link from 'next/link';

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const { openModal, projectsVersion } = useAppStore();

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
        <div className="animate-pulse text-gray-400">Loading projects...</div>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Projects</h1>
          <p className="text-sm text-gray-500 mt-1">Organize your test cases by project</p>
        </div>
        <Button onClick={() => openModal('create-project')}>+ New Project</Button>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="Create your first project to start organizing test cases"
          action={
            <Button onClick={() => openModal('create-project')}>Create Project</Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((p) => (
            <Link
              key={p.id}
              href={`/projects/${p.id}/test-cases`}
              className="bg-white border border-gray-200 rounded-xl p-5 hover:shadow-md transition-shadow group"
            >
              <div className="flex items-start gap-3">
                <span
                  className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center text-white font-bold text-lg"
                  style={{ backgroundColor: p.color }}
                >
                  {p.name[0].toUpperCase()}
                </span>
                <div className="flex-1 min-w-0">
                  <h2 className="font-semibold text-gray-900 group-hover:text-brand-600 truncate">
                    {p.name}
                  </h2>
                  {p.description && (
                    <p className="text-sm text-gray-500 mt-1 line-clamp-2">{p.description}</p>
                  )}
                  <p className="text-xs text-gray-400 mt-2">
                    Created {new Date(p.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
