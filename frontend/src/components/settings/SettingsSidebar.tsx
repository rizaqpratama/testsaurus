'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { cn } from '@/lib/cn';

const NAV_ITEMS = [
  {
    href: '/settings/profile',
    label: 'Profile',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
      </svg>
    ),
  },
  {
    href: '/settings/appearance',
    label: 'Appearance',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.53 16.122a3 3 0 0 0-5.68 1.448c.876.158 1.838-.308 2.303-1.124.465-.815.43-1.94-.103-2.69m5.31-.465c.465-.815.43-1.94-.103-2.69.465-.816 1.427-1.282 2.303-1.124m-5.31 1.448a3 3 0 0 0 5.68 1.448m5.31-1.448a3 3 0 0 0-5.68-1.448M12 3a6 6 0 0 0-9 0 6 6 0 0 0 9 0Z" />
      </svg>
    ),
  },
  {
    href: '/settings/integrations',
    label: 'Integrations',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
      </svg>
    ),
  },
  {
    href: '/settings/api-keys',
    label: 'API Keys',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1 1 21.75 8.25Z" />
      </svg>
    ),
  },
];

export default function SettingsSidebar() {
  const pathname = usePathname();

  return (
    <nav className="space-y-1">
      {NAV_ITEMS.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          className={cn(
            'flex items-center gap-2 rounded-[var(--rounded-md)] px-3 py-2 text-[var(--nav-link-size)] font-medium transition-colors',
            pathname === href
              ? 'border border-[var(--hairline)] bg-[var(--primary)]/10 text-[var(--primary)]'
              : 'border border-transparent text-[var(--body)] hover:border-[var(--hairline-soft)] hover:bg-[var(--canvas-soft)] hover:text-[var(--ink)]',
          )}
        >
          {icon}
          {label}
        </Link>
      ))}
    </nav>
  );
}
