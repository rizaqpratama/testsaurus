export type AuditEntityType = 'TestCase' | 'Folder' | 'TestRun' | 'TestRunItem' | 'ProjectAutomationReporting' | 'ProjectDashboard';
export type AuditAction = 'created' | 'updated' | 'deleted' | 'trashed' | 'restored' | 'purged';

export interface AuditActor {
  id: number | null;
  sub: string | null;
}

export interface AuditWrite {
  entityType: AuditEntityType | string;
  entityId: number;
  projectId: number;
  action: AuditAction | string;
  actorId: number | null;
  actorSub: string | null;
  diff: Record<string, any>;
}

export interface AuditExportRow extends AuditWrite { id: number; }

/** Returns only keys whose JSON-serialized values changed. */
export function computeDiff(before: Record<string, any>, after: Record<string, any>): Record<string, { old: any; new: any }> {
  const changes: Record<string, { old: any; new: any }> = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      changes[key] = { old: before[key], new: after[key] };
    }
  }
  return changes;
}
