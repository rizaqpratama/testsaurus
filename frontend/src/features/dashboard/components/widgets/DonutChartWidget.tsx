'use client';

import dynamic from 'next/dynamic';
import type { DonutChartData } from '../../types';
import type { WidgetProps } from '../../widgetRegistry';

const Chart = dynamic(() => import('react-apexcharts'), { ssr: false });

export default function DonutChartWidget({ data }: WidgetProps) {
  const chartData = data as DonutChartData;
  if (!chartData?.segments?.length) return null;

  const labels = chartData.segments.map((s) => s.label);
  const values = chartData.segments.map((s) => s.value);

  const options: ApexCharts.ApexOptions = {
    chart: { type: 'donut' },
    labels,
    legend: { position: 'bottom' },
    dataLabels: { enabled: true },
    plotOptions: {
      pie: {
        donut: {
          size: '60%',
        },
      },
    },
    tooltip: { enabled: true },
  };

  return (
    <div className="h-full w-full">
      <Chart options={options} series={values} type="donut" height="100%" />
    </div>
  );
}