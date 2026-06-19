'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { cn } from '@/lib/cn';

function ProfileIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
      <circle cx="12" cy="8" r="3.5" />
      <path strokeLinecap="round" d="M5 19.5c1.7-2.5 4-3.75 7-3.75s5.3 1.25 7 3.75" />
    </svg>
  );
}

function AppearanceIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3.25a8.75 8.75 0 1 0 8.75 8.75c0-1.243-1.007-2.25-2.25-2.25H16a2.75 2.75 0 0 1-2.75-2.75V4.5A1.25 1.25 0 0 0 12 3.25Z" />
      <circle cx="7.75" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="10.25" cy="7.25" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function IntegrationsIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 14.5 14.5 9.5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M7.25 16.75a3.182 3.182 0 0 1 0-4.5l2-2a3.182 3.182 0 0 1 4.5 0" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.75 7.25a3.182 3.182 0 0 1 0 4.5l-2 2a3.182 3.182 0 0 1-4.5 0" />
    </svg>
  );
}

function ApiKeyIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
      <circle cx="8.5" cy="12" r="3.25" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M11.75 12h8m-2.5 0v2.25m-2.75-2.25v2.25" />
    </svg>
  );
}

const NAV_ITEMS = [
  {
    href: '/settings/profile',
    label: 'Profile',
    icon: <ProfileIcon />,
  },
  {
    href: '/settings/appearance',
    label: 'Appearance',
    icon: <AppearanceIcon />,
  },
  {
    href: '/settings/integrations',
    label: 'Integrations',
    icon: <IntegrationsIcon />,
  },
  {
    href: '/settings/llm-models',
    label: 'AI models',
    icon: (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1M5.6 18.4l2.1-2.1m8.6-8.6l2.1-2.1" />
      </svg>
    ),
  },
  {
    href: '/settings/api-keys',
    label: 'API Keys',
    icon: <ApiKeyIcon />,
  },
];

export default function SettingsSidebar() {
  const pathname = usePathname();

  return (
    <nav className="space-y-1.5">
      {NAV_ITEMS.map(({ href, label, icon }) => {
        const isActive = pathname === href;
        return (
          <Link
            key={href}
            href={href}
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
