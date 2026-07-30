'use client';

import { useAppStore } from '@/store';

export default function UserGate({ children }: { children: React.ReactNode }) {
  const userReady = useAppStore((s) => s.userReady);
  const signupError = useAppStore((s) => s.signupError);
  if (!userReady) return null;
  if (signupError) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <p className="max-w-md text-sm text-muted-foreground">{signupError}</p>
      </div>
    );
  }
  return <>{children}</>;
}
