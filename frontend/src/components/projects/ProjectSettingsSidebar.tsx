'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { cn } from '@/lib/cn';

const NAV_ITEMS = [
  {
    href: '/projects/[projectId]/settings/general',
    label: 'General',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.388.461.631.932.631h.381c.632 0 1.046-.348 1.072-.632l.127-.031c.095-.046.216-.091.342-.124l.08.041c.095.046.213.082.342.124l.08-.041c.095-.046.216-.091.342-.124l.127.031c.026.284.44.632 1.072.632h.381c.471 0 .869-.251.932-.631l.213-1.281c.09-.543.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.388.461.631.932.631h.381c.632 0 1.046-.348 1.072-.632l.127-.031c.095-.046.216-.091.342-.124l.08.041c.095.046.213.082.342.124l.08-.041c.095-.046.216-.091.342-.124l.127.031c.026.284.44.632 1.072.632h.381c.471 0 .869-.251.932-.631l.213-1.281c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.388.461.631.932.631h.381c.632 0 1.046-.348 1.072-.632l.127-.031c.095-.046.216-.091.342-.124l.08.041c.095.046.213.082.342.124l.08-.041c.095-.046.216-.091.342-.124l.127.031c.026.284.44.632 1.072.632h.381c.471 0 .869-.251.932-.631l.213-1.281c.09-.543.56-.94 1.11-.94h2.594c.55 0 1.02.398 1.11.94l.213 1.281c.063.388.461.631.932.631h.381v-.007Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
      </svg>
    ),
  },
  {
    href: '/projects/[projectId]/settings/members',
    label: 'Members',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
      </svg>
    ),
  },
  {
    href: '/projects/[projectId]/settings/backup',
    label: 'Backup & Restore',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c-1.071 1.614-3.16 2.625-5.25 2.625s-4.179-1.011-5.25-2.625C8.082 8.832 5.812 10.5 3.979 12.75c-1.833 2.25-1.979 5.355 0 7.575 1.833 2.25 4.103 2.766 5.625 1.833.613-.315 1.674-.682 2.625-.682s2.012.367 2.625.682c1.522.933 3.793.417 5.625-1.833 1.979-2.22 1.833-5.325 0-7.575Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 12.75 18 15m0 0-2.25 2.25M18 15l-2.25-2.25M15.75 12l-3-3m3 3-3 3" />
      </svg>
    ),
  },
];

export default function ProjectSettingsSidebar({ projectId }: { projectId: number }) {
  const pathname = usePathname();

  return (
    <nav className="space-y-1">
      {NAV_ITEMS.map(({ href, label, icon }) => {
        const resolvedHref = href.replace('[projectId]', String(projectId));
        return (
          <Link
            key={href}
            href={resolvedHref}
            className={cn(
              'flex items-center gap-2 rounded-[var(--rounded-md)] px-3 py-2 text-[var(--nav-link-size)] font-medium transition-colors',
              pathname === resolvedHref
                ? 'border border-[var(--hairline)] bg-[var(--primary)]/10 text-[var(--primary)]'
                : 'border border-transparent text-[var(--body)] hover:border-[var(--hairline-soft)] hover:bg-[var(--canvas-soft)] hover:text-[var(--ink)]',
            )}
          >
            {icon}
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
