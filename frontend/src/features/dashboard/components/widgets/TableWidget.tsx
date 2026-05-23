'use client';

import type { TableData } from '../../types';
import type { WidgetProps } from '../../widgetRegistry';

export default function TableWidget({ data }: WidgetProps) {
  const tableData = data as TableData;
  if (!tableData?.columns || !tableData?.rows) return null;

  return (
    <div className="overflow-auto h-full">
      <table className="w-full text-[var(--body-sm)]">
        <thead>
          <tr className="border-b border-[var(--hairline)]">
            {tableData.columns.map((col) => (
              <th
                key={col.key}
                className="text-left px-3 py-2 text-[var(--caption-uppercase)] font-medium text-[var(--muted)] uppercase tracking-wider"
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tableData.rows.map((row, i) => (
            <tr key={i} className="border-b border-[var(--hairline-soft)] last:border-0">
              {tableData.columns.map((col) => (
                <td key={col.key} className="px-3 py-2 text-[var(--body)]">
                  {String(row[col.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}