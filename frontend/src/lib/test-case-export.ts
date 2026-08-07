import type { TestCase } from '@/types';
import { extractExamplesTables } from './gherkin';

export type ExportFormat = 'csv' | 'yaml';

/** Same fallback the tree rows use, so an export never shows a blank ID. */
const refIdOf = (tc: TestCase) => tc.refId ?? `TC-${tc.id}`;

const createdAtOf = (tc: TestCase) =>
  (tc.createdAt instanceof Date ? tc.createdAt.toISOString() : tc.createdAt) ?? '';

/**
 * One row per test case, shared by both serializers so the formats can never
 * drift apart on what a column means.
 */
function toRow(tc: TestCase) {
  return {
    id: refIdOf(tc),
    title: tc.title,
    description: tc.description ?? '',
    // Raw Examples rows; empty for plain scenarios. Kept as authored — an
    // export that rewrites the table is an export nobody can trust.
    dataTable: extractExamplesTables(tc.content ?? ''),
    priority: tc.priority,
    coverage: tc.automationTestCoverage,
    status: tc.status,
    metadata: tc.metadata ?? [],
    labels: (tc.tags ?? []).map((t) => t.name),
    createdAt: createdAtOf(tc),
  };
}

/** RFC 4180: quote when the field holds a comma, quote or newline; double inner quotes. */
function csvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

const CSV_HEADER = [
  'ID',
  'Title',
  'Description',
  'Data Table',
  'Priority',
  'Coverage',
  'Status',
  'Metadata',
  'Labels',
  'Created At',
];

export function testCasesToCsv(tcs: TestCase[]): string {
  const rows = tcs.map(toRow).map((r) =>
    [
      r.id,
      r.title,
      r.description,
      r.dataTable,
      r.priority,
      r.coverage,
      r.status,
      r.metadata.map((m) => `${m.key}=${m.value}`).join(';'),
      r.labels.join(';'),
      r.createdAt,
    ]
      .map(csvField)
      .join(','),
  );
  return [CSV_HEADER.join(','), ...rows].join('\n') + '\n';
}

/**
 * Every scalar is emitted via JSON.stringify: YAML 1.2 double-quoted scalars
 * are a superset of JSON strings, so titles full of `: #` and quotes survive
 * without a yaml dependency or hand-written escaping.
 */
const y = (value: string) => JSON.stringify(value);

export function testCasesToYaml(tcs: TestCase[]): string {
  const docs = tcs.map(toRow).map((r) => {
    const lines = [
      `- id: ${y(r.id)}`,
      `  title: ${y(r.title)}`,
      `  description: ${y(r.description)}`,
      `  dataTable: ${y(r.dataTable)}`,
      `  priority: ${y(r.priority)}`,
      `  coverage: ${y(r.coverage)}`,
      `  status: ${y(r.status)}`,
    ];

    // YAML can say what CSV has to flatten: metadata stays a map, labels a list.
    if (r.metadata.length === 0) {
      lines.push('  metadata: {}');
    } else {
      lines.push('  metadata:');
      for (const m of r.metadata) lines.push(`    ${y(m.key)}: ${y(m.value)}`);
    }

    if (r.labels.length === 0) {
      lines.push('  labels: []');
    } else {
      lines.push('  labels:');
      for (const label of r.labels) lines.push(`    - ${y(label)}`);
    }

    lines.push(`  createdAt: ${y(r.createdAt)}`);
    return lines.join('\n');
  });

  return docs.join('\n') + '\n';
}

const MIME: Record<ExportFormat, string> = {
  csv: 'text/csv;charset=utf-8',
  yaml: 'application/yaml;charset=utf-8',
};

export function downloadTestCases(tcs: TestCase[], format: ExportFormat): void {
  const content = format === 'csv' ? testCasesToCsv(tcs) : testCasesToYaml(tcs);
  const date = new Date().toISOString().slice(0, 10);
  const blob = new Blob([content], { type: MIME[format] });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `test-cases-${date}.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}
