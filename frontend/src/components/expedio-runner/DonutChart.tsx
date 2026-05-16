'use client';

import { useEffect, useRef, useState } from 'react';

interface DonutChartProps {
  passed: number;
  failed: number;
  notExecuted: number;
  total: number;
}

export default function DonutChart({ passed, failed, notExecuted, total }: DonutChartProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsReady(true), 50);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!chartRef.current || !isReady) return;

    async function init() {
      try {
        const mod = await import('apexcharts');
        if (!chartRef.current) return;

        const options = {
          series: total > 0 ? [passed, failed, notExecuted] : [1],
          chart: {
            height: 280,
            type: 'donut' as const,
            toolbar: { show: false },
            offsetY: 20,
            parentHeightOffset: 0,
          },
          stroke: { show: false },
          labels: total > 0 ? ['Passed', 'Failed', 'Not Executed'] : ['No Data'],
          colors: total > 0 ? ['#1f8a65', '#cf2d56', '#a09c92'] : ['#e6e5e0'],
          plotOptions: {
            pie: {
              donut: {
                size: '70%',
                labels: { show: false },
              },
            },
          },
          legend: {
            position: 'bottom' as const,
            offsetY: 8,
            itemMargin: { horizontal: 12, vertical: 4 },
            formatter: (seriesName: string, opts: { w: { globals: { series: number[] } }; seriesIndex: number }) => {
              const val = opts.w.globals.series[opts.seriesIndex];
              return `${seriesName}: ${val}`;
            },
          },
          dataLabels: {
            enabled: true,
            formatter: (val: number) => `${val.toFixed(1)}%`,
            style: { fontSize: '12px', fontWeight: 'bold', colors: ['#ffffff'] },
          },
        };

        const chart = new mod.default(chartRef.current, options);
        chart.render();

        return () => chart.destroy();
      } catch {
        // silently fail
      }
    }

    const cleanup = init();
    return () => {
      cleanup.then((fn) => fn?.());
    };
  }, [passed, failed, notExecuted, total, isReady]);

  return (
    <div className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Test Summary</h3>
        <span className="text-[var(--body-sm)] text-[var(--muted)]">Total: {total}</span>
      </div>
      <div ref={chartRef} className="min-h-[280px]" />
    </div>
  );
}