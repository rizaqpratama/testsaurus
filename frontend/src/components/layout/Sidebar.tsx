'use client';

import { useState, useEffect, useId, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FolderOpen, Gauge, LayoutDashboard, Menu, PanelLeftClose, ScanSearch, Trash2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useAppStore } from '@/store';
import { projectsApi } from '@/lib/api/projects';
import { usersApi } from '@/lib/api/users';
import { useHasScope } from '@/lib/useProjectScope';
import { Scope } from '@/lib/scopes';
import type { Project } from '@/types';
import { allowAppNavigation } from '@/lib/navigation-guard';
import { cn } from '@/lib/cn';
import pkg from '../../../../package.json';
const testsaurusVersion = pkg.version;

// ─── Icons ────────────────────────────────────────────────────────────────────

function IconDashboard({ className }: { className?: string }) {
  return <LayoutDashboard className={className} />;
}

function IconProjects({ className }: { className?: string }) {
  return <FolderOpen className={className} />;
}

function IconDashboardMetrics({ className }: { className?: string }) {
  return <Gauge className={className} />;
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

function IconFileText({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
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

// ─── Nav item ─────────────────────────────────────────────────────────────────

export function NavItem({
  href,
  icon,
  label,
  isActive,
  disabled,
  badge,
  children,
  defaultExpanded = true,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  isActive?: boolean;
  disabled?: boolean;
  badge?: string;
  children?: React.ReactNode;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const childId = useId();
  const hasChildren = !!children;

  return (
    <div>
      <div
        className={cn(
          'flex items-center gap-2 px-2 py-1.5 rounded-md text-sm group',
          isActive
            ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
            : disabled
            ? 'text-[var(--muted-foreground)] cursor-default'
            : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer',
        )}
      >
        <span className={cn('shrink-0', isActive ? 'text-[var(--accent)]' : disabled ? 'text-[var(--muted-foreground)]' : 'text-[var(--muted-foreground)]')}>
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
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--muted)] text-[var(--muted-foreground)] font-medium shrink-0">
            {badge}
          </span>
        )}
        {hasChildren && (
          <button
            type="button"
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${label} options`}
            aria-expanded={expanded}
            aria-controls={childId}
            onClick={() => setExpanded((v) => !v)}
            className="shrink-0 rounded-sm p-1 text-[var(--muted-foreground)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <IconChevron className={cn('size-3 transition-transform', expanded && 'rotate-90')} />
          </button>
        )}
      </div>
      {hasChildren && (
        <div id={childId} hidden={!expanded} className="mt-0.5">
          {children}
        </div>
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

function NavSectionLabel({ label }: { label: string }) {
  return (
    <p className="px-2 pt-3 pb-1 text-[11px] font-medium tracking-[0.02em] text-[var(--muted-foreground)]">
      {label}
    </p>
  );
}

function ProjectNav({ project, isSuperAdmin }: {
  project: Project;
  isSuperAdmin: boolean;
}) {
  const pathname = usePathname();
  const { openModal } = useAppStore();
  const canWriteTestCases = useHasScope(Scope.WRITE_TEST_CASES);
  const isOverview = pathname === `/projects/${project.id}`;
  const isDashboard = pathname === `/projects/${project.id}/dashboard` || pathname.startsWith(`/projects/${project.id}/dashboard/`);
  const isProjects = pathname === '/projects';
  const isTestCases = pathname.includes('/test-cases');
  const isTestRuns = pathname.includes('/test-runs');
  const isEmbedded = pathname.includes('/embedded-scenarios');
  const isTrash = pathname.includes('/trash');
  const isGenProfiles = pathname.includes('/generation-profiles');
  const isKnowledge = pathname.includes('/knowledge');
  const isMembers = pathname.includes('/members');
  const isProjectSettings = pathname.includes(`/projects/${project.id}/settings`);

  return (
    <div className="space-y-0.5">
      <NavSectionLabel label="Workspace" />
      <NavItem
        href={`/projects/${project.id}`}
        icon={<IconDashboard className="w-4 h-4" />}
        label="Overview"
        isActive={isOverview}
      />
      <NavItem
        href="/projects"
        icon={<IconProjects className="w-4 h-4" />}
        label="Projects"
        isActive={isProjects}
      />
      <NavItem
        key={`dashboard-${project.id}`}
        href={`/projects/${project.id}/dashboard`}
        icon={<IconDashboardMetrics className="w-4 h-4" />}
        label="Dashboard"
        isActive={isDashboard}
      />
      <NavItem
        href={`/projects/${project.id}/review-anomaly/stale`}
        icon={<ScanSearch className="size-4" aria-hidden="true" />}
        label="Review Anomaly"
        isActive={pathname.includes(`/projects/${project.id}/review-anomaly`)}
      />

      <NavSectionLabel label="Test Design" />
      <NavItem
        href={`/projects/${project.id}/test-cases`}
        icon={<IconTestCases className="w-4 h-4" />}
        label="Test Cases"
        isActive={isTestCases}
      />

      <NavItem
        href={`/projects/${project.id}/embedded-scenarios`}
        icon={<IconEmbedded className="w-4 h-4" />}
        label="Embedded Scenarios"
        isActive={isEmbedded}
      />
      <NavItem
        href={`/projects/${project.id}/trash`}
        icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
        label="Trash"
        isActive={isTrash}
      />

      <NavSectionLabel label="Execution" />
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

      <NavSectionLabel label="Knowledge & AI" />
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

      <NavSectionLabel label="Team & Access" />
      <NavItem
        href={`/projects/${project.id}/members`}
        icon={<IconUsers className="w-4 h-4" />}
        label="Members"
        isActive={isMembers}
      />

      {isSuperAdmin && (
        <NavItem
          href={`/projects/${project.id}/settings`}
          icon={<IconSettings className="w-4 h-4" />}
          label="Project Settings"
          isActive={isProjectSettings}
        />
      )}

      {isSuperAdmin && (
        <>
          <NavSectionLabel label="Administration" />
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
          <NavItem
            href="/admin/prompts"
            icon={<IconFileText className="w-4 h-4" />}
            label="Prompts"
            isActive={pathname.startsWith('/admin/prompts')}
          />
          <NavItem
            href="/admin/llm-models"
            icon={(
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1M5.6 18.4l2.1-2.1m8.6-8.6l2.1-2.1" />
              </svg>
            )}
            label="LLM cards"
            isActive={pathname.startsWith('/admin/llm-models')}
          />
          <NavItem
            href="/reference"
            icon={<IconFileText className="w-4 h-4" />}
            label="API Docs"
            isActive={pathname.startsWith('/reference')}
          />
          <NavItem
            href="/admin/schedules"
            icon={(
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )}
            label="Schedules"
            isActive={pathname.startsWith('/admin/schedules')}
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
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const active = projects.find((p) => p.id === activeProjectId) ?? null;

  const filtered = projects.filter((p) =>
    p.name.toLowerCase().includes(query.toLowerCase()),
  );

  // Close on outside click — only register when open
  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Auto-focus search input when dropdown opens
  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {/* Trigger */}
      <button
        className={cn(
          'w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left',
          'border border-[var(--border)] bg-[var(--popover)]',
          'hover:border-[var(--border-medium)] transition-colors',
        )}
        onClick={() => setOpen((v) => !v)}
      >
        {active ? (
          <>
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: active.color }} />
            <span className="flex-1 truncate text-[var(--foreground)] font-medium">{active.name}</span>
          </>
        ) : (
          <span className="flex-1 truncate text-[var(--muted-foreground)]">Select project…</span>
        )}
        <svg className={cn('w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0 transition-transform', open && 'rotate-180')} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 rounded-md border border-[var(--border)] bg-[var(--popover)] py-1 max-h-72 overflow-y-auto">
          {/* Search input */}
          <div className="px-2 py-1.5 sticky top-0 bg-[var(--popover)]">
            <div className="relative">
              <svg className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--muted-foreground)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search projects…"
                className="w-full rounded-md border border-[var(--border)] bg-[var(--card)] pl-8 pr-2 py-1.5 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[var(--ring)]/20"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setOpen(false);
                  }
                }}
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <p className="text-[13px] text-[var(--muted-foreground)] px-3 py-2">
              {projects.length === 0 ? 'No projects yet' : 'No projects match'}
            </p>
          ) : (
            filtered.map((p) => (
              <button
                key={p.id}
                className={cn(
                  'w-full flex items-center gap-2 px-3 py-1.5 text-sm text-left',
                  activeProjectId === p.id
                    ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                    : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]',
                )}
                onClick={() => { onSelect(p.id); setOpen(false); setQuery(''); }}
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                <span className="flex-1 truncate">{p.name}</span>
                {activeProjectId === p.id && (
                  <svg className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </button>
            ))
          )}
          {isSuperAdmin && (
            <div className="border-t border-[var(--border)] mt-1 pt-1 sticky bottom-0 bg-[var(--popover)]">
              <button
                className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                onClick={() => { onNew(); setOpen(false); setQuery(''); }}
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
  const pathname = usePathname();

  const isSuperAdmin = currentUser?.isSuperAdmin ?? false;

  useEffect(() => {
    if (!userReady) return;
    projectsApi.list().then((r) => setProjects(r.data));
  }, [projectsVersion, userReady]);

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
      <div className="w-12 border-r border-[var(--border)] bg-[var(--sidebar)] flex flex-col items-center py-3 gap-4">
        <Button variant="ghost" size="icon-sm" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]" onClick={toggleSidebar}>
          <Menu className="size-5" />
        </Button>
        {activeProject && (
          <>
            <div className="w-px h-4 bg-[var(--border)]" />
            <Link href={`/projects/${activeProject.id}`} title="Overview" aria-label="Overview">
              <IconDashboard className="w-5 h-5 text-[var(--muted-foreground)] hover:text-[var(--accent)]" />
            </Link>
            <Link href={`/projects/${activeProject.id}/dashboard`} title="Dashboard" aria-label="Dashboard">
              <IconDashboardMetrics className="size-5 text-[var(--muted-foreground)] hover:text-[var(--accent)]" />
            </Link>
            <Link href={`/projects/${activeProject.id}/review-anomaly/stale`} title="Review Anomaly" aria-label="Review Anomaly">
              <ScanSearch className="size-5 text-[var(--muted-foreground)] hover:text-[var(--accent)]" aria-hidden="true" />
            </Link>
            <Link href={`/projects/${activeProject.id}/test-cases`} title="Test Cases">
              <IconTestCases className="w-5 h-5 text-[var(--muted-foreground)] hover:text-[var(--accent)]" />
            </Link>
            <Link href={`/projects/${activeProject.id}/test-runs`} title="Test Runs">
              <IconTestRuns className="w-5 h-5 text-[var(--muted-foreground)] hover:text-[var(--accent)]" />
            </Link>
            <IconReport className="w-5 h-5 text-[rgba(38,37,30,0.25)]" />
            <Link href={`/projects/${activeProject.id}/embedded-scenarios`} title="Embedded Scenarios">
              <IconEmbedded className="w-5 h-5 text-[var(--muted-foreground)] hover:text-[var(--accent)]" />
            </Link>
            <Link href={`/projects/${activeProject.id}/knowledge`} title="Product Knowledge">
              <IconKnowledge className="w-5 h-5 text-[var(--muted-foreground)] hover:text-[var(--accent)]" />
            </Link>
            <div className="mt-auto">
              <Link href="/settings" title="Settings">
                <IconSettings className="w-5 h-5 text-[var(--muted-foreground)] hover:text-[var(--accent)]" />
              </Link>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <aside className="w-64 border-r border-[var(--border)] bg-[var(--sidebar)] flex flex-col shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
        <Link href="/" className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt=""
            className="w-7 h-7 rounded-md object-cover"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
          />
          <span className="text-lg font-semibold text-[var(--foreground)]">Testsaurus</span>
        </Link>
        <Button variant="ghost" size="icon-sm" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]" onClick={toggleSidebar}>
          <PanelLeftClose className="size-4" />
        </Button>
      </div>

      {/* Project picker */}
      <div className="p-2 border-b border-[var(--border)]">
        <ProjectPicker
          projects={projects}
          activeProjectId={activeProjectId}
          onSelect={(id) => { if (allowAppNavigation(`/projects/${id}`)) { setActiveProject(id); router.push(`/projects/${id}`); } }}
          onNew={() => openModal('create-project')}
          isSuperAdmin={isSuperAdmin}
        />
      </div>

      {/* Project navigation */}
      <div className="flex-1 overflow-y-auto p-2">
        {activeProject ? (
          <>
            <div className="px-2 py-1 mb-2">
              <span className="text-[13px] font-semibold text-[var(--ink)] truncate block">
                {activeProject.name}
              </span>
            </div>
            <ProjectNav project={activeProject} isSuperAdmin={isSuperAdmin} />
          </>
        ) : (
          <p className="text-xs text-[var(--muted-foreground)] px-2 py-3 text-center">
            Select a project to get started
          </p>
        )}
      </div>
      <div className="px-4 py-2 border-t border-[var(--border)]">
        <p className="text-[11px] text-[var(--muted-foreground)] flex items-center gap-2">
          <span>Testsaurus v{testsaurusVersion}</span>
          <span aria-hidden="true">|</span>
          <a
            href="https://forms.gle/k6gr8TnLHPu2L7UbA"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[var(--accent)] underline underline-offset-2"
          >
            Feedback
          </a>
        </p>
      </div>
    </aside>
  );
}
