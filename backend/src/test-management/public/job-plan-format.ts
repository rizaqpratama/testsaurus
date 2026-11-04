import { JobPlanDocument } from '@testsaurus/shared';
import { parseJobPlanDispatchYaml as parseDispatch, parseJobPlanYaml as parseEditable, serializeJobPlanDispatchYaml as serializeDispatch } from '../domain/job-plan.serializer';

/** Catalog definition format; Execution supplies the compiled refs and owns runtime state. */
export function parseJobPlanDispatchYaml(source: string, expectedKey?: string): JobPlanDocument { return parseDispatch(source, expectedKey); }
export function parseJobPlanYaml(source: string, expectedKey?: string): JobPlanDocument { return parseEditable(source, expectedKey); }
export function serializeJobPlanDispatchYaml(key: string, document: JobPlanDocument, options: { requireJobTags?: boolean } = {}): string {
  return serializeDispatch(key, document, options);
}
