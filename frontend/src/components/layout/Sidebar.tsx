'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAppStore } from '@/store';
import { projectsApi } from '@/lib/api/projects';
import { foldersApi } from '@/lib/api/folders';
import type { Project, Folder } from '@/types';
import { cn } from '@/lib/cn';
import Button from '@/components/ui/button';

function FolderNode({
  folder,
  projectId,
  depth = 0,
}: {
  folder: Folder;
  projectId: number;
  depth?: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const { activeFolderId, setActiveFolder } = useAppStore();
  const pathname = usePathname();

  const hasChildren = folder.children && folder.children.length > 0;

  return (
    <div>
      <div
        className={cn(
          'flex items-center gap-1 px-2 py-1 rounded-md text-sm cursor-pointer group',
          activeFolderId === folder.id
            ? 'bg-brand-50 text-brand-700'
            : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800',
        )}
        style={{ paddingLeft: `${8 + depth * 16}px` }}
        onClick={() => setActiveFolder(folder.id)}
      >
        {hasChildren ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((v) => !v);
            }}
            className="text-gray-400 dark:text-gray-600 hover:text-gray-600 dark:hover:text-gray-400"
          >
            <svg
              className={cn('w-3 h-3 transition-transform', expanded && 'rotate-90')}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        ) : (
          <span className="w-3" />
        )}
        <svg className="w-4 h-4 shrink-0 text-gray-400 dark:text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
        </svg>
        <Link
          href={`/projects/${projectId}/test-cases?folderId=${folder.id}`}
          className="flex-1 truncate"
          onClick={() => setActiveFolder(folder.id)}
        >
          {folder.name}
        </Link>
      </div>
      {expanded && hasChildren && (
        <div>
          {folder.children.map((child) => (
            <FolderNode key={child.id} folder={child} projectId={projectId} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectSection({ project }: { project: Project }) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [expanded, setExpanded] = useState(true);
  const { activeProjectId, setActiveProject, openModal } = useAppStore();
  const isActive = activeProjectId === project.id;

  useEffect(() => {
    if (isActive) {
      foldersApi.getTree(project.id).then((r) => setFolders(r.data));
    }
  }, [isActive, project.id]);

  return (
    <div className="mb-1">
      <div
        className={cn(
          'flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer group',
          isActive ? 'bg-brand-100 text-brand-800' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800',
        )}
        onClick={() => setActiveProject(project.id)}
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          className="text-gray-400 dark:text-gray-600"
        >
          <svg
            className={cn('w-3 h-3 transition-transform', expanded && 'rotate-90')}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
        <span
          className="w-3 h-3 rounded-full shrink-0"
          style={{ backgroundColor: project.color }}
        />
        <Link
          href={`/projects/${project.id}/test-cases`}
          className="flex-1 truncate text-sm font-medium"
          onClick={() => setActiveProject(project.id)}
        >
          {project.name}
        </Link>
        <button
          className="hidden group-hover:flex text-gray-400 dark:text-gray-600 hover:text-brand-500 ml-auto"
          title="Add folder"
          onClick={(e) => {
            e.stopPropagation();
            openModal('create-folder', { projectId: project.id });
          }}
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
        </button>
      </div>
      {expanded && isActive && (
        <div className="ml-2">
          {folders.map((f) => (
            <FolderNode key={f.id} folder={f} projectId={project.id} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Sidebar() {
  const [projects, setProjects] = useState<Project[]>([]);
  const { sidebarCollapsed, toggleSidebar, openModal, projectsVersion } = useAppStore();

  const loadProjects = () => {
    projectsApi.list().then((r) => setProjects(r.data));
  };

  useEffect(() => {
    loadProjects();
  }, [projectsVersion]);

  if (sidebarCollapsed) {
    return (
      <div className="w-12 border-r border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 flex flex-col items-center py-3 gap-3">
        <button onClick={toggleSidebar} className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>
    );
  }

  return (
    <aside className="w-64 border-r border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 flex flex-col shrink-0">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
        <Link href="/" className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt=""
            className="w-7 h-7 rounded-md object-cover"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
          />
          <span className="text-lg font-bold text-brand-600">Testsaurus</span>
        </Link>
        <button onClick={toggleSidebar} className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        <div className="flex items-center justify-between px-2 py-1 mb-1">
          <span className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Projects</span>
          <button
            className="text-gray-400 dark:text-gray-500 hover:text-brand-500"
            title="New project"
            onClick={() => openModal('create-project')}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>
        {projects.map((p) => (
          <ProjectSection key={p.id} project={p} />
        ))}
        {projects.length === 0 && (
          <p className="text-xs text-gray-400 dark:text-gray-500 px-2 py-2">No projects yet</p>
        )}
      </div>
    </aside>
  );
}
