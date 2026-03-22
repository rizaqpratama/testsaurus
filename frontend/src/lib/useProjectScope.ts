'use client';

import { useAppStore } from '@/store';
import { Scope } from './scopes';

export function useHasScope(scope: Scope): boolean {
  const isSuperAdmin = useAppStore((s) => s.currentUser?.isSuperAdmin ?? false);
  const scopes = useAppStore((s) => s.currentProjectScopes);
  return isSuperAdmin || scopes.includes(scope);
}
