'use client';
import { useId, useState } from 'react';
import type { CalculationPeriod } from '@testsaurus/shared';
import type { MetricConfigEditorProps } from '../view-registry';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
export default function SnapshotPeriodEditor({
  config,
  onChange,
  metric = 'error_rate',
}: MetricConfigEditorProps & { metric?: 'error_rate' | 'coverage' }) {
  const period = config.period as CalculationPeriod;
  const id = useId();
  const [from, setFrom] = useState(
    period?.kind === 'custom' ? period.from.slice(0, 16) : '',
  );
  const [to, setTo] = useState(
    period?.kind === 'custom' ? period.to.slice(0, 16) : '',
  );
  const [error, setError] = useState('');
  const custom = period?.kind === 'custom';
  const apply = () => {
    const start = new Date(`${from}:00Z`),
      end = new Date(`${to}:00Z`);
    const duration = end.getTime() - start.getTime();
    if (
      !Number.isFinite(duration) ||
      duration <= 0 ||
      duration > 396 * 86400000
    ) {
      setError('Choose an increasing UTC period of at most 396 days.');
      return;
    }
    setError('');
    onChange({
      period: {
        kind: 'custom',
        from: start.toISOString(),
        to: end.toISOString(),
      },
    });
  };
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor={`${id}-period`}>{metric === 'coverage' ? 'Snapshot period' : 'Calculation period'}</FieldLabel>
        <Select
          value={custom ? 'custom' : String(period?.days ?? 30)}
          onValueChange={(v) => {
            setError('');
            if (v === 'custom') {
              const end = new Date();
              const start = new Date(end.getTime() - 30 * 86400000);
              setFrom(start.toISOString().slice(0, 16));
              setTo(end.toISOString().slice(0, 16));
              onChange({
                period: {
                  kind: 'custom',
                  from: start.toISOString(),
                  to: end.toISOString(),
                },
              });
            } else onChange({ period: { kind: 'last_days', days: Number(v) } });
          }}
        >
          <SelectTrigger id={`${id}-period`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {[7, 30, 90, 365].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  Last {n} days
                </SelectItem>
              ))}
              <SelectItem value="custom">Custom UTC period</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {custom && (
        <>
          <Field>
            <FieldLabel htmlFor={`${id}-from`}>From (UTC, included)</FieldLabel>
            <Input
              id={`${id}-from`}
              type="datetime-local"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-to`}>To (UTC, excluded)</FieldLabel>
            <Input
              id={`${id}-to`}
              type="datetime-local"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
          <Button variant="outline" onClick={apply}>
            Apply period to draft
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-[var(--destructive)]">
          {error}
        </p>
      )}
      <p className="text-xs text-[var(--muted-foreground)]">
        {metric === 'coverage'
          ? 'Selects saved daily coverage snapshots. Number and category views show the latest snapshot within this period. Missing days are never calculated from current test cases.'
          : 'Applies to line, bar, and table views. Number always shows the latest saved calculation. Selects saved calculation dates. It does not change which runs the daily report calculates.'}
      </p>
    </FieldGroup>
  );
}
