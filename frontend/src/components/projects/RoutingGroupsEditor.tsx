'use client';

import Button from '@/components/ui/Button';
import TagSelector from '@/components/ui/TagSelector';
import type { Tag } from '@/types';
import {
  analyzeRoutingGroups,
  formatEffectiveRoutingSummary,
  formatRoutingGroupLabels,
} from '@/types';

const INLINE_ERROR_CLASS =
  'rounded-[var(--rounded-sm)] bg-[var(--destructive)]/10 px-2 py-1 text-sm text-[var(--destructive)]';

interface RoutingGroupsEditorProps {
  routingGroups: number[][];
  allTags: Tag[];
  onChange: (groups: number[][]) => void;
  onCreateTag: (name: string) => Promise<Tag>;
  error?: string;
}

export default function RoutingGroupsEditor({
  routingGroups,
  allTags,
  onChange,
  onCreateTag,
  error,
}: RoutingGroupsEditorProps) {
  const groups = routingGroups.length ? routingGroups : [[]];
  const tagNameById = Object.fromEntries(allTags.map((tag) => [tag.id, tag.name]));
  const filledGroups = groups.filter((group) => group.length > 0);
  const effectiveSummary = formatEffectiveRoutingSummary(filledGroups, tagNameById);
  const issues = analyzeRoutingGroups(filledGroups);

  const updateGroup = (groupIndex: number, tagIds: number[]) => {
    const next = groups.map((group, index) => (index === groupIndex ? tagIds : group));
    onChange(next);
  };

  const removeGroup = (groupIndex: number) => {
    if (groups.length <= 1) {
      onChange([[]]);
      return;
    }
    onChange(groups.filter((_, index) => index !== groupIndex));
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-[var(--muted-foreground)]">
        Each group requires all of its tags. The job matches when any group matches.
      </p>
      {filledGroups.length > 0 && (
        <p className="text-xs text-[var(--muted-foreground)]">
          <span className="font-semibold text-[var(--ink)]">Effective routes:</span>{' '}
          {effectiveSummary}
        </p>
      )}
      {issues.map((issue) => {
        const coveredLabel = formatRoutingGroupLabels(
          [filledGroups[issue.coveredByGroupIndex]],
          tagNameById,
        )[0] ?? `Group ${issue.coveredByGroupIndex + 1}`;
        return (
          <p
            key={`${issue.groupIndex}-${issue.coveredByGroupIndex}`}
            className="rounded-[var(--rounded-sm)] border border-[var(--hairline-soft)] bg-[var(--canvas-soft)] px-2 py-1.5 text-xs text-[var(--muted-foreground)]"
          >
            Group {issue.groupIndex + 1} is redundant — every case it matches is already covered by
            Group {issue.coveredByGroupIndex + 1} ({coveredLabel}).
          </p>
        );
      })}
      {groups.map((group, groupIndex) => (
        <div key={`routing-group-${groupIndex}`} className="flex flex-col gap-2">
          {groupIndex > 0 && (
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
              <span className="h-px flex-1 bg-[var(--hairline-soft)]" aria-hidden />
              <span>Or</span>
              <span className="h-px flex-1 bg-[var(--hairline-soft)]" aria-hidden />
            </div>
          )}
          <div className="rounded-[var(--rounded-md)] border border-[var(--hairline-soft)] bg-[var(--surface-card)] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink)]">
                Group {groupIndex + 1}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => removeGroup(groupIndex)}
                aria-label={`Remove routing group ${groupIndex + 1}`}
              >
                Remove group
              </Button>
            </div>
            <TagSelector
              allTags={allTags}
              selectedIds={group}
              onSelect={(tagId) => updateGroup(groupIndex, [...new Set([...group, tagId])])}
              onDeselect={(tagId) => updateGroup(groupIndex, group.filter((candidate) => candidate !== tagId))}
              onCreate={onCreateTag}
            />
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => onChange([...groups, []])}
      >
        Add alternate group
      </Button>
      {error && <p role="alert" className={INLINE_ERROR_CLASS}>{error}</p>}
    </div>
  );
}
