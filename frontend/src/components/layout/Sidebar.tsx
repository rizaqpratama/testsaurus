'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, PanelLeftClose } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useAppStore } from '@/store';
import { projectsApi } from '@/lib/api/projects';
import { foldersApi } from '@/lib/api/folders';
import { usersApi } from '@/lib/api/users';
import { useHasScope } from '@/lib/useProjectScope';
import { Scope } from '@/lib/scopes';
import type { Project, Folder } from '@/types';
import { cn } from '@/lib/cn';
import { version as testsaurusVersion } from '../../../package.json';

// ─── Colors from DESIGN.md ─────────────────────────────────────────────────────
const colors = {
  cream: '#f2f1ed',
  creamLight: '#f7f7f4',
  creamDarker: '#e6e5e0',
  dark: '#26251e',
  orange: '#f54e00',
  border: 'rgba(38, 37, 30, 0.1)',
  borderMedium: 'rgba(38, 37, 30, 0.2)',
  muted: 'rgba(38, 37, 30, 0.55)',
  mutedDark: 'rgba(38, 37, 30, 0.4)',
};

// ─── Icons ────────────────────────────────────────────────────────────────────

function IconDashboard({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
    </svg>
  );
}

function IconTestCases({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
    </svg>
  );
}

function IconTestRuns({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
    </svg>
  );
}

function IconReport({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  );
}

function IconEmbedded({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
    </svg>
  );
}

function IconKnowledge({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    </svg>
  );
}

function IconSettings({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}

function IconChevron({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
    </svg>
  );
}

function IconFolder({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
    </svg>
  );
}

// ─── Folder tree ──────────────────────────────────────────────────────────────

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
  const hasChildren = folder.children && folder.children.length > 0;

  return (
    <div>
      <div
        className={cn(
          'flex items-center gap-1 py-1 rounded-md text-sm cursor-pointer group',
          activeFolderId === folder.id
            ? 'bg-[#ebeae5] dark:bg-[#3a352d] text-[#26251e] dark:text-[#f2f1ed]'
            : 'text-[rgba(38,37,30,0.55)] dark:text-[rgba(242,241,237,0.55)] hover:bg-[#ebeae5] dark:hover:bg-[#3a352d] hover:text-[#26251e] dark:hover:text-[#f2f1ed]',
        )}
        style={{ paddingLeft: `${12 + depth * 14}px`, paddingRight: '8px' }}
        onClick={() => setActiveFolder(folder.id)}
      >
        {hasChildren ? (
          <button
            onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }}
            className="text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)] hover:text-[#26251e] dark:hover:text-[#f2f1ed] shrink-0"
          >
            <IconChevron className={cn('w-3 h-3 transition-transform', expanded && 'rotate-90')} />
          </button>
        ) : (
          <span className="w-3 shrink-0" />
        )}
        <IconFolder className="w-3.5 h-3.5 shrink-0 text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)]" />
        <Link
          href={`/projects/${projectId}/folders/${folder.id}`}
          className="flex-1 truncate text-xs"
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

// ─── Nav item ─────────────────────────────────────────────────────────────────

function NavItem({
  href,
  icon,
  label,
  isActive,
  disabled,
  badge,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  isActive?: boolean;
  disabled?: boolean;
  badge?: string;
  children?: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = !!children;

  return (
    <div>
      <div
        className={cn(
          'flex items-center gap-2 px-2 py-1.5 rounded-md text-sm group',
          isActive
            ? 'bg-[#ebeae5] dark:bg-[#3a352d] text-[#26251e] dark:text-[#f2f1ed] font-medium'
            : disabled
            ? 'text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)] cursor-default'
            : 'text-[rgba(38,37,30,0.55)] dark:text-[rgba(242,241,237,0.55)] hover:bg-[#ebeae5] dark:hover:bg-[#3a352d] hover:text-[#26251e] dark:hover:text-[#f2f1ed] cursor-pointer',
        )}
      >
        {hasChildren && (
          <button
            onClick={() => setExpanded((v) => !v)}
            className="text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)] shrink-0 -ml-1"
          >
            <IconChevron className={cn('w-3 h-3 transition-transform', expanded && 'rotate-90')} />
          </button>
        )}
        <span className={cn('shrink-0', isActive ? 'text-[#f54e00]' : disabled ? 'text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)]' : 'text-[rgba(38,37,30,0.55)] dark:text-[rgba(242,241,237,0.55)]')}>
          {icon}
        </span>
        {disabled ? (
          <span className="flex-1 truncate font-medium">{label}</span>
        ) : (
          <Link href={href} className="flex-1 truncate font-medium">
            {label}
          </Link>
        )}
        {badge && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#e6e5e0] text-[rgba(38,37,30,0.6)] font-medium shrink-0">
            {badge}
          </span>
        )}
      </div>
      {hasChildren && expanded && (
        <div className="mt-0.5">{children}</div>
      )}
    </div>
  );
}

