import { DashboardSidebarProvider } from '@/components/projects/dashboard/DashboardSidebarProvider';
import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import Sidebar from '@/components/layout/Sidebar';
import TopBar from '@/components/layout/TopBar';
import TabBar from '@/components/layout/TabBar';
import ContentArea from '@/components/layout/ContentArea';
import { Suspense } from 'react';
import GlobalModals from './GlobalModals';
import AiAssistantPanelLoader from '@/components/ai/AiAssistantPanelLoader';
import { auth0 } from '@/lib/auth0';
import UserProvider from '@/components/providers/UserProvider';
import UserGate from '@/components/providers/UserGate';

export const metadata: Metadata = {
  title: 'Testsaurus',
  description: 'Test case management',
  icons: {
    icon: '/icon.svg',
    apple: '/logo.png',
  },
};

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

// Variable cut on purpose. Pinning weight: ['400', '500', '600'] makes Google
// return a static file per weight and unicode range, and Turbopack in Next 16.3
// then fails to resolve those files ("next/font/google queries have exactly one entry").
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth0.getSession();
  const user = session?.user;
  let accessToken: string | undefined;
  if (user) {
    try {
      const result = await auth0.getAccessToken({ audience: process.env.AUTH0_AUDIENCE });
      accessToken = result.token;
    } catch {
      // Stale session — force logout so the user gets a fresh token with the correct audience
      const { redirect } = await import('next/navigation');
      redirect('/auth/logout');
    }
  }

  return (
      <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} font-sans`} suppressHydrationWarning>
      <head>
        {/* Apply saved dark mode before first paint to avoid flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem('theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}})()`,
          }}
        />
      </head>
      <body>
        {user && accessToken && (
          <UserProvider
            accessToken={accessToken}
            email={user.email ?? ''}
            name={user.name ?? user.email ?? ''}
            picture={user.picture}
          />
        )}
        <DashboardSidebarProvider>
        <div className="flex h-screen overflow-hidden">
          <Sidebar />
          <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
            <Suspense>
              <TopBar />
            </Suspense>
            <Suspense fallback={null}>
              <TabBar />
            </Suspense>
            <ContentArea>
              {user ? <UserGate>{children}</UserGate> : children}
            </ContentArea>
          </div>
        </div>
        </DashboardSidebarProvider>
        <GlobalModals />
        {user && <AiAssistantPanelLoader />}
      </body>
    </html>
  );
}
