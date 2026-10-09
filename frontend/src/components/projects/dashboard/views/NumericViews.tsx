'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ChartLabelMode } from './chart-labels';
export function NumberValue({
  value,
  unit = '',
  onClick,
  actionLabel,
}: {
  value: number | null;
  unit?: string;
  onClick?: () => void;
  actionLabel?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 240, height: 100 });
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width > 0 && height > 0)
        setSize((previous) =>
          previous.width === width && previous.height === height
            ? previous
            : { width, height },
        );
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    update();
    return () => observer.disconnect();
  }, []);
  const label = value === null ? 'Unavailable' : `${value.toFixed(1)}${unit}`;
  const fontSize = Math.max(
    10,
    Math.floor(
      Math.min(
        96,
        (size.width - 8) / (label.length * 0.65),
        size.height * 0.7,
      ),
    ),
  );
  const textClass = 'max-w-full truncate font-normal tabular-nums';
  return (
    <div
      ref={ref}
      className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden"
    >
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-label={actionLabel ?? label}
          title={actionLabel}
          className={`${textClass} cursor-pointer rounded-sm hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]`}
          style={{ fontSize: value === null ? Math.min(24, fontSize) : fontSize, lineHeight: 1.1 }}
        >
          {label}
        </button>
      ) : (
        <p className={textClass} style={{ fontSize: value === null ? Math.min(24, fontSize) : fontSize, lineHeight: 1.1 }}>
          {label}
        </p>
      )}
    </div>
  );
}
export interface SeriesPoint {
  at: string;
  value: number | null;
  id?: number;
  label?: string;
  count?: number;
  percentage?: number | null;
}
export function NumericSeries({
  points,
  from,
  to,
  variant,
  onSelect,
  unit = '',
  domain,
  ariaLabel,
  labelMode = 'none',
}: {
  points: SeriesPoint[];
  from: string;
  to: string;
  variant: 'line' | 'bar';
  onSelect?: (id: number) => void;
  unit?: string;
  domain?: [number, number];
  ariaLabel?: string;
  labelMode?: ChartLabelMode;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [activePoint, setActivePoint] = useState<number | null>(null);
  const [size, setSize] = useState({ width: 800, height: 235 });
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const { width, height } = svg.getBoundingClientRect();
      if (width > 0 && height > 0)
        setSize((previous) =>
          previous.width === width && previous.height === height
            ? previous
            : { width, height },
        );
    };
    const observer = new ResizeObserver(update);
    observer.observe(svg);
    update();
    return () => observer.disconnect();
  }, []);
  const { width, height } = size;
  const left = 45;
  const right = Math.max(left + 1, width - 12);
  const top = labelMode === 'none' ? 16 : 36;
  const bottom = Math.max(top + 1, height - 34);
  const start = new Date(from).getTime(),
    duration = Math.max(1, new Date(to).getTime() - start);
  const x = (p: SeriesPoint) =>
    left + ((new Date(p.at).getTime() - start) / duration) * (right - left);
  const values = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const minimum = domain?.[0] ?? Math.min(0, ...values);
  const maximum = domain?.[1] ?? Math.max(1, ...values);
  const scale = Math.max(1, maximum - minimum);
  const ordinate = (value: number) =>
    bottom -
    ((Math.min(maximum, Math.max(minimum, value)) - minimum) / scale) *
      (bottom - top);
  const y = (p: SeriesPoint) => ordinate(p.value ?? 0);
  const baseline = ordinate(0);
  const total = points.reduce((sum, point) => sum + Math.max(0, point.value ?? 0), 0);
  const valueLabel = (point: SeriesPoint) => {
    if (labelMode === 'number') return (point.count ?? point.value ?? 0).toLocaleString(undefined, { maximumFractionDigits: 1 });
    const percentage = point.percentage !== undefined ? point.percentage : (unit === '%' ? point.value : total > 0 ? (point.value ?? 0) / total * 100 : null);
    return percentage === null ? '—' : `${percentage.toFixed(1)}%`;
  };
  const barWidth = Math.max(
    4,
    Math.min(14, (right - left) / Math.max(4, points.length * 2)),
  );
  const segments: SeriesPoint[][] = [];
  let segment: SeriesPoint[] = [];
  for (const point of points) {
    if (point.value === null) {
      if (segment.length) segments.push(segment);
      segment = [];
    } else segment.push(point);
  }
  if (segment.length) segments.push(segment);
  const plotted = points.filter((point) => point.value !== null);
  const labelBoxes: Array<{ x: number; y: number; width: number; height: number }> = [];
  const labels = plotted.map((point) => {
    const text = valueLabel(point);
    const boxWidth = text.length * 7.5 + 16;
    const box = { x: Math.max(left, Math.min(right - boxWidth, x(point) - boxWidth / 2)), y: Math.max(2, y(point) - 32), width: boxWidth, height: 24 };
    const overlaps = labelBoxes.some((other) => box.x < other.x + other.width + 8 && box.x + box.width + 8 > other.x && box.y < other.y + other.height + 4 && box.y + box.height + 4 > other.y);
    if (overlaps) return null;
    labelBoxes.push(box);
    return { ...box, text };
  });
  const active = activePoint === null ? null : plotted[activePoint];
  const tooltipWidth = Math.min(180, right - left);
  const tooltipX = active ? Math.max(left, Math.min(right - tooltipWidth, x(active) - tooltipWidth / 2)) : 0;
  const tooltipValue = active ? labelMode === 'none' ? `${active.value?.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit}` : valueLabel(active) : '';
  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      className="min-h-0 w-full flex-1"
      role="group"
      aria-label={ariaLabel ?? `${variant === 'line' ? 'Line' : 'Bar'} chart of saved ${unit === '%' ? 'calculation percentages' : 'values'}. Missing calculations have gaps.`}
    >
      <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="var(--border)" />
      {[minimum, (minimum + maximum) / 2, maximum].map((v) => (
        <g key={v}>
        <line x1={left} x2={right} y1={ordinate(v)} y2={ordinate(v)} stroke="var(--border)" strokeDasharray="3 5" />
        <text
          key={v}
          x="3"
          y={ordinate(v) + 5}
          fill="var(--muted-foreground)"
          fontSize="12"
        >
          {Number(v.toFixed(2))}
          {unit}
        </text>
        </g>
      ))}
      {variant === 'line' &&
        segments.map((s, i) => (
          <polyline
            key={i}
            points={s.map((p) => `${x(p)},${y(p)}`).join(' ')}
            fill="none"
            stroke="var(--chart-5)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      {plotted.map((p, i) => (
          <g
            key={`${p.at}-${p.id ?? i}`}
            role={p.id && onSelect ? 'button' : 'img'}
            tabIndex={0}
            className="outline-none"
            onMouseEnter={() => setActivePoint(i)}
            onMouseLeave={() => setActivePoint(null)}
            onFocus={() => setActivePoint(i)}
            onBlur={() => setActivePoint(null)}
            aria-label={p.label ?? `${p.at}: ${p.value}${unit}`}
            onClick={() => p.id && onSelect?.(p.id)}
            onKeyDown={(e) => {
              if (p.id && onSelect && ['Enter', ' '].includes(e.key)) {
                e.preventDefault();
                onSelect(p.id);
              }
            }}
          >
            <title>{p.label ?? `${p.at}: ${p.value}${unit}`}</title>
            <circle cx={x(p)} cy={y(p)} r="12" fill="transparent" />
            {activePoint === i && <circle cx={x(p)} cy={y(p)} r="8" fill="var(--surface-card)" stroke="var(--foreground)" strokeWidth="1.5" />}
            {variant === 'line' ? (
              <circle cx={x(p)} cy={y(p)} r="4" fill="var(--chart-5)" stroke="var(--surface-card)" strokeWidth="1.5" />
            ) : (
              <rect
                x={x(p) - barWidth / 2}
                y={Math.min(baseline, y(p))}
                width={barWidth}
                height={Math.max(1, Math.abs(baseline - y(p)))}
                fill="var(--chart-5)"
                rx="3"
              />
            )}
            {labelMode !== 'none' && labels[i] && activePoint !== i && <g aria-hidden="true" pointerEvents="none">
              <rect x={labels[i]!.x} y={labels[i]!.y} width={labels[i]!.width} height="24" rx="6" fill="var(--surface-card)" stroke="var(--border)" />
              <text x={labels[i]!.x + labels[i]!.width / 2} y={labels[i]!.y + 12} dominantBaseline="middle" textAnchor="middle" fontSize="13" fontWeight="600" fill="var(--foreground)" className="tabular-nums">{labels[i]!.text}</text>
            </g>}
          </g>
        ))}
      {active && <g pointerEvents="none" aria-hidden="true">
        <line x1={x(active)} x2={x(active)} y1={top} y2={bottom} stroke="var(--muted-foreground)" strokeDasharray="3 4" />
        <rect x={tooltipX} y="2" width={tooltipWidth} height="46" rx="8" fill="var(--surface-card)" stroke="var(--foreground)" />
        <text x={tooltipX + 10} y="20" fontSize="13" fontWeight="600" fill="var(--foreground)">{tooltipValue}</text>
        <text x={tooltipX + 10} y="37" fontSize="11" fill="var(--muted-foreground)">{active.at.slice(0, 10)} UTC</text>
      </g>}
      <text x={left} y={height - 8} fill="var(--muted-foreground)" fontSize="12">
        {from.slice(0, 10)}
      </text>
      {width >= 270 && (
        <text
          x={right}
          y={height - 8}
          textAnchor="end"
          fill="var(--muted-foreground)"
          fontSize="12"
        >
          {to.slice(0, 10)} (UTC)
        </text>
      )}
    </svg>
  );
}
export function DataTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: Array<{ key: string | number; cells: ReactNode[] }>;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            {headers.map((h) => (
              <th
                key={h}
                scope="col"
                className="sticky top-0 z-10 whitespace-nowrap border-b border-[var(--border)] bg-[var(--surface-card)] p-2 text-xs font-medium text-[var(--muted-foreground)]"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="hover:bg-[var(--muted)]/40">
              {row.cells.map((cell, i) => (
                <td
                  key={i}
                  className="border-b border-[var(--border)] p-2 align-top tabular-nums"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
