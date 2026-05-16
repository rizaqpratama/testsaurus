'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { BambooPlanDetails } from '@/lib/api/expedio-runner';

interface PlanDetailsTableProps {
  planDetails: BambooPlanDetails[];
  projectId: number;
}

type SortField = 'key';
type SortConfig = { field: SortField; direction: 'asc' | 'desc' } | null;

function isMasterPlan(planKey: string): boolean {
  return !/\d$/.test(planKey);
}

export default function PlanDetailsTable({ planDetails, projectId }: PlanDetailsTableProps) {
  const [sortConfig, setSortConfig] = useState<SortConfig>({
    field: 'key',
    direction: 'asc',
  });

  function handleSort() {
    setSortConfig((current) => {
      if (!current || current.field !== 'key') return { field: 'key', direction: 'asc' as const };
      return { field: 'key', direction: current.direction === 'asc' ? 'desc' : 'asc' };
    });
  }

  const sorted = [...planDetails].sort((a, b) => {
    const aIsMaster = isMasterPlan(a.bamboo_plan_key);
    const bIsMaster = isMasterPlan(b.bamboo_plan_key);
    if (aIsMaster && !bIsMaster) return -1;
    if (!aIsMaster && bIsMaster) return 1;
    const cmp = a.bamboo_plan_key.localeCompare(b.bamboo_plan_key);
    return sortConfig?.direction === 'asc' ? cmp : -cmp;
  });

  const formatTimestamp = (timestamp: number): string => {
    if (!timestamp) return '-';
    const dt = new Date(timestamp);
    if (Number.isNaN(dt.getTime())) return '-';
    return dt.toLocaleString(undefined, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full">
        <thead>
          <tr className="border-b border-[var(--hairline)]">
            <th
              onClick={handleSort}
              className="pb-3 pr-4 text-left text-[var(--caption)] font-medium text-[var(--muted)] cursor-pointer hover:text-[var(--ink)] select-none"
            >
              <span className="inline-flex items-center gap-1">
                Plan Key
                {sortConfig?.field === 'key' && (
                  <span className="text-[var(--primary)]">{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>
                )}
              </span>
            </th>
            <th className="pb-3 text-left text-[var(--caption)] font-medium text-[var(--muted)]">
              Plan Name
            </th>
            <th className="pb-3 text-left text-[var(--caption)] font-medium text-[var(--muted)]">
              Build
            </th>
            <th className="pb-3 text-left text-[var(--caption)] font-medium text-[var(--muted)]">
              Date
            </th>
            <th className="pb-3 w-12" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((plan) => {
            const isMaster = isMasterPlan(plan.bamboo_plan_key);
            const buildKey = `${plan.bamboo_plan_key}-${plan.latest_build_number}`;

            return (
              <tr
                key={plan.bamboo_plan_key}
                className="border-b border-[var(--hairline-soft)] hover:bg-[var(--canvas-soft)]"
              >
                <td className="py-3 pr-4">
                  <span className="text-[var(--body-md)] font-medium text-[var(--ink)]">
                    {plan.bamboo_plan_key}
                  </span>
                  {isMaster && (
                    <span className="ml-2 rounded-[var(--rounded-pill)] bg-[var(--timeline-read)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink)]">
                      master
                    </span>
                  )}
                </td>
                <td className="py-3 pr-4">
                  <span className="text-[var(--body-sm)] text-[var(--body)]">
                    {plan.bamboo_plan_name}
                  </span>
                </td>
                <td className="py-3 pr-4">
                  <span className="text-[var(--body-sm)] text-[var(--muted)]">
                    #{plan.latest_build_number}
                  </span>
                </td>
                <td className="py-3 pr-4">
                  <span className="text-[var(--body-sm)] text-[var(--muted)]">
                    {formatTimestamp(plan.created_at)}
                  </span>
                </td>
                <td className="py-3">
                  <Link
                    href={`/projects/${projectId}/expedio-runner/${encodeURIComponent(buildKey)}`}
                    className="inline-flex items-center gap-1.5 rounded-[var(--rounded-md)] bg-[var(--primary)] px-3 py-1.5 text-[var(--button-size)] font-medium text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-active)]"
                  >
                    View
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
