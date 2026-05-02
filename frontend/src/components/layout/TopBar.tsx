'use client';

import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/store';
import { useUser } from '@auth0/nextjs-auth0/client';
import Link from 'next/link';
import { BookOpen, Search } from 'lucide-react';
import Button from '@/components/ui/Button';
import DarkModeToggle from '@/components/ui/DarkModeToggle';

function getInitials(name?: string | null, email?: string | null): string {
  if (name) {
    const parts = name.trim().split(/\s+/);
    return parts.length >= 2
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : parts[0].slice(0, 2).toUpperCase();
  }
  if (email) return email[0].toUpperCase();
  return 'U';
}

function UserMenu({ user }: { user: { name?: string | null; email?: string | null; picture?: string | null } }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full ring-2 ring-[var(--border)] transition-all hover:ring-[var(--accent)] focus:outline-none"
        aria-label="User menu"
      >
        {user.picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.picture} alt={user.name ?? 'User'} className="w-full h-full object-cover" />
        ) : (
          <span className="w-full h-full flex items-center justify-center bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold">
            {getInitials(user.name, user.email)}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-52 rounded-lg border border-[var(--border)] bg-[var(--popover)] py-1 shadow-lg">
          {/* User info header */}
          <div className="border-b border-[var(--border)] px-3 py-2">
            {user.name && <p className="truncate text-sm font-medium text-[var(--foreground)]">{user.name}</p>}
            {user.email && <p className="truncate text-xs text-[var(--muted-foreground)]">{user.email}</p>}
          </div>

          {/* Menu items */}
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-3 py-2 text-sm text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)]"
          >
            <svg className="h-4 w-4 text-[var(--muted-foreground)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Settings
          </Link>

          <div className="mt-1 border-t border-[var(--border)] pt-1">
            <a
              href="/auth/logout"
              className="flex items-center gap-2 px-3 py-2 text-sm text-[var(--destructive)] transition-colors hover:bg-[var(--destructive)]/10"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              Logout
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TopBar() {
  const { openModal } = useAppStore();
  const { user, isLoading } = useUser();

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        openModal('search');
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [openModal]);

  return (
    <header className="h-14 border-b border-[var(--border)] bg-[var(--background)] dark:bg-[var(--background)] flex items-center gap-4 px-4 shrink-0">
      <Button
        onClick={() => openModal('search')}
        variant="outline"
        size="sm"
        className="text-[var(--muted-foreground)]"
      >
        <Search className="size-3.5 shrink-0" />
        <span className="hidden sm:inline">Search</span>
        <kbd className="hidden sm:inline-flex items-center rounded border border-[var(--border)] bg-[var(--surface-100)] dark:bg-[var(--surface-300)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted-foreground)]">
          ⌘K
        </kbd>
      </Button>

      {/* User section — right side */}
      <div className="ml-auto flex items-center gap-3">
        <DarkModeToggle />
        <a
          href="/docs"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
          aria-label="Documentation"
        >
          <BookOpen className="size-4" />
          <span className="hidden sm:inline">Docs</span>
        </a>
        {isLoading ? (
          <div className="h-8 w-8 animate-pulse rounded-full bg-[var(--secondary)]" />
        ) : user ? (
          <UserMenu user={user} />
        ) : (
          <a
            href="/auth/login"
            className="text-sm font-medium text-[var(--accent)] hover:text-[var(--destructive)] px-3 py-1.5 rounded-md hover:bg-[var(--secondary)] transition-colors"
          >
            Login
          </a>
        )}
      </div>
    </header>
  );
}