// ─── Project navigation ────────────────────────────────────────────────────────

function IconUsers({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
  );
}

function ProjectNav({ project, folders, isSuperAdmin }: {
  project: Project;
  folders: Folder[];
  isSuperAdmin: boolean;
}) {
  const pathname = usePathname();
  const { openModal } = useAppStore();
  const canWriteFolders = useHasScope(Scope.WRITE_FOLDERS);
  const canWriteTestCases = useHasScope(Scope.WRITE_TEST_CASES);

  const isDashboard = pathname === `/projects/${project.id}`;
  const isTestCases = pathname.includes('/test-cases');
  const isTestRuns = pathname.includes('/test-runs');
  const isEmbedded = pathname.includes('/embedded-scenarios');
  const isGenProfiles = pathname.includes('/generation-profiles');
  const isKnowledge = pathname.includes('/knowledge');
  const isProjectSettings = pathname.includes(`/projects/${project.id}/settings`);

  return (
    <div className="space-y-0.5">
      <NavItem
        href={`/projects/${project.id}`}
        icon={<IconDashboard className="w-4 h-4" />}
        label="Dashboard"
        isActive={isDashboard}
      />

      <NavItem
        href={`/projects/${project.id}/test-cases`}
        icon={<IconTestCases className="w-4 h-4" />}
        label="Test Cases"
        isActive={isTestCases}
      >
        <div className="pb-1">
          {folders.map((f) => (
            <FolderNode key={f.id} folder={f} projectId={project.id} />
          ))}
          {canWriteFolders && (
            <button
              className="flex items-center gap-1.5 pl-3 py-1 text-xs text-[rgba(38,37,30,0.4)] hover:text-[#f54e00] w-full"
              onClick={() => openModal('create-folder', { projectId: project.id })}
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Add folder
            </button>
          )}
        </div>
      </NavItem>

      <NavItem
        href={`/projects/${project.id}/test-runs`}
        icon={<IconTestRuns className="w-4 h-4" />}
        label="Test Runs"
        isActive={isTestRuns}
      />

      <NavItem
        href={`/projects/${project.id}/reports`}
        icon={<IconReport className="w-4 h-4" />}
        label="Report"
        disabled
        badge="soon"
      />

      <NavItem
        href={`/projects/${project.id}/embedded-scenarios`}
        icon={<IconEmbedded className="w-4 h-4" />}
        label="Embedded Scenarios"
        isActive={isEmbedded}
      />

      {(isSuperAdmin || canWriteTestCases) && (
        <NavItem
          href={`/projects/${project.id}/generation-profiles`}
          icon={<span className="w-4 h-4 flex items-center justify-center text-[13px] leading-none">✦</span>}
          label="Generation Profiles"
          isActive={isGenProfiles}
        />
      )}

      {(isSuperAdmin || canWriteTestCases) && (
        <NavItem
          href={`/projects/${project.id}/knowledge`}
          icon={<IconKnowledge className="w-4 h-4" />}
          label="Product Knowledge"
          isActive={isKnowledge}
        />
      )}

      {isSuperAdmin && (
        <NavItem
          href={`/projects/${project.id}/settings`}
          icon={<IconSettings className="w-4 h-4" />}
          label="Project Settings"
          isActive={isProjectSettings}
        />
      )}

      <div className="my-2 border-t border-[rgba(38,37,30,0.1)]" />

      <NavItem
        href="/settings"
        icon={<IconSettings className="w-4 h-4" />}
        label="Settings"
        isActive={pathname === '/settings'}
      />

      {isSuperAdmin && (
        <>
          <NavItem
            href="/admin/users"
            icon={<IconUsers className="w-4 h-4" />}
            label="Users"
            isActive={pathname.startsWith('/admin/users')}
          />
          <NavItem
            href="/admin/roles"
            icon={<IconSettings className="w-4 h-4" />}
            label="Roles"
            isActive={pathname.startsWith('/admin/roles')}
          />
        </>
      )}
    </div>
  );
}

// ─── Project picker ────────────────────────────────────────────────────────────

