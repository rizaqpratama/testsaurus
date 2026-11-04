export interface JsonApiResource {
  id: string;
  type: string;
  attributes: Record<string, any>;
  relationships?: Record<string, { data?: { id: string; type: string } | { id: string; type: string }[] }>;
}

export interface JsonApiResponse {
  data: JsonApiResource | JsonApiResource[];
  included?: JsonApiResource[];
  meta?: Record<string, any>;
}

export interface CucumberFolderNode {
  folder: JsonApiResource;
  children: CucumberFolderNode[];
}

export interface RawStep {
  action?: string;
  result?: string;
  keyword?: string;
  value?: string;
}

export type DefinitionStep =
  | { kind: 'action'; value: string }
  | { kind: 'result'; value: string }
  | {
      kind: 'call';
      value: string;
      keyword?: 'Given' | 'When' | 'Then' | 'And' | 'But';
      targetName: string;
      args: Record<string, string>;
    };

export interface ParsedActionWord {
  id: string;
  name: string;
  params: Record<string, string>;
  steps: DefinitionStep[];
}

export interface ImportedScenarioRow {
  scenarioId: string;
  testCaseId: number;
}

export interface ActionWordResource {
  id: string;
  type: string;
  attributes?: {
    name?: string;
    definition?: string;
  };
}

export type AuditActor = { id: number | null; sub: string | null };
export type TestCasePriority = 'low' | 'medium' | 'high' | 'critical';


export const VALID_PRIORITIES = new Set<string>(['low', 'medium', 'high', 'critical']);
export const MAX_FOLDER_SKIP_DEPTH = 1000;
export const MAX_ACTION_WORD_EXPANSION_DEPTH = 10;
export const PATH_SEPARATOR = '>';

export function normalizePriority(raw: string | null): TestCasePriority {
  if (raw && VALID_PRIORITIES.has(raw.toLowerCase())) {
    return raw.toLowerCase() as TestCasePriority;
  }
  return 'medium';
}

