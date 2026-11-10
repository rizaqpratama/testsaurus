import type { DashboardWidget } from '@testsaurus/shared';

export interface DashboardBackup {
  name: string;
  schemaVersion: number;
  widgets: DashboardWidget[];
}

export interface DashboardRestoreMaps {
  folders: Map<number, number>;
  tags: Map<number, number>;
  runs: Map<number, number>;
}