function ProjectPicker({
  projects,
  activeProjectId,
  onSelect,
  onNew,
  isSuperAdmin,
}: {
  projects: Project[];
  activeProjectId: number | null;
  onSelect: (id: number) => void;
  onNew: () => void;
  isSuperAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const active = projects.find((p) => p.id === activeProjectId) ?? null;

  // Close on outside click — only register when open
  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {/* Trigger */}
      <button
        className={cn(
          'w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left',
          'border border-[rgba(38,37,30,0.1)] dark:border-[rgba(242,241,237,0.1)] bg-[#f7f7f4] dark:bg-[#3a352d]',
          'hover:border-[rgba(38,37,30,0.2)] dark:hover:border-[rgba(242,241,237,0.2)] transition-colors',
        )}
        onClick={() => setOpen((v) => !v)}
      >
        {active ? (
          <>
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: active.color }} />
            <span className="flex-1 truncate text-[#26251e] dark:text-[#f2f1ed] font-medium">{active.name}</span>
          </>
        ) : (
          <span className="flex-1 truncate text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)]">Select project…</span>
        )}
        <svg className={cn('w-3.5 h-3.5 text-[rgba(38,37,30,0.4)] shrink-0 transition-transform', open && 'rotate-180')} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 rounded-md border border-[rgba(38,37,30,0.1)] dark:border-[rgba(242,241,237,0.1)] bg-[#f7f7f4] dark:bg-[#3a352d] shadow-lg py-1 max-h-64 overflow-y-auto">
          {projects.length === 0 ? (
            <p className="text-xs text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)] px-3 py-2">No projects yet</p>
          ) : (
            projects.map((p) => (
              <button
                key={p.id}
                className={cn(
                  'w-full flex items-center gap-2 px-3 py-1.5 text-sm text-left',
                  activeProjectId === p.id
                    ? 'bg-[#ebeae5] dark:bg-[#26251e] text-[#26251e] dark:text-[#f2f1ed] font-medium'
                    : 'text-[rgba(38,37,30,0.55)] dark:text-[rgba(242,241,237,0.55)] hover:bg-[#ebeae5] dark:hover:bg-[#26251e] hover:text-[#26251e] dark:hover:text-[#f2f1ed]',
                )}
                onClick={() => { onSelect(p.id); setOpen(false); }}
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                <span className="flex-1 truncate">{p.name}</span>
                {activeProjectId === p.id && (
                  <svg className="w-3.5 h-3.5 text-[#f54e00] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </button>
            ))
          )}
          {isSuperAdmin && (
            <div className="border-t border-[rgba(38,37,30,0.1)] dark:border-[rgba(242,241,237,0.1)] mt-1 pt-1">
              <button
                className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-[rgba(38,37,30,0.55)] dark:text-[rgba(242,241,237,0.55)] hover:bg-[#ebeae5] dark:hover:bg-[#26251e] hover:text-[#26251e] dark:hover:text-[#f2f1ed]"
                onClick={() => { onNew(); setOpen(false); }}
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                New project
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────

export default function Sidebar() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const {
    activeProjectId,
    setActiveProject,
    sidebarCollapsed,
    toggleSidebar,
    openModal,
    projectsVersion,
    currentUser,
    userReady,
    setCurrentProjectScopes,
  } = useAppStore();
  const router = useRouter();

  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;

  useEffect(() => {
    if (!userReady) return;
    projectsApi.list().then((r) => setProjects(r.data));
  }, [projectsVersion, userReady]);

  useEffect(() => {
    if (!userReady || !activeProjectId) {
      setFolders([]);
      return;
    }
    foldersApi.getTree(activeProjectId).then((r) => setFolders(r.data));
  }, [activeProjectId, userReady]);

  useEffect(() => {
    if (!userReady || !activeProjectId || !currentUser) {
      setCurrentProjectScopes([]);
      return;
    }
    if (isSuperAdmin) {
      // Super admin bypasses scope checks — no need to fetch
      setCurrentProjectScopes([]);
      return;
    }
    usersApi.getMyProjectRoles(activeProjectId)
      .then((r) => {
        const scopes = [...new Set(r.data.flatMap((role) => role.scopes))];
        setCurrentProjectScopes(scopes);
      })
      .catch(() => setCurrentProjectScopes([]));
  }, [activeProjectId, currentUser, isSuperAdmin, userReady, setCurrentProjectScopes]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  if (sidebarCollapsed) {
    return (
      <div className="w-12 border-r border-[rgba(38,37,30,0.1)] dark:border-[rgba(242,241,237,0.1)] bg-[#f2f1ed] dark:bg-[#26251e] flex flex-col items-center py-3 gap-4">
        <Button variant="ghost" size="icon-sm" className="text-[rgba(38,37,30,0.55)] dark:text-[rgba(242,241,237,0.55)] hover:text-[#26251e] dark:hover:text-[#f2f1ed]" onClick={toggleSidebar}>
          <Menu className="size-5" />
        </Button>
        {activeProject && (
          <>
            <div className="w-px h-4 bg-[rgba(38,37,30,0.1)]" />
            <Link href={`/projects/${activeProject.id}`} title="Dashboard">
              <IconDashboard className="w-5 h-5 text-[rgba(38,37,30,0.55)] hover:text-[#f54e00]" />
            </Link>
            <Link href={`/projects/${activeProject.id}/test-cases`} title="Test Cases">
              <IconTestCases className="w-5 h-5 text-[rgba(38,37,30,0.55)] hover:text-[#f54e00]" />
            </Link>
            <Link href={`/projects/${activeProject.id}/test-runs`} title="Test Runs">
              <IconTestRuns className="w-5 h-5 text-[rgba(38,37,30,0.55)] hover:text-[#f54e00]" />
            </Link>
            <IconReport className="w-5 h-5 text-[rgba(38,37,30,0.25)]" />
            <Link href={`/projects/${activeProject.id}/embedded-scenarios`} title="Embedded Scenarios">
              <IconEmbedded className="w-5 h-5 text-[rgba(38,37,30,0.55)] hover:text-[#f54e00]" />
            </Link>
            <Link href={`/projects/${activeProject.id}/knowledge`} title="Product Knowledge">
              <IconKnowledge className="w-5 h-5 text-[rgba(38,37,30,0.55)] hover:text-[#f54e00]" />
            </Link>
            <div className="mt-auto">
              <Link href="/settings" title="Settings">
                <IconSettings className="w-5 h-5 text-[rgba(38,37,30,0.55)] hover:text-[#f54e00]" />
              </Link>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <aside className="w-64 border-r border-[rgba(38,37,30,0.1)] dark:border-[rgba(242,241,237,0.1)] bg-[#f2f1ed] dark:bg-[#26251e] flex flex-col shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[rgba(38,37,30,0.1)] dark:border-[rgba(242,241,237,0.1)]">
        <Link href="/" className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt=""
            className="w-7 h-7 rounded-md object-cover"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
          />
          <span className="text-lg font-bold text-[#26251e] dark:text-[#f2f1ed]">Testsaurus</span>
        </Link>
        <Button variant="ghost" size="icon-sm" className="text-[rgba(38,37,30,0.55)] dark:text-[rgba(242,241,237,0.55)] hover:text-[#26251e] dark:hover:text-[#f2f1ed]" onClick={toggleSidebar}>
          <PanelLeftClose className="size-4" />
        </Button>
      </div>

      {/* Project picker */}
      <div className="p-2 border-b border-[rgba(38,37,30,0.1)] dark:border-[rgba(242,241,237,0.1)]">
        <ProjectPicker
          projects={projects}
          activeProjectId={activeProjectId}
          onSelect={(id) => { setActiveProject(id); router.push(`/projects/${id}`); }}
          onNew={() => openModal('create-project')}
          isSuperAdmin={isSuperAdmin}
        />
      </div>

      {/* Project navigation */}
      <div className="flex-1 overflow-y-auto p-2">
        {activeProject ? (
          <>
            <div className="px-2 py-1 mb-2">
              <span className="text-xs font-semibold text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)] uppercase tracking-wider truncate block">
                {activeProject.name}
              </span>
            </div>
            <ProjectNav project={activeProject} folders={folders} isSuperAdmin={isSuperAdmin} />
          </>
        ) : (
          <p className="text-xs text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)] px-2 py-3 text-center">
            Select a project to get started
          </p>
        )}
      </div>
      <div className="px-4 py-2 border-t border-[rgba(38,37,30,0.1)] dark:border-[rgba(242,241,237,0.1)]">
        <p className="text-[11px] text-[rgba(38,37,30,0.4)] dark:text-[rgba(242,241,237,0.4)] flex items-center gap-2">
          <span>Testsaurus v{testsaurusVersion}</span>
          <span aria-hidden="true">|</span>
          <a
            href="https://forms.gle/k6gr8TnLHPu2L7UbA"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#f54e00] underline underline-offset-2"
          >
            Feedback
          </a>
        </p>
      </div>
    </aside>
  );
}
