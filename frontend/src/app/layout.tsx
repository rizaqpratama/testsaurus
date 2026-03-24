import type { Metadata } from 'next';
import './globals.css';
import Sidebar from '@/components/layout/Sidebar';
import TopBar from '@/components/layout/TopBar';
import { Suspense } from 'react';
import GlobalModals from './GlobalModals';
import AiAssistantPanelLoader from '@/components/ai/AiAssistantPanelLoader';
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";
import { auth0 } from '@/lib/auth0';
import UserProvider from '@/components/providers/UserProvider';
import UserGate from '@/components/providers/UserGate';

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: 'Testsaurus',
  description: 'Test case management',
  icons: {
    icon: '/icon.svg',
    apple: '/logo.png',
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth0.getSession();
  const user = session?.user;

  return (
    <html lang="en" className={cn("font-sans", geist.variable)}>
      <head>
        {/* Apply saved dark mode before first paint to avoid flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem('theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}})()`,
          }}
        />
      </head>
      <body>
        {user && (
          <UserProvider
            sub={user.sub}
            email={user.email ?? ''}
            name={user.name ?? user.email ?? ''}
            picture={user.picture}
          />
        )}
        <div className="flex h-screen overflow-hidden">
          <Sidebar />
          <div className="flex flex-col flex-1 min-w-0">
            <Suspense>
              <TopBar />
            </Suspense>
            <main className="flex-1 overflow-y-auto">
              {user ? <UserGate>{children}</UserGate> : children}
            </main>
          </div>
        </div>
        <GlobalModals />
        {user && <AiAssistantPanelLoader />}
      </body>
    </html>
  );
}
