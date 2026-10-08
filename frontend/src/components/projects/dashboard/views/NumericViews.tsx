'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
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
          style={{ fontSize, lineHeight: 1.1 }}
        >
          {label}
        </button>
      ) : (
        <p className={textClass} style={{ fontSize, lineHeight: 1.1 }}>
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
}: {
  points: SeriesPoint[];
  from: string;
  to: string;
  variant: 'line' | 'bar';
  onSelect?: (id: number) => void;
  unit?: string;
  domain?: [number, number];
  ariaLabel?: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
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
  const top = 12;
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
      ))}
      {variant === 'line' &&
        segments.map((s, i) => (
          <polyline
            key={i}
            points={s.map((p) => `${x(p)},${y(p)}`).join(' ')}
            fill="none"
            stroke="var(--chart-5)"
            strokeWidth="2"
          />
        ))}
      {points
        .filter((p) => p.value !== null)
        .map((p, i) => (
          <g
            key={`${p.at}-${p.id ?? i}`}
            role={p.id && onSelect ? 'button' : undefined}
            tabIndex={p.id && onSelect ? 0 : undefined}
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
            {variant === 'line' ? (
              <circle cx={x(p)} cy={y(p)} r="4" fill="var(--chart-5)" />
            ) : (
              <rect
                x={x(p) - barWidth / 2}
                y={Math.min(baseline, y(p))}
                width={barWidth}
                height={Math.max(1, Math.abs(baseline - y(p)))}
                fill="var(--chart-5)"
              />
            )}
          </g>
        ))}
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
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            {headers.map((h) => (
              <th
                key={h}
                scope="col"
                className="border-b border-[var(--border)] p-2 font-medium text-[var(--muted-foreground)]"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, i) => (
                <td
                  key={i}
                  className="border-b border-[var(--border)] p-2 tabular-nums"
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
