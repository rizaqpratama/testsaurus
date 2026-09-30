'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { cn } from '@/lib/cn';

function GeneralIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
      <circle cx="12" cy="12" r="3.25" />
      <path strokeLinecap="round" d="M12 2.75v2.5m0 13.5v2.5m9.25-9.25h-2.5m-13.5 0h-2.5m15.042-6.542-1.768 1.768M7.726 16.274l-1.768 1.768m0-12.584 1.768 1.768m8.266 8.266 1.768 1.768" />
    </svg>
  );
}

function BackupIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M20.5 8.5V4.75h-3.75" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M20 12a8 8 0 1 1-2.34-5.66L20.5 8.5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8.5V12l2.5 2.5" />
    </svg>
  );
}

function PlansIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h10M4 18h7" />
      <circle cx="18" cy="12" r="2" />
      <circle cx="14" cy="18" r="2" />
    </svg>
  );
}

function JobPlansIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 6h12M6 12h8M6 18h5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M17 10v8m-3-3 3 3 3-3" />
    </svg>
  );
}

function ArchivalIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 7.5h14" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M7 7.5v10a1.5 1.5 0 0 0 1.5 1.5h7A1.5 1.5 0 0 0 17 17.5v-10" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 7.5V5.75A1.75 1.75 0 0 1 11.25 4h1.5A1.75 1.75 0 0 1 14.5 5.75V7.5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 11.25v4.5m4-4.5v4.5" />
    </svg>
  );
}

function ReportingIcon() {
  return <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 19.5V4.5m0 15h15M8 16v-4m4 4V8m4 8v-6" /></svg>;
}

function NotificationsIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 18.75a2.25 2.25 0 0 0 4.5 0" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 9.75a6.75 6.75 0 0 1 13.5 0v3.75l1.5 2.25h-16.5l1.5-2.25Z" />
    </svg>
  );
}

const NAV_ITEMS = [
  {
    href: '/projects/[projectId]/settings/general',
    label: 'General',
    icon: <GeneralIcon />,
  },
  {
    href: '/projects/[projectId]/settings/backup',
    label: 'Backup & Restore',
    icon: <BackupIcon />,
  },
  {
    href: '/projects/[projectId]/settings/archival',
    label: 'Archival',
    icon: <ArchivalIcon />,
  },
  {
    href: '/projects/[projectId]/settings/automation-reporting',
    label: 'Automation Reporting',
    icon: <ReportingIcon />,
  },
  {
    href: '/projects/[projectId]/settings/notifications',
    label: 'Notifications',
    icon: <NotificationsIcon />,
  },
  {
    href: '/projects/[projectId]/settings/plans-workflows',
    label: 'Plans and Workflows',
    icon: <PlansIcon />,
  },
  {
    href: '/projects/[projectId]/settings/job-plans',
    label: 'Job Plans',
    icon: <JobPlansIcon />,
  },
];

export default function ProjectSettingsSidebar({ projectId }: { projectId: number }) {
  const pathname = usePathname();

  return (
    <nav className="space-y-1.5">
      {NAV_ITEMS.map(({ href, label, icon }) => {
        const resolvedHref = href.replace('[projectId]', String(projectId));
        const isActive = pathname === resolvedHref;
        return (
          <Link
            key={href}
            href={resolvedHref}
            className={cn(
              'group flex items-center gap-3 rounded-[var(--rounded-md)] border px-3 py-2 text-[var(--nav-link-size)] font-medium transition-colors',
              isActive
                ? 'border-[var(--hairline)] bg-[var(--surface-strong)] text-[var(--ink)]'
                : 'border-transparent text-[var(--body)] hover:border-[var(--hairline-soft)] hover:bg-[var(--canvas-soft)] hover:text-[var(--ink)]',
            )}
          >
            <span
              className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-[var(--rounded-sm)] border transition-colors',
                isActive
                  ? 'border-[var(--hairline)] bg-[var(--surface-card)] text-[var(--ink)]'
                  : 'border-[var(--hairline-soft)] bg-[var(--canvas-soft)] text-[var(--muted)] group-hover:text-[var(--ink)]',
              )}
            >
              {icon}
            </span>
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
