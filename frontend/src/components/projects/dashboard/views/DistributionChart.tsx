'use client';
import { useEffect, useRef, useState } from 'react';
import { chartLabel, type ChartLabelMode } from './chart-labels';

export interface DistributionSegment { key: string; label: string; count: number; color: string }

/** Values live on the card surface, with connectors that remain clear for tiny slices. */
export default function DistributionChart({ segments, donut, labelMode, ariaLabel, centerLabel = 'total', centerValue }: {
  segments: DistributionSegment[];
  donut: boolean;
  labelMode: ChartLabelMode;
  ariaLabel: string;
  centerLabel?: string;
  /** Replaces the center total. The report donut uses this for the pass rate. */
  centerValue?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 400, height: 200 });
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const { width, height } = element.getBoundingClientRect();
      if (width > 0 && height > 0) setSize((previous) => previous.width === width && previous.height === height ? previous : { width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const { width, height } = size;
  const total = segments.reduce((sum, item) => sum + item.count, 0);
  const cx = width / 2, cy = height / 2;
  const radius = Math.max(8, Math.min(height / 2 - 16, (width - (labelMode === 'none' ? 32 : 156)) / 2, 105));
  let offset = 0;
  const arcs = segments.filter((item) => item.count > 0).map((item) => {
    const fraction = item.count / total;
    const start = offset * Math.PI * 2 - Math.PI / 2;
    offset += fraction;
    const end = offset * Math.PI * 2 - Math.PI / 2;
    const angle = (start + end) / 2;
    return { ...item, fraction, start, end, angle, side: Math.cos(angle) >= 0 ? 1 : -1, y: cy + Math.sin(angle) * (radius + 12) };
  });
  const labelY = new Map<string, number>();
  for (const side of [-1, 1]) {
    const items = arcs.filter((item) => item.side === side).sort((a, b) => a.y - b.y);
    const gap = Math.min(30, (height - 24) / Math.max(1, items.length));
    const positions: number[] = [];
    items.forEach((item, index) => positions.push(Math.max(12 + index * gap, item.y, index ? positions[index - 1] + gap : 12)));
    for (let i = positions.length - 1; i >= 0; i--) positions[i] = Math.min(positions[i], height - 12 - (positions.length - 1 - i) * gap);
    items.forEach((item, index) => labelY.set(item.key, positions[index]));
  }
  return <svg ref={ref} viewBox={`0 0 ${width} ${height}`} className="min-h-[150px] w-full flex-1" role="img" aria-label={ariaLabel}>
    {arcs.map((arc) => {
      const point = (angle: number, r: number) => `${cx + Math.cos(angle) * r},${cy + Math.sin(angle) * r}`;
      const title = `${arc.label}: ${arc.count.toLocaleString()} (${chartLabel(arc.count, total, 'percentage')})`;
      return <g key={arc.key}><title>{title}</title>
        {donut ? <circle cx={cx} cy={cy} r={radius * 0.78} fill="none" stroke={arc.color} strokeWidth={radius * 0.36} pathLength="1" strokeDasharray={`${arc.fraction} ${1 - arc.fraction}`} strokeDashoffset={-(arc.start + Math.PI / 2) / (Math.PI * 2)} transform={`rotate(-90 ${cx} ${cy})`} /> : arc.fraction === 1 ? <circle cx={cx} cy={cy} r={radius} fill={arc.color} /> : <path d={`M ${cx},${cy} L ${point(arc.start, radius)} A ${radius},${radius} 0 ${arc.fraction > 0.5 ? 1 : 0} 1 ${point(arc.end, radius)} Z`} fill={arc.color} stroke="var(--surface-card)" strokeWidth="1.5" />}
      </g>;
    })}
    {donut && <g fill="var(--foreground)" textAnchor="middle" aria-hidden="true"><text x={cx} y={cy} fontSize={Math.min(28, radius * 0.4)} dominantBaseline="middle" className="tabular-nums">{centerValue ?? total.toLocaleString()}</text><text x={cx} y={cy + 20} fontSize="11" fill="var(--muted-foreground)">{centerLabel}</text></g>}
    {labelMode !== 'none' && arcs.map((arc) => {
      const y = labelY.get(arc.key)!;
      const startX = cx + Math.cos(arc.angle) * radius;
      const startY = cy + Math.sin(arc.angle) * radius;
      const elbowX = cx + arc.side * (radius + 12);
      const text = chartLabel(arc.count, total, labelMode);
      const boxWidth = Math.max(44, text.length * 8 + 14);
      const boxX = arc.side > 0 ? Math.min(width - boxWidth - 4, cx + radius + 28) : Math.max(4, cx - radius - 28 - boxWidth);
      const lineEnd = arc.side > 0 ? boxX - 4 : boxX + boxWidth + 4;
      return <g key={arc.key} aria-hidden="true" data-chart-callout={arc.key}>
        <path d={`M ${startX} ${startY} L ${elbowX} ${y} L ${lineEnd} ${y}`} fill="none" stroke={arc.color} strokeWidth="1.5" />
        <circle cx={startX} cy={startY} r="2.5" fill={arc.color} stroke="var(--surface-card)" />
        <rect x={boxX} y={y - 12} width={boxWidth} height="24" rx="6" fill="var(--surface-card)" stroke="var(--border)" />
        <text x={boxX + boxWidth / 2} y={y} dominantBaseline="middle" textAnchor="middle" fill="var(--foreground)" fontSize="13" fontWeight="600" className="tabular-nums">{text}</text>
      </g>;
    })}
  </svg>;
}
