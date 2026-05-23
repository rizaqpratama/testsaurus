import dynamic from 'next/dynamic';

const DashboardPage = dynamic(
  () => import('@/features/dashboard/components/DashboardPage'),
  { ssr: false },
);

export default function DashboardRoute() {
  return <DashboardPage />;
}