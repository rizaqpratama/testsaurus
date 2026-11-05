import { SnapshotStep } from '@testsaurus/shared';
import { expandScenarioOutline as expand, extractRawContent as extract, parseStepsWithTables as parse, validateTestCaseGherkinContent as validate } from '../domain/gherkin';
import { ExpandedScenarioOutline } from './gherkin.types';
export { ScenarioOutlineExpansionError } from './gherkin.types';

/** Catalog language rules used to create immutable execution snapshots. */
export function parseStepsWithTables(content: string): SnapshotStep[] { return parse(content); }
export function extractRawContent(snapshotSteps: unknown): string { return extract(snapshotSteps); }
export function validateTestCaseGherkinContent(content: string): void { validate(content); }
export function expandScenarioOutline(content: string, options: { legacyPlaceholderAliases?: boolean } = {}): ExpandedScenarioOutline | null {
  return expand(content, options);
}
