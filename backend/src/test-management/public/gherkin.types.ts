import { SnapshotStep } from '@testsaurus/shared';

export interface ExamplesTable {
  headers: string[];
  rows: string[][];
}

export interface ExpandedOutlineRow {
  outlineIdx: number;
  sourcePosition: number;
  exampleValues: Record<string, string>;
  title: string;
  rawContent: string;
  steps: SnapshotStep[];
}

export interface ExpandedScenarioOutline {
  sourceTitle: string;
  rows: ExpandedOutlineRow[];
}

export class ScenarioOutlineExpansionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScenarioOutlineExpansionError';
  }
}

export interface UnclosedDocStringLocation {
  /** 1-based line number of the opening delimiter line */
  line: number;
  delimiter: '"""' | '```';
}
