'use client';

import dynamic from 'next/dynamic';
import type { BarChartData } from '../../types';
import type { WidgetProps } from '../../widgetRegistry';

const Chart = dynamic(() => import('react-apexcharts'), { ssr: false });

export default function BarChartWidget({ data }: WidgetProps) {
  const chartData = data as BarChartData;
  if (!chartData?.categories?.length) return null;

  const categories = chartData.categories.map((c) => c.label);
  const values = chartData.categories.map((c) => c.value);

  const options: ApexCharts.ApexOptions = {
    chart: { type: 'bar' },
    xaxis: { categories },
    plotOptions: {
      bar: { horizontal: false },
    },
    dataLabels: { enabled: false },
    tooltip: { enabled: true },
  };

  return (
    <div className="h-full w-full">
      <Chart options={options} series={[{ data: values }]} type="bar" height="100%" />
    </div>
  );
}