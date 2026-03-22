'use client';

import { useAppStore } from '@/store';

export default function UserGate({ children }: { children: React.ReactNode }) {
  const userReady = useAppStore((s) => s.userReady);
  if (!userReady) return null;
  return <>{children}</>;
}
